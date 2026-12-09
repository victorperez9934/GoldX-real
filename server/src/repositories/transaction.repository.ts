import type { Prisma, TransactionStatus, TransactionType } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";
import type { LedgerLine } from "../modules/gold/gold.domain.js";
import { publicUserSelect } from "./user.repository.js";

const transactionInclude = {
  ledgerEntries: { orderBy: { createdAt: "asc" as const } },
  user: { select: publicUserSelect },
} satisfies Prisma.TransactionInclude;

export const transactionRepository = {
  findByIdempotencyKey(idempotencyKey: string, db: Db = prisma) {
    return db.transaction.findUnique({ where: { idempotencyKey } });
  },

  findById(id: string, db: Db = prisma) {
    return db.transaction.findUnique({ where: { id }, include: transactionInclude });
  },

  listForUser(
    userId: string,
    limit: number,
    offset: number,
    type?: TransactionType,
    status?: TransactionStatus,
  ) {
    const where = {
      userId,
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
    };
    return prisma.$transaction([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        include: transactionInclude,
      }),
      prisma.transaction.count({ where }),
    ]);
  },

  listAll(limit: number, offset: number, type?: TransactionType, status?: TransactionStatus) {
    const where = {
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
    };
    return prisma.$transaction([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        include: transactionInclude,
      }),
      prisma.transaction.count({ where }),
    ]);
  },

  countCompletedPurchases() {
    return prisma.transaction.count({ where: { type: "PURCHASE", status: "COMPLETED" } });
  },

  completedPurchaseVolume() {
    return prisma.transaction.aggregate({
      where: { type: "PURCHASE", status: "COMPLETED" },
      _sum: { amount: true, quantityGrams: true },
      _count: { _all: true },
    });
  },

  create(
    data: {
      userId: string;
      type: TransactionType;
      status: TransactionStatus;
      quantityGrams: Prisma.Decimal;
      goldPricePerGram: Prisma.Decimal;
      amount: Prisma.Decimal;
      currency: string;
      fee: Prisma.Decimal;
      idempotencyKey: string;
      reference: string;
    },
    db: Db,
  ) {
    return db.transaction.create({ data });
  },

  createLedgerLines(
    transactionId: string,
    lines: Array<LedgerLine & { accountId: string; description: string }>,
    db: Db,
  ) {
    return db.ledgerEntry.createMany({
      data: lines.map((line) => ({
        transactionId,
        accountId: line.accountId,
        debitAmount: line.debitAmount,
        creditAmount: line.creditAmount,
        assetType: line.assetType,
        description: line.description,
      })),
    });
  },

  history(accountId: string, limit: number, offset: number) {
    const where = { accountId };
    return prisma.$transaction([
      prisma.ledgerEntry.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        include: { transaction: { select: { id: true, reference: true, type: true, status: true } } },
      }),
      prisma.ledgerEntry.count({ where }),
    ]);
  },
};
