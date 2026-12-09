import { z } from "zod";
import { quantitySchema } from "../../common/schemas.js";

export const calculateQuerySchema = z.object({
  quantityGrams: quantitySchema,
});

export const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const purchaseSchema = z.object({
  quantityGrams: quantitySchema,
});

export const redeemSchema = z.object({
  quantityGrams: quantitySchema,
  redemptionMethod: z.enum(["VAULT_PICKUP", "INSURED_DELIVERY"]),
});
