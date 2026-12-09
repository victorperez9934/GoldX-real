import type { Prisma, RedemptionMethod, RedemptionStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { zero, type Db } from "../common/money.js";
import { LOCKED_REDEMPTION_STATUSES } from "../modules/redemption/redemption.domain.js";
import { publicUserSelect } from "./user.repository.js";

const redemptionInclude = {
  user: { select: publicUserSelect },
} satisfies Prisma.RedemptionRequestInclude;

export const redemptionRepository = {
  async sumLockedGrams(userId: string, db: Db = prisma) {
    const result = await db.redemptionRequest.aggregate({
      where: { userId, status: { in: [...LOCKED_REDEMPTION_STATUSES] } },
      _sum: { quantityGrams: true },
    });
    return result._sum.quantityGrams ?? zero();
  },

  findById(id: string, db: Db = prisma) {
    return db.redemptionRequest.findUnique({ where: { id }, include: redemptionInclude });
  },

  listForUser(userId: string, limit: number, offset: number) {
    const where = { userId };
    return prisma.$transaction([
      prisma.redemptionRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        include: redemptionInclude,
      }),
      prisma.redemptionRequest.count({ where }),
    ]);
  },

  listAll(limit: number, offset: number, status?: RedemptionStatus) {
    const where = status ? { status } : {};
    return prisma.$transaction([
      prisma.redemptionRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        include: redemptionInclude,
      }),
      prisma.redemptionRequest.count({ where }),
    ]);
  },

  countByStatus(status: RedemptionStatus) {
    return prisma.redemptionRequest.count({ where: { status } });
  },

  create(
    data: {
      userId: string;
      quantityGrams: Prisma.Decimal;
      redemptionMethod: RedemptionMethod;
      fee: Prisma.Decimal;
      reference: string;
    },
    db: Db,
  ) {
    return db.redemptionRequest.create({ data, include: redemptionInclude });
  },

  claim(
    id: string,
    status: "FULFILLED" | "REJECTED",
    reviewedBy: string,
    reviewedAt: Date,
    reviewNote: string | null,
    db: Db,
  ) {
    return db.redemptionRequest.updateMany({
      where: { id, status: "REQUESTED" },
      data: { status, reviewedBy, reviewedAt, reviewNote },
    });
  },
};
