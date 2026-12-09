import type { KycStatus, KycVerificationMethod, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";
import { publicUserSelect } from "./user.repository.js";

const reviewSelect = {
  id: true,
  userId: true,
  status: true,
  verificationMethod: true,
  reviewedBy: true,
  reviewedAt: true,
  rejectionReason: true,
  submittedAt: true,
  createdAt: true,
  updatedAt: true,
  user: { select: publicUserSelect },
} satisfies Prisma.KycSelect;

export const kycRepository = {
  findByUserId(userId: string, db: Db = prisma) {
    return db.kyc.findUnique({ where: { userId } });
  },

  findById(id: string, db: Db = prisma) {
    return db.kyc.findUnique({ where: { id }, select: reviewSelect });
  },

  list(status: KycStatus | undefined, limit: number, offset: number) {
    const where = status ? { status } : {};
    return prisma.$transaction([
      prisma.kyc.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        select: reviewSelect,
      }),
      prisma.kyc.count({ where }),
    ]);
  },

  countByStatus(status: KycStatus) {
    return prisma.kyc.count({ where: { status } });
  },

  create(data: { userId: string; verificationMethod: KycVerificationMethod }, db: Db) {
    return db.kyc.create({ data });
  },

  submit(userId: string, verificationMethod: KycVerificationMethod) {
    return prisma.kyc.update({
      where: { userId },
      data: {
        status: "PENDING",
        verificationMethod,
        submittedAt: new Date(),
        rejectionReason: null,
        reviewedBy: null,
        reviewedAt: null,
      },
    });
  },

  review(
    id: string,
    data: {
      status: "APPROVED" | "REJECTED";
      reviewedBy: string;
      reviewedAt: Date;
      rejectionReason: string | null;
    },
    db: Db,
  ) {
    return db.kyc.updateMany({
      where: { id, status: "PENDING" },
      data,
    });
  },
};
