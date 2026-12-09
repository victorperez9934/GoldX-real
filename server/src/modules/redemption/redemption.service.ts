import { Prisma } from "@prisma/client";
import type { RedemptionMethod } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { createReference, grams, money, zero } from "../../common/money.js";
import { runInTransaction } from "../../lib/unitOfWork.js";
import { auditRepository, notificationRepository } from "../../repositories/audit.repository.js";
import { goldRepository } from "../../repositories/gold.repository.js";
import { kycRepository } from "../../repositories/kyc.repository.js";
import { redemptionRepository } from "../../repositories/redemption.repository.js";
import { transactionRepository } from "../../repositories/transaction.repository.js";
import { walletRepository } from "../../repositories/wallet.repository.js";
import { getGoldPriceProvider } from "../gold/gold-price.provider.js";
import { assertLedgerBalanced, ISSUANCE_WALLET_ADDRESS } from "../gold/gold.domain.js";
import { assertCanRedeem, SIMULATED_REDEMPTION_DISCLAIMER } from "./redemption.domain.js";

type RedemptionRecord = NonNullable<Awaited<ReturnType<typeof redemptionRepository.findById>>>;

function presentRedemption(record: RedemptionRecord) {
  return {
    id: record.id,
    userId: record.userId,
    quantityGrams: grams(record.quantityGrams),
    redemptionMethod: record.redemptionMethod,
    status: record.status,
    fee: money(record.fee),
    reference: record.reference,
    reviewedBy: record.reviewedBy,
    reviewedAt: record.reviewedAt?.toISOString() ?? null,
    reviewNote: record.reviewNote,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    user: record.user,
    disclaimer: SIMULATED_REDEMPTION_DISCLAIMER,
  };
}

async function releaseAllocations(userId: string, quantity: Prisma.Decimal, db: Parameters<typeof goldRepository.allocationsForUser>[1]) {
  const allocations = await goldRepository.allocationsForUser(userId, db);
  let remaining = quantity;

  for (const allocation of allocations) {
    if (remaining.lte(0)) {
      break;
    }

    if (allocation.allocatedGrams.lte(remaining)) {
      await goldRepository.markAllocationReleased(allocation.id, db);
      remaining = remaining.minus(allocation.allocatedGrams);
    } else {
      await goldRepository.reduceAllocation(allocation.id, allocation.allocatedGrams.minus(remaining), db);
      remaining = zero();
    }
  }

  if (remaining.gt(0)) {
    throw new AppError(409, "ALLOCATION_MISMATCH", "Allocated gold does not cover this redemption");
  }
}

