import { z } from "zod";

export const kycSubmitSchema = z.object({
  verificationMethod: z.enum(["SIMULATED_DOCUMENT", "MANUAL_REVIEW"]).default("SIMULATED_DOCUMENT"),
});

export const kycRejectSchema = z.object({
  rejectionReason: z.string().trim().min(3).max(500),
});

export const kycListQuerySchema = z.object({
  status: z.enum(["NOT_SUBMITTED", "PENDING", "APPROVED", "REJECTED"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
