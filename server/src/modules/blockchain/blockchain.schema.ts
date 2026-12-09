import { z } from "zod";
import { pageQuerySchema } from "../../common/schemas.js";

export const chainNetworkSchema = z.enum(["ETHEREUM", "POLYGON", "SEPOLIA", "AMOY"]);

export const chainAccountSchema = z.object({
  network: chainNetworkSchema,
  address: z.string().trim().min(1).max(80),
});

export const chainAccountQuerySchema = z.object({
  network: chainNetworkSchema.default("ETHEREUM"),
});

export const chainOperationQuerySchema = pageQuerySchema;

export const walletChallengeSchema = z.object({
  network: chainNetworkSchema,
  address: z.string().trim().min(1).max(80),
});

export const walletVerifySchema = z.object({
  challengeId: z.string().trim().min(1).max(64),
  signature: z.string().trim().regex(/^0x[0-9a-fA-F]{130}$/, "Signature must be a 65-byte hex value"),
});

export const walletDisconnectSchema = z.object({
  network: chainNetworkSchema,
});
