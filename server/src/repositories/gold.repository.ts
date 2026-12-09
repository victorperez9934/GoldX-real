import type { AllocationStatus, Prisma, ReserveVerificationStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";

export const goldRepository = {
  listPrices(limit: number) {
    return prisma.goldPrice.findMany({
      orderBy: { effectiveAt: "desc" },
      take: limit,
    });
  },

  latestPrice(db: Db = prisma) {
    return db.goldPrice.findFirst({ orderBy: { effectiveAt: "desc" } });
  },

  findReserveForPurchase(quantity: Prisma.Decimal, db: Db) {
    return db.goldReserve.findFirst({
      where: {
        verificationStatus: "VERIFIED",
        availableGoldGrams: { gte: quantity },
      },
      orderBy: { availableGoldGrams: "desc" },
    });
  },

  findReserveForRelease(quantity: Prisma.Decimal, db: Db) {
    return db.goldReserve.findFirst({
      where: {
        verificationStatus: "VERIFIED",
        allocatedGoldGrams: { gte: quantity },
      },
      orderBy: { allocatedGoldGrams: "desc" },
    });
  },

  lockReserve(id: string, db: Db) {
    return db.$queryRaw`SELECT id FROM gold_reserves WHERE id = ${id} FOR UPDATE`;
  },

  allocate(id: string, quantity: Prisma.Decimal, db: Db) {
    return db.goldReserve.updateMany({
      where: {
        id,
        verificationStatus: "VERIFIED",
        availableGoldGrams: { gte: quantity },
      },
      data: {
        availableGoldGrams: { decrement: quantity },
        allocatedGoldGrams: { increment: quantity },
      },
    });
  },

  release(id: string, quantity: Prisma.Decimal, db: Db) {
    return db.goldReserve.updateMany({
      where: {
        id,
        verificationStatus: "VERIFIED",
        allocatedGoldGrams: { gte: quantity },
      },
      data: {
        allocatedGoldGrams: { decrement: quantity },
        availableGoldGrams: { increment: quantity },
      },
    });
  },

  createAllocation(
    data: {
      userId: string;
      transactionId: string;
      allocatedGrams: Prisma.Decimal;
      status: AllocationStatus;
    },
    db: Db,
  ) {
    return db.goldAllocation.create({ data });
  },

  allocationsForUser(userId: string, db: Db) {
    return db.goldAllocation.findMany({
      where: { userId, status: "ALLOCATED" },
      orderBy: { createdAt: "asc" },
    });
  },

  markAllocationReleased(id: string, db: Db) {
    return db.goldAllocation.update({ where: { id }, data: { status: "RELEASED" } });
  },

  reduceAllocation(id: string, allocatedGrams: Prisma.Decimal, db: Db) {
    return db.goldAllocation.update({ where: { id }, data: { allocatedGrams } });
  },

  createReserve(
    data: {
      custodianName: string;
      vaultReference: string;
      totalGoldGrams: Prisma.Decimal;
      allocatedGoldGrams: Prisma.Decimal;
      availableGoldGrams: Prisma.Decimal;
      verificationStatus: ReserveVerificationStatus;
      lastVerifiedAt: Date | null;
    },
    db: Db,
  ) {
    return db.goldReserve.create({ data });
  },

  listReserves() {
    return prisma.goldReserve.findMany({ orderBy: { createdAt: "desc" } });
  },

  reserveTotals() {
    return prisma.goldReserve.aggregate({
      _sum: {
        totalGoldGrams: true,
        allocatedGoldGrams: true,
        availableGoldGrams: true,
      },
    });
  },

  verifiedAvailable() {
    return prisma.goldReserve.aggregate({
      where: { verificationStatus: "VERIFIED" },
      _sum: { totalGoldGrams: true, availableGoldGrams: true, allocatedGoldGrams: true },
    });
  },

  recordPrice(
    data: { pricePerGram: Prisma.Decimal; currency: string; source: string; effectiveAt: Date },
    db: Db,
  ) {
    return db.goldPrice.create({ data });
  },

  token() {
    return prisma.token.findFirst({ orderBy: { createdAt: "asc" } });
  },
};
