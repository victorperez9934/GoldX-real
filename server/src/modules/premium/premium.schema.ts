import { z } from "zod";

export const premiumQuoteSchema = z.object({
  plan: z.enum(["MONTHLY", "SIX_MONTH", "YEARLY"]),
  asset: z.enum(["ETH", "POL", "SOL", "BTC"]),
});

export const premiumPaymentSchema = z.object({
  quoteId: z.string().trim().min(1).max(64),
  txHash: z.string().trim().min(64).max(128),
});