export const redemptionService = {
  async submit(input: { userId: string; quantity: Prisma.Decimal; redemptionMethod: RedemptionMethod }) {
    const user = await prismaUser(input.userId);
    const kyc = await kycRepository.findByUserId(input.userId);

    if (user.status !== "ACTIVE") {
      throw new AppError(403, "ACCOUNT_INACTIVE", "This account cannot request redemption");
    }

    if (kyc?.status !== "APPROVED") {
      throw new AppError(403, "KYC_REQUIRED", "Simulated KYC must be approved before redemption");
    }

    const created = await runInTransaction(async (tx) => {
      const wallet = await walletRepository.findByUserId(input.userId, tx);

      if (!wallet) {
        throw new AppError(404, "WALLET_NOT_FOUND", "Wallet not found");
      }

      if (wallet.address === ISSUANCE_WALLET_ADDRESS) {
        throw new AppError(403, "ISSUANCE_ACCOUNT", "The issuance account cannot redeem GLDX");
      }

      await walletRepository.lock(wallet.id, tx);
      const freshWallet = await walletRepository.findByUserId(input.userId, tx);
      const locked = await redemptionRepository.sumLockedGrams(input.userId, tx);

      if (!freshWallet) {
        throw new AppError(404, "WALLET_NOT_FOUND", "Wallet not found");
      }

      assertCanRedeem(freshWallet.goldBalance, locked, input.quantity);

      const request = await redemptionRepository.create(
        {
          userId: input.userId,
          quantityGrams: input.quantity,
          redemptionMethod: input.redemptionMethod,
          fee: zero(),
          reference: createReference("GX-RDM"),
        },
        tx,
      );

      await notificationRepository.create(
        {
          userId: input.userId,
          type: "REDEMPTION_UPDATE",
          title: "Redemption request received",
          body: "The quantity is locked against further spending. No physical gold has been delivered.",
        },
        tx,
      );

      return request;
    });

    return presentRedemption(created);
  },

  async listForUser(userId: string, limit: number, offset: number) {
    const [records, total] = await redemptionRepository.listForUser(userId, limit, offset);
    return { total, limit, offset, redemptions: records.map(presentRedemption) };
  },

  async listAll(limit: number, offset: number, status?: RedemptionRecord["status"]) {
    const [records, total] = await redemptionRepository.listAll(limit, offset, status);
    return { total, limit, offset, redemptions: records.map(presentRedemption) };
  },

  async approve(id: string, actorId: string, ipAddress: string | null, reviewNote: string | null) {
    const quote = await getGoldPriceProvider().getCurrentPrice();

    const result = await runInTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM redemption_requests WHERE id = ${id} FOR UPDATE`;
      const request = await redemptionRepository.findById(id, tx);

      if (!request) {
        throw new AppError(404, "REDEMPTION_NOT_FOUND", "Redemption request not found");
      }

      if (request.userId === actorId) {
        throw new AppError(403, "SELF_REVIEW", "You cannot review your own redemption request");
      }

      if (request.status === "FULFILLED") {
        return request;
      }

      if (request.status !== "REQUESTED") {
        throw new AppError(409, "REDEMPTION_NOT_REQUESTED", "Only a requested redemption can be approved");
      }

      const wallet = await walletRepository.findByUserId(request.userId, tx);
      const issuance = await walletRepository.findByAddress(ISSUANCE_WALLET_ADDRESS, tx);

      if (!wallet || !issuance) {
        throw new AppError(503, "ISSUANCE_ACCOUNT_MISSING", "The wallet or issuance account is missing");
      }

      await walletRepository.lock(wallet.id, tx);
      await walletRepository.lock(issuance.id, tx);

      const freshWallet = await walletRepository.findByUserId(request.userId, tx);
      const locked = await redemptionRepository.sumLockedGrams(request.userId, tx);

      if (!freshWallet || freshWallet.goldBalance.lt(locked)) {
        throw new AppError(409, "INSUFFICIENT_GOLD", "Available GLDX balance cannot cover this redemption");
      }

      const reserve = await goldRepository.findReserveForRelease(request.quantityGrams, tx);

      if (!reserve) {
        throw new AppError(409, "INSUFFICIENT_RESERVE", "Verified allocated reserves cannot cover this redemption");
      }

      await goldRepository.lockReserve(reserve.id, tx);

      const burned = await tx.wallet.updateMany({
        where: { id: freshWallet.id, goldBalance: { gte: request.quantityGrams } },
        data: { goldBalance: { decrement: request.quantityGrams } },
      });

      if (burned.count !== 1) {
        throw new AppError(409, "INSUFFICIENT_GOLD", "Available GLDX balance cannot cover this redemption");
      }

      await tx.wallet.update({
        where: { id: issuance.id },
        data: { goldBalance: { increment: request.quantityGrams } },
      });

      const released = await goldRepository.release(reserve.id, request.quantityGrams, tx);

      if (released.count !== 1) {
        throw new AppError(409, "INSUFFICIENT_RESERVE", "Verified allocated reserves cannot cover this redemption");
      }

      await releaseAllocations(request.userId, request.quantityGrams, tx);

      const none = zero();
      const notional = request.quantityGrams.mul(quote.pricePerGram).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const lines = [
        {
          accountId: freshWallet.id,
          assetType: "GLDX" as const,
          debitAmount: request.quantityGrams,
          creditAmount: none,
          description: "GLDX burned for a simulated redemption",
        },
        {
          accountId: issuance.id,
          assetType: "GLDX" as const,
          debitAmount: none,
          creditAmount: request.quantityGrams,
          description: "GLDX burn offset for a simulated redemption",
        },
      ];
      assertLedgerBalanced(lines);

      const transaction = await transactionRepository.create(
        {
          userId: request.userId,
          type: "REDEMPTION",
          status: "COMPLETED",
          quantityGrams: request.quantityGrams,
          goldPricePerGram: quote.pricePerGram,
          amount: notional,
          currency: quote.currency,
          fee: zero(),
          idempotencyKey: `redemption:${request.id}`,
          reference: createReference("GX-RDM-TX"),
        },
        tx,
      );
      await transactionRepository.createLedgerLines(transaction.id, lines, tx);

      const claimed = await redemptionRepository.claim(request.id, "FULFILLED", actorId, new Date(), reviewNote, tx);

      if (claimed.count !== 1) {
        throw new AppError(409, "REDEMPTION_NOT_REQUESTED", "Only a requested redemption can be approved");
      }

      await auditRepository.create(
        {
          actorId,
          action: "REDEMPTION_APPROVE",
          entityType: "RedemptionRequest",
          entityId: request.id,
          previousValues: { status: "REQUESTED" },
          newValues: { status: "FULFILLED", transactionId: transaction.id, reviewNote },
          ipAddress,
        },
        tx,
      );
      await notificationRepository.create(
        {
          userId: request.userId,
          type: "REDEMPTION_UPDATE",
          title: "Simulated redemption completed",
          body: SIMULATED_REDEMPTION_DISCLAIMER,
        },
        tx,
      );

      const fresh = await redemptionRepository.findById(request.id, tx);

      if (!fresh) {
        throw new AppError(404, "REDEMPTION_NOT_FOUND", "Redemption request not found");
      }

      return fresh;
    });

    return presentRedemption(result);
  },

  async reject(id: string, actorId: string, ipAddress: string | null, reviewNote: string) {
    const result = await runInTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM redemption_requests WHERE id = ${id} FOR UPDATE`;
      const request = await redemptionRepository.findById(id, tx);

      if (!request) {
        throw new AppError(404, "REDEMPTION_NOT_FOUND", "Redemption request not found");
      }

      if (request.userId === actorId) {
        throw new AppError(403, "SELF_REVIEW", "You cannot review your own redemption request");
      }

      if (request.status === "REJECTED") {
        return request;
      }

      const claimed = await redemptionRepository.claim(id, "REJECTED", actorId, new Date(), reviewNote, tx);

      if (claimed.count !== 1) {
        throw new AppError(409, "REDEMPTION_NOT_REQUESTED", "Only a requested redemption can be rejected");
      }

      await auditRepository.create(
        {
          actorId,
          action: "REDEMPTION_REJECT",
          entityType: "RedemptionRequest",
          entityId: id,
          previousValues: { status: request.status },
          newValues: { status: "REJECTED", reviewNote },
          ipAddress,
        },
        tx,
      );
      await notificationRepository.create(
        {
          userId: request.userId,
          type: "REDEMPTION_UPDATE",
          title: "Redemption request rejected",
          body: "The locked quantity is available again. No physical gold was delivered.",
        },
        tx,
      );

      const fresh = await redemptionRepository.findById(id, tx);

      if (!fresh) {
        throw new AppError(404, "REDEMPTION_NOT_FOUND", "Redemption request not found");
      }

      return fresh;
    });

    return presentRedemption(result);
  },
};

async function prismaUser(userId: string) {
  const { userRepository } = await import("../../repositories/user.repository.js");
  const user = await userRepository.findPublicById(userId);

  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  return user;
}
