import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

const envFiles = [
  path.resolve(moduleDir, "../../../.env"),
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
];

const loaded = new Set<string>();

for (const envFile of envFiles) {
  if (!loaded.has(envFile) && fs.existsSync(envFile)) {
    dotenv.config({ path: envFile });
    loaded.add(envFile);
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(15).default(12),
  GOLD_PRICE_PROVIDER: z.enum(["mock", "manual"]).default("mock"),
  MOCK_GOLD_USD_PER_TROY_OUNCE: z
    .string()
    .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/)
    .default("2650.00"),
  GOLD_ONLINE_PRICE_URL: z.string().url().default("https://api.gold-api.com/price/XAU"),
  PURCHASE_FEE_BPS: z.coerce.number().int().min(0).max(1000).default(100),
  PREMIUM_TREASURY_ADDRESS: optionalEnv(z.string().regex(/^0x[0-9a-fA-F]{40}$/)),
  PREMIUM_SOL_TREASURY: optionalEnv(z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)),
  PREMIUM_BTC_TREASURY: optionalEnv(z.string().regex(/^(?:[13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[ac-hj-np-z02-9]{11,71})$/)),
  PREMIUM_MONTHLY_USD: z.string().regex(/^(?:[1-9]\d{0,6})\.\d{2}$/).default("10.00"),
  PREMIUM_RPC_ETHEREUM: optionalEnv(z.string().url()),
  PREMIUM_RPC_POLYGON: optionalEnv(z.string().url()),
  PREMIUM_RPC_SEPOLIA: optionalEnv(z.string().url()),
  PREMIUM_RPC_AMOY: optionalEnv(z.string().url()),
  PREMIUM_RPC_SOLANA: optionalEnv(z.string().url()),
  PREMIUM_BTC_API_URL: z.string().url().default("https://blockstream.info/api"),
  BLOCKCHAIN_MODE: z.literal("disabled").default("disabled"),
  BLOCKCHAIN_NETWORK: optionalEnv(z.enum(["ethereum", "polygon", "sepolia", "amoy"])),
  BLOCKCHAIN_RPC_URL: optionalEnv(z.string().url()),
  BLOCKCHAIN_TOKEN_ADDRESS: optionalEnv(z.string().regex(/^0x[0-9a-fA-F]{40}$/)),
});

function optionalEnv<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? undefined : value), schema.optional());
}

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
