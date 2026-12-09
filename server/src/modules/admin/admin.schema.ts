import { z } from "zod";
import { pageQuerySchema } from "../../common/schemas.js";

export const transactionListQuerySchema = pageQuerySchema.extend({
  type: z.enum(["PURCHASE", "REDEMPTION", "TRANSFER", "MINT", "BURN"]).optional(),
  status: z.enum(["PENDING", "PROCESSING", "COMPLETED", "FAILED", "REJECTED", "CANCELLED"]).optional(),
});

export const redemptionListQuerySchema = pageQuerySchema.extend({
  status: z.enum(["REQUESTED", "APPROVED", "REJECTED", "FULFILLED", "CANCELLED"]).optional(),
});

export const redemptionApproveSchema = z.object({
  reviewNote: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(3).max(500).optional(),
  ),
});

export const redemptionRejectSchema = z.object({
  reviewNote: z.string().trim().min(3).max(500),
});

export const reserveSchema = z.object({
  custodianName: z.string().trim().min(2).max(120),
  vaultReference: z.string().trim().min(2).max(80),
  totalGoldGrams: z.string().trim().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/),
  verificationStatus: z.enum(["UNVERIFIED", "PENDING", "VERIFIED", "DISCREPANCY"]).default("UNVERIFIED"),
});
