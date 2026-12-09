import type { ReserveVerificationStatus } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { grams, money, zero } from "../../common/money.js";
import { rethrowAsAppError } from "../../common/prismaErrors.js";
import { runInTransaction } from "../../lib/unitOfWork.js";
import { auditRepository } from "../../repositories/audit.repository.js";
import { goldRepository } from "../../repositories/gold.repository.js";
import { kycRepository } from "../../repositories/kyc.repository.js";
import { redemptionRepository } from "../../repositories/redemption.repository.js";
import { transactionRepository } from "../../repositories/transaction.repository.js";
import { userRepository } from "../../repositories/user.repository.js";
import { walletRepository } from "../../repositories/wallet.repository.js";
import { ISSUANCE_WALLET_ADDRESS } from "../gold/gold.domain.js";
import { reserveCoverageRatio } from "./admin.domain.js";

function orZero(value: Prisma.Decimal | null | undefined) {
  return value ?? zero();
}

function presentReserve(reserve: {
  id: string;
  custodianName: string;
  vaultReference: string;
  totalGoldGrams: Prisma.Decimal;
  allocatedGoldGrams: Prisma.Decimal;
  availableGoldGrams: Prisma.Decimal;
  verificationStatus: ReserveVerificationStatus;
  lastVerifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: reserve.id,
    custodianName: reserve.custodianName,
    vaultReference: reserve.vaultReference,
    totalGoldGrams: grams(reserve.totalGoldGrams),
    allocatedGoldGrams: grams(reserve.allocatedGoldGrams),
    availableGoldGrams: grams(reserve.availableGoldGrams),
    verificationStatus: reserve.verificationStatus,
    lastVerifiedAt: reserve.lastVerifiedAt?.toISOString() ?? null,
    createdAt: reserve.createdAt.toISOString(),
    updatedAt: reserve.updatedAt.toISOString(),
  };
}

export const adminService = {
  async dashboard() {
    const [users, customers, approvedKyc, pendingKyc, pendingRedemptions, purchaseVolume, reserveTotals, verified, customerBalances] =
      await Promise.all([
        userRepository.list(1, 0).then(([, count]) => count),
        userRepository.countByRole("CUSTOMER"),
        kycRepository.countByStatus("APPROVED"),
        kycRepository.countByStatus("PENDING"),
        redemptionRepository.countByStatus("REQUESTED"),
        transactionRepository.completedPurchaseVolume(),
        goldRepository.reserveTotals(),
        goldRepository.verifiedAvailable(),
        walletRepository.sumCustomerBalances(ISSUANCE_WALLET_ADDRESS),
      ]);

    const outstanding = orZero(customerBalances._sum.goldBalance);

    return {
      users,
      customers,
      approvedKyc,
      pendingKyc,
      pendingRedemptions,
      purchaseVolume: {
        count: purchaseVolume._count._all,
        amount: money(orZero(purchaseVolume._sum.amount)),
        quantityGrams: grams(orZero(purchaseVolume._sum.quantityGrams)),
        currency: "USD",
      },
      reserves: {
        totalGoldGrams: grams(orZero(reserveTotals._sum.totalGoldGrams)),
        allocatedGoldGrams: grams(orZero(reserveTotals._sum.allocatedGoldGrams)),
        availableGoldGrams: grams(orZero(reserveTotals._sum.availableGoldGrams)),
      },
      verifiedReserves: {
        totalGoldGrams: grams(orZero(verified._sum.totalGoldGrams)),
        allocatedGoldGrams: grams(orZero(verified._sum.allocatedGoldGrams)),
        availableGoldGrams: grams(orZero(verified._sum.availableGoldGrams)),
      },
      customerGoldGrams: grams(outstanding),
      simulatedPaymentBalance: money(orZero(customerBalances._sum.paymentBalance)),
    };
  },

  async users(limit: number, offset: number) {
    const [users, total] = await userRepository.list(limit, offset);
    return { total, limit, offset, users };
  },

  async reserves() {
    const reserves = await goldRepository.listReserves();
    return reserves.map(presentReserve);
  },

  async createReserve(
    input: {
      custodianName: string;
      vaultReference: string;
      totalGoldGrams: Prisma.Decimal;
      verificationStatus: ReserveVerificationStatus;
    },
    actorId: string,
    ipAddress: string | null,
  ) {
    if (input.totalGoldGrams.lte(0)) {
      throw new AppError(400, "INVALID_QUANTITY", "Reserve quantity must be greater than zero");
    }

    try {
      const reserve = await runInTransaction(async (tx) => {
        const created = await goldRepository.createReserve(
          {
            custodianName: input.custodianName,
            vaultReference: input.vaultReference,
            totalGoldGrams: input.totalGoldGrams,
            allocatedGoldGrams: zero(),
            availableGoldGrams: input.totalGoldGrams,
            verificationStatus: input.verificationStatus,
            lastVerifiedAt: input.verificationStatus === "VERIFIED" ? new Date() : null,
          },
          tx,
        );

        await auditRepository.create(
          {
            actorId,
            action: "RESERVE_CREATE",
            entityType: "GoldReserve",
            entityId: created.id,
            newValues: {
              vaultReference: created.vaultReference,
              totalGoldGrams: created.totalGoldGrams.toFixed(18),
              verificationStatus: created.verificationStatus,
            },
            ipAddress,
          },
          tx,
        );

        return created;
      });

      return presentReserve(reserve);
    } catch (error) {
      rethrowAsAppError(error);
    }
  },

  async supply() {
    const [token, issuance, reserves, verified, customerBalances] = await Promise.all([
      goldRepository.token(),
      walletRepository.findByAddress(ISSUANCE_WALLET_ADDRESS),
      goldRepository.reserveTotals(),
      goldRepository.verifiedAvailable(),
      walletRepository.sumCustomerBalances(ISSUANCE_WALLET_ADDRESS),
    ]);

    const outstanding = orZero(customerBalances._sum.goldBalance);
    const verifiedTotal = orZero(verified._sum.totalGoldGrams);

    return {
      token: token
        ? {
            symbol: token.symbol,
            name: token.name,
            decimals: token.decimals,
            backingUnit: token.backingUnit,
            definition: "One GLDX represents one gram of gold in this illustrative model.",
          }
        : null,
      customerHoldingsGrams: grams(outstanding),
      issuanceBalanceGrams: issuance ? grams(issuance.goldBalance) : null,
      reserveAllocatedGrams: grams(orZero(reserves._sum.allocatedGoldGrams)),
      reserveAvailableGrams: grams(orZero(reserves._sum.availableGoldGrams)),
      verifiedTotalGrams: grams(verifiedTotal),
      verifiedAllocatedGrams: grams(orZero(verified._sum.allocatedGoldGrams)),
      verifiedAvailableGrams: grams(orZero(verified._sum.availableGoldGrams)),
      reserveCoverageRatio: reserveCoverageRatio(verifiedTotal, outstanding),
    };
  },

  async auditLogs(limit: number, offset: number) {
    const [logs, total] = await auditRepository.list(limit, offset);
    return {
      total,
      limit,
      offset,
      auditLogs: logs.map((log) => ({
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        previousValues: log.previousValues,
        newValues: log.newValues,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt.toISOString(),
        actor: log.actor,
      })),
    };
  },
};
