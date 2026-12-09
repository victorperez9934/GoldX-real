import { z } from "zod";
import { pageQuerySchema } from "../../common/schemas.js";

export const transactionQuerySchema = pageQuerySchema.extend({
  type: z.enum(["PURCHASE", "REDEMPTION", "TRANSFER", "MINT", "BURN"]).optional(),
  status: z.enum(["PENDING", "PROCESSING", "COMPLETED", "FAILED", "REJECTED", "CANCELLED"]).optional(),
});
