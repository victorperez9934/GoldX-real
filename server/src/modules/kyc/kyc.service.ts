import type { KycVerificationMethod } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { runInTransaction } from "../../lib/unitOfWork.js";
import { auditRepository, notificationRepository } from "../../repositories/audit.repository.js";
import { kycRepository } from "../../repositories/kyc.repository.js";
import { SIMULATED_KYC_DISCLAIMER } from "../auth/passwordPolicy.js";

function presentKyc(record: {
  id: string;
  userId: string;
  status: string;
  verificationMethod: string;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    userId: record.userId,
    status: record.status,
    verificationMethod: record.verificationMethod,
    reviewedBy: record.reviewedBy,
    reviewedAt: record.reviewedAt?.toISOString() ?? null,
    rejectionReason: record.rejectionReason,
    submittedAt: record.submittedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    disclaimer: SIMULATED_KYC_DISCLAIMER,
  };
}

export const kycService = {
  async status(userId: string) {
    const record = await kycRepository.findByUserId(userId);

    if (!record) {
      throw new AppError(404, "KYC_NOT_FOUND", "KYC record not found");
    }

    return presentKyc(record);
  },

  async submit(userId: string, verificationMethod: KycVerificationMethod) {
    const record = await kycRepository.findByUserId(userId);

    if (!record) {
      throw new AppError(404, "KYC_NOT_FOUND", "KYC record not found");
    }

    if (record.status === "APPROVED") {
      throw new AppError(409, "KYC_ALREADY_APPROVED", "Simulated KYC is already approved");
    }

    if (record.status === "PENDING") {
      throw new AppError(409, "KYC_PENDING", "Simulated KYC is already waiting for review");
    }

    const updated = await kycRepository.submit(userId, verificationMethod);
    return presentKyc(updated);
  },

  async list(status: Parameters<typeof kycRepository.list>[0], limit: number, offset: number) {
    const [records, total] = await kycRepository.list(status, limit, offset);
    return {
      total,
      limit,
      offset,
      records: records.map((record) => ({
        ...presentKyc(record),
        user: record.user,
      })),
    };
  },

  async approve(id: string, actorId: string, ipAddress: string | null) {
    const record = await kycRepository.findById(id);

    if (!record) {
      throw new AppError(404, "KYC_NOT_FOUND", "KYC record not found");
    }

    if (record.userId === actorId) {
      throw new AppError(403, "SELF_REVIEW", "You cannot review your own KYC record");
    }

    const reviewedAt = new Date();

    await runInTransaction(async (tx) => {
      const updated = await kycRepository.review(
        id,
        { status: "APPROVED", reviewedBy: actorId, reviewedAt, rejectionReason: null },
        tx,
      );

      if (updated.count !== 1) {
        throw new AppError(409, "KYC_NOT_PENDING", "Only a pending KYC record can be approved");
      }

      await auditRepository.create(
        {
          actorId,
          action: "KYC_APPROVE",
          entityType: "Kyc",
          entityId: id,
          previousValues: { status: record.status },
          newValues: { status: "APPROVED" },
          ipAddress,
        },
        tx,
      );

      await notificationRepository.create(
        {
          userId: record.userId,
          type: "KYC_UPDATE",
          title: "Simulated KYC approved",
          body: "Your simulated verification was approved. No identity document was stored.",
        },
        tx,
      );
    });

    const fresh = await kycRepository.findById(id);

    if (!fresh) {
      throw new AppError(404, "KYC_NOT_FOUND", "KYC record not found");
    }

    return { ...presentKyc(fresh), user: fresh.user };
  },

  async reject(id: string, actorId: string, rejectionReason: string, ipAddress: string | null) {
    const record = await kycRepository.findById(id);

    if (!record) {
      throw new AppError(404, "KYC_NOT_FOUND", "KYC record not found");
    }

    if (record.userId === actorId) {
      throw new AppError(403, "SELF_REVIEW", "You cannot review your own KYC record");
    }

    const reviewedAt = new Date();

    await runInTransaction(async (tx) => {
      const updated = await kycRepository.review(
        id,
        { status: "REJECTED", reviewedBy: actorId, reviewedAt, rejectionReason },
        tx,
      );

      if (updated.count !== 1) {
        throw new AppError(409, "KYC_NOT_PENDING", "Only a pending KYC record can be rejected");
      }

      await auditRepository.create(
        {
          actorId,
          action: "KYC_REJECT",
          entityType: "Kyc",
          entityId: id,
          previousValues: { status: record.status },
          newValues: { status: "REJECTED", rejectionReason },
          ipAddress,
        },
        tx,
      );

      await notificationRepository.create(
        {
          userId: record.userId,
          type: "KYC_UPDATE",
          title: "Simulated KYC rejected",
          body: rejectionReason,
        },
        tx,
      );
    });

    const fresh = await kycRepository.findById(id);

    if (!fresh) {
      throw new AppError(404, "KYC_NOT_FOUND", "KYC record not found");
    }

    return { ...presentKyc(fresh), user: fresh.user };
  },
};
