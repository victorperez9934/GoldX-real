import type { TransactionStatus, TransactionType, UserRole } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { grams, money, unitPrice } from "../../common/money.js";
import { transactionRepository } from "../../repositories/transaction.repository.js";
import { gramPriceToOunce } from "../gold/gold.domain.js";

type TransactionRecord = NonNullable<Awaited<ReturnType<typeof transactionRepository.findById>>>;

export function presentTransaction(transaction: TransactionRecord) {
  return {
    id: transaction.id,
    userId: transaction.userId,
    type: transaction.type,
    status: transaction.status,
    quantityGrams: grams(transaction.quantityGrams),
    goldPricePerGram: unitPrice(transaction.goldPricePerGram),
    goldPricePerTroyOunce: unitPrice(gramPriceToOunce(transaction.goldPricePerGram)),
    amount: money(transaction.amount),
    currency: transaction.currency,
    fee: money(transaction.fee),
    reference: transaction.reference,
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString(),
    user: transaction.user,
    ledgerEntries: transaction.ledgerEntries.map((entry) => ({
      id: entry.id,
      accountId: entry.accountId,
      assetType: entry.assetType,
      debitAmount: entry.debitAmount.toFixed(18),
      creditAmount: entry.creditAmount.toFixed(18),
      description: entry.description,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

function isStaff(role: UserRole) {
  return role === "ADMIN" || role === "OPERATOR";
}

export const transactionService = {
  async listForUser(
    userId: string,
    limit: number,
    offset: number,
    type?: TransactionType,
    status?: TransactionStatus,
  ) {
    const [records, total] = await transactionRepository.listForUser(userId, limit, offset, type, status);
    return { total, limit, offset, transactions: records.map(presentTransaction) };
  },

  async listAll(limit: number, offset: number, type?: TransactionType, status?: TransactionStatus) {
    const [records, total] = await transactionRepository.listAll(limit, offset, type, status);
    return { total, limit, offset, transactions: records.map(presentTransaction) };
  },

  async getForActor(id: string, actor: { id: string; role: UserRole }) {
    const transaction = await transactionRepository.findById(id);

    if (!transaction || (!isStaff(actor.role) && transaction.userId !== actor.id)) {
      throw new AppError(404, "TRANSACTION_NOT_FOUND", "Transaction not found");
    }

    return presentTransaction(transaction);
  },
};
