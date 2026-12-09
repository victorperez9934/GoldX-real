import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { createReference, zero } from "../../common/money.js";
import { isUniqueConflict } from "../../common/prismaErrors.js";
import { env } from "../../config/env.js";
import { runInTransaction } from "../../lib/unitOfWork.js";
import { goldRepository } from "../../repositories/gold.repository.js";
import { notificationRepository } from "../../repositories/audit.repository.js";
import { redemptionRepository } from "../../repositories/redemption.repository.js";
import { transactionRepository } from "../../repositories/transaction.repository.js";
import { walletRepository } from "../../repositories/wallet.repository.js";
import { getGoldPriceProvider, type GoldQuote } from "./gold-price.provider.js";
import {
  assertLedgerBalanced,
  assertPurchaseAllowed,
  classifyIdempotencyReplay,
  gramPriceToOunce,
  ISSUANCE_WALLET_ADDRESS,
  quotePurchase,
  SIMULATED_PURCHASE_DISCLAIMER,
} from "./gold.domain.js";

type Priced = { amount: Prisma.Decimal; fee: Prisma.Decimal; total: Prisma.Decimal };

function quoteFromTransaction(transaction: {
  goldPricePerGram: Prisma.Decimal;
  createdAt: Date;
  currency: string;
}): GoldQuote {
  return {
    pricePerGram: transaction.goldPricePerGram,
    pricePerTroyOunce: gramPriceToOunce(transaction.goldPricePerGram),
    currency: "USD",
    quotedAt: transaction.createdAt,
    source: "transaction",
    label: "Original purchase price. This idempotency key was replayed and no second purchase was posted.",
  };
}

async function loadReplay(userId: string, idempotencyKey: string, quantity: Prisma.Decimal) {
  const existing = await transactionRepository.findByIdempotencyKey(idempotencyKey);

  if (classifyIdempotencyReplay(existing, { userId, quantity }) !== "replay" || !existing) {
    throw new AppError(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was already used for a different purchase");
  }

  const [transaction, wallet, locked] = await Promise.all([
    transactionRepository.findById(existing.id),
    walletRepository.findByUserId(userId),
    redemptionRepository.sumLockedGrams(userId),
  ]);

  if (!transaction || !wallet) {
    throw new AppError(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was already used for a different purchase");
  }

  return {
    replayed: true as const,
    disclaimer: SIMULATED_PURCHASE_DISCLAIMER,
    quote: quoteFromTransaction(transaction),
    priced: {
      amount: transaction.amount,
      fee: transaction.fee,
      total: transaction.amount.add(transaction.fee),
    },
    transaction,
    wallet,
    locked,
  };
}

export const goldService = {
  async currentPrice() {
    return getGoldPriceProvider().getCurrentPrice();
  },

  async priceHistory(limit: number) {
    return getGoldPriceProvider().getHistory(limit);
  },

  async calculate(quantity: Prisma.Decimal) {
    const quote = await getGoldPriceProvider().getCurrentPrice();
    const priced = quotePurchase(quantity, quote.pricePerGram, env.PURCHASE_FEE_BPS);
    return { quote, priced, quantity };
  },

  async purchase(input: { userId: string; role: string; quantity: Prisma.Decimal; idempotencyKey: string }) {
    if (input.role !== "CUSTOMER") {
      throw new AppError(403, "FORBIDDEN", "This action is available to customer accounts");
    }

    const quote = await getGoldPriceProvider().getCurrentPrice();
    const priced = quotePurchase(input.quantity, quote.pricePerGram, env.PURCHASE_FEE_BPS);

    try {
      return await runInTransaction(async (tx) => {
        const existing = await transactionRepository.findByIdempotencyKey(input.idempotencyKey, tx);
        const replay = classifyIdempotencyReplay(existing, { userId: input.userId, quantity: input.quantity });

        if (replay === "conflict") {
          throw new AppError(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was already used for a different purchase");
        }

        if (replay === "replay" && existing) {
          const transaction = await transactionRepository.findById(existing.id, tx);
          const wallet = await walletRepository.findByUserId(input.userId, tx);
          const locked = await redemptionRepository.sumLockedGrams(input.userId, tx);

          if (!transaction || !wallet) {
            throw new AppError(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was already used for a different purchase");
          }

          return {
            replayed: true as const,
            disclaimer: SIMULATED_PURCHASE_DISCLAIMER,
            quote: quoteFromTransaction(transaction),
            priced: { amount: transaction.amount, fee: transaction.fee, total: transaction.amount.add(transaction.fee) },
            transaction,
            wallet,
            locked,
          };
        }

        const user = await tx.user.findUnique({ where: { id: input.userId } });
        const kyc = await tx.kyc.findUnique({ where: { userId: input.userId } });
        const wallet = await walletRepository.findByUserId(input.userId, tx);
        const issuance = await walletRepository.findByAddress(ISSUANCE_WALLET_ADDRESS, tx);
        const reserve = await goldRepository.findReserveForPurchase(input.quantity, tx);

        if (!user) {
          throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
        }

        if (!wallet) {
          throw new AppError(409, "WALLET_MISSING", "Wallet not found");
        }

        if (!issuance) {
          throw new AppError(503, "ISSUANCE_ACCOUNT_MISSING", "The internal issuance wallet is not configured");
        }

        await walletRepository.lock(wallet.id, tx);
        await walletRepository.lock(issuance.id, tx);

        if (reserve) {
          await goldRepository.lockReserve(reserve.id, tx);
        }

        const freshWallet = await walletRepository.findByUserId(input.userId, tx);
        const freshReserve = reserve ? await tx.goldReserve.findUnique({ where: { id: reserve.id } }) : null;

        if (!freshWallet) {
          throw new AppError(409, "WALLET_MISSING", "Wallet not found");
        }

        assertPurchaseAllowed({
          userStatus: user.status,
          kycStatus: kyc?.status ?? null,
          quantity: input.quantity,
          reserveAvailable: freshReserve?.availableGoldGrams ?? null,
          reserveVerified: freshReserve?.verificationStatus === "VERIFIED",
          paymentBalance: freshWallet.paymentBalance,
          total: priced.total,
          walletAddress: freshWallet.address,
        });

        if (!freshReserve) {
          throw new AppError(409, "INSUFFICIENT_RESERVE", "Verified gold reserves cannot cover this purchase");
        }

        const allocated = await goldRepository.allocate(freshReserve.id, input.quantity, tx);

        if (allocated.count !== 1) {
          throw new AppError(409, "INSUFFICIENT_RESERVE", "Verified gold reserves cannot cover this purchase");
        }

        const paid = await tx.wallet.updateMany({
          where: { id: freshWallet.id, paymentBalance: { gte: priced.total } },
          data: {
            paymentBalance: { decrement: priced.total },
            goldBalance: { increment: input.quantity },
          },
        });

        if (paid.count !== 1) {
          throw new AppError(402, "INSUFFICIENT_PAYMENT_BALANCE", "Simulated payment balance is too low");
        }

        await tx.wallet.update({
          where: { id: issuance.id },
          data: {
            goldBalance: { decrement: input.quantity },
            paymentBalance: { increment: priced.total },
          },
        });

        const lines = purchaseLines(freshWallet.id, issuance.id, input.quantity, priced);
        assertLedgerBalanced(lines);

        const created = await transactionRepository.create(
          {
            userId: input.userId,
            type: "PURCHASE",
            status: "COMPLETED",
            quantityGrams: input.quantity,
            goldPricePerGram: quote.pricePerGram,
            amount: priced.amount,
            currency: quote.currency,
            fee: priced.fee,
            idempotencyKey: input.idempotencyKey,
            reference: createReference("GX-PUR"),
          },
          tx,
        );

        await transactionRepository.createLedgerLines(created.id, lines, tx);
        await goldRepository.createAllocation(
          {
            userId: input.userId,
            transactionId: created.id,
            allocatedGrams: input.quantity,
            status: "ALLOCATED",
          },
          tx,
        );
        await goldRepository.recordPrice(
          {
            pricePerGram: quote.pricePerGram,
            currency: quote.currency,
            source: quote.source,
            effectiveAt: quote.quotedAt,
          },
          tx,
        );
        await notificationRepository.create(
          {
            userId: input.userId,
            type: "TRANSACTION_UPDATE",
            title: "Simulated gold purchase completed",
            body: "GLDX was issued against verified reserve grams in the local ledger.",
          },
          tx,
        );

        const [transaction, updatedWallet, locked] = await Promise.all([
          transactionRepository.findById(created.id, tx),
          walletRepository.findByUserId(input.userId, tx),
          redemptionRepository.sumLockedGrams(input.userId, tx),
        ]);

        if (!transaction || !updatedWallet) {
          throw new AppError(500, "PURCHASE_FAILED", "The purchase could not be loaded");
        }

        return {
          replayed: false as const,
          disclaimer: SIMULATED_PURCHASE_DISCLAIMER,
          quote,
          priced,
          transaction,
          wallet: updatedWallet,
          locked,
        };
      });
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      if (isUniqueConflict(error)) {
        return loadReplay(input.userId, input.idempotencyKey, input.quantity);
      }

      throw error;
    }
  },
};

function purchaseLines(customerWalletId: string, issuanceWalletId: string, quantity: Prisma.Decimal, priced: Priced) {
  const none = zero();

  return [
    {
      accountId: customerWalletId,
      assetType: "GLDX" as const,
      debitAmount: none,
      creditAmount: quantity,
      description: "GLDX issued for a simulated gold purchase",
    },
    {
      accountId: issuanceWalletId,
      assetType: "GLDX" as const,
      debitAmount: quantity,
      creditAmount: none,
      description: "GLDX issuance offset for a simulated gold purchase",
    },
    {
      accountId: customerWalletId,
      assetType: "USD" as const,
      debitAmount: priced.total,
      creditAmount: none,
      description: "Simulated payment for a gold purchase",
    },
    {
      accountId: issuanceWalletId,
      assetType: "USD" as const,
      debitAmount: none,
      creditAmount: priced.total,
      description: "Simulated payment received for a gold purchase",
    },
  ];
}
