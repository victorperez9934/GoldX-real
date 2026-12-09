import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { CHAIN_IDS, type LinkNetwork } from "../blockchain/blockchain.domain.js";
import { env } from "../../config/env.js";

export const PREMIUM_NATIVE = {
  ETHEREUM: { chainId: CHAIN_IDS.ETHEREUM, symbol: "ETH", name: "Ether" },
  POLYGON: { chainId: CHAIN_IDS.POLYGON, symbol: "POL", name: "POL" },
  SEPOLIA: { chainId: CHAIN_IDS.SEPOLIA, symbol: "ETH", name: "Sepolia Ether" },
  AMOY: { chainId: CHAIN_IDS.AMOY, symbol: "POL", name: "POL" },
} as const;

const defaultRpc: Record<LinkNetwork, string> = {
  ETHEREUM: "https://cloudflare-eth.com",
  POLYGON: "https://polygon-rpc.com",
  SEPOLIA: "https://rpc.sepolia.org",
  AMOY: "https://rpc-amoy.polygon.technology",
};

export const PREMIUM_PLANS = ["MONTHLY", "SIX_MONTH", "YEARLY"] as const;
export type PremiumPlan = (typeof PREMIUM_PLANS)[number];

export const PREMIUM_PLAN_MONTHS: Record<PremiumPlan, number> = {
  MONTHLY: 1,
  SIX_MONTH: 6,
  YEARLY: 12,
};

export const PREMIUM_PLAN_LABEL: Record<PremiumPlan, string> = {
  MONTHLY: "Monthly",
  SIX_MONTH: "6 monthly",
  YEARLY: "Yearly",
};

export const PREMIUM_ASSETS = ["ETH", "SOL", "BTC", "POL"] as const;
export type PremiumAsset = (typeof PREMIUM_ASSETS)[number];

export const PREMIUM_NETWORKS = ["ETHEREUM", "POLYGON", "SOLANA", "BITCOIN"] as const;
export type PremiumNetwork = (typeof PREMIUM_NETWORKS)[number];

export const PREMIUM_NETWORK_INFO: Record<PremiumAsset, { network: PremiumNetwork; networkName: string }> = {
  ETH: { network: "ETHEREUM", networkName: "Ethereum" },
  POL: { network: "POLYGON", networkName: "Polygon" },
  SOL: { network: "SOLANA", networkName: "Solana" },
  BTC: { network: "BITCOIN", networkName: "Bitcoin" },
};

export const QUOTE_TTL_MS = 10 * 60 * 1000;

export const PREMIUM_ASSET_INFO: Record<
  PremiumAsset,
  { symbol: string; name: string; decimals: number; chainId: number | null; pair: string }
> = {
  ETH: { symbol: "ETH", name: "Ethereum", decimals: 18, chainId: CHAIN_IDS.ETHEREUM, pair: "ETH-USD" },
  POL: { symbol: "POL", name: "Polygon", decimals: 18, chainId: CHAIN_IDS.POLYGON, pair: "POL-USD" },
  SOL: { symbol: "SOL", name: "Solana", decimals: 9, chainId: null, pair: "SOL-USD" },
  BTC: { symbol: "BTC", name: "Bitcoin", decimals: 8, chainId: null, pair: "BTC-USD" },
};

export type ObservedNativeTransfer = {
  hash: string;
  from: string;
  to: string | null;
  valueWei: string;
  input: string;
  status: "SUCCESS" | "FAILED" | "PENDING";
  blockNumber: bigint | null;
  paidAt: Date | null;
};

export function premiumCatalog() {
  const evmTreasury = env.PREMIUM_TREASURY_ADDRESS?.toLowerCase() ?? null;
  const treasuries: Record<PremiumAsset, string | null> = {
    ETH: evmTreasury,
    POL: evmTreasury,
    SOL: env.PREMIUM_SOL_TREASURY ?? null,
    BTC: env.PREMIUM_BTC_TREASURY ?? null,
  };

  return {
    monthlyUsd: env.PREMIUM_MONTHLY_USD,
    plans: PREMIUM_PLANS.map((plan) => ({
      plan,
      label: PREMIUM_PLAN_LABEL[plan],
      months: PREMIUM_PLAN_MONTHS[plan],
      usdAmount: planUsd(env.PREMIUM_MONTHLY_USD, plan),
    })),
    assets: PREMIUM_ASSETS.map((asset) => ({
      asset,
      ...PREMIUM_ASSET_INFO[asset],
      ...PREMIUM_NETWORK_INFO[asset],
      treasury: treasuries[asset],
    })),
  };
}

export function premiumPaymentsOpen() {
  return premiumCatalog().assets.some((asset) => asset.treasury !== null);
}

export function planUsd(monthlyUsd: string, plan: PremiumPlan) {
  return new Prisma.Decimal(monthlyUsd).mul(PREMIUM_PLAN_MONTHS[plan]).toFixed(2);
}

export function usdToMinorUnits(usdAmount: string, rateUsdPerCoin: string, decimals: number) {
  const usd = new Prisma.Decimal(usdAmount);
  const rate = new Prisma.Decimal(rateUsdPerCoin);

  if (!usd.isFinite() || !rate.isFinite() || usd.lte(0) || rate.lte(0)) {
    throw new AppError(400, "INVALID_PRICE", "Premium prices must be greater than zero");
  }

  const minor = usd.div(rate).mul(new Prisma.Decimal(10).pow(decimals)).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);

  if (minor.lte(0)) {
    throw new AppError(400, "INVALID_PRICE", "The premium converted to less than one unit of this asset");
  }

  return minor.toFixed(0);
}

export function formatMinorUnits(minorUnits: string, decimals: number) {
  const value = BigInt(minorUnits);
  const scale = 10n ** BigInt(decimals);
  const whole = value / scale;
  const fraction = (value % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction.length > 0 ? `${whole.toString()}.${fraction}` : whole.toString();
}

export function canonicalPaymentId(asset: PremiumAsset, txHash: string) {
  const value = txHash.trim();

  if (asset === "ETH" || asset === "POL") {
    if (!/^0x[0-9a-fA-F]{64}$/.test(value)) {
      throw new AppError(400, "INVALID_TRANSACTION", "An EVM transfer hash must be 32 bytes of hex.");
    }

    return value.toLowerCase();
  }

  if (asset === "BTC") {
    const hash = value.toLowerCase().replace(/^0x/, "");

    if (!/^[0-9a-f]{64}$/.test(hash)) {
      throw new AppError(400, "INVALID_TRANSACTION", "A Bitcoin transaction id must be 32 bytes of hex.");
    }

    return hash;
  }

  if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(value)) {
    throw new AppError(400, "INVALID_TRANSACTION", "A Solana signature must be base58.");
  }

  return value;
}

export function assertQuotedPayment(input: {
  asset: PremiumAsset;
  to: string | null;
  minorUnits: string;
  treasury: string;
  expectedMinorUnits: string;
  paidAt: Date | null;
  quoteCreatedAt: Date;
}) {
  const destination = input.to ?? "";
  const treasuryMatches =
    input.asset === "SOL" ? destination === input.treasury : destination.toLowerCase() === input.treasury.toLowerCase();

  if (!treasuryMatches) {
    throw new AppError(400, "PAYMENT_RECIPIENT", "The transfer was not sent to the GoldX receiving address.");
  }

  if (BigInt(input.minorUnits) !== BigInt(input.expectedMinorUnits)) {
    throw new AppError(400, "PAYMENT_AMOUNT", "The transfer amount does not match the quoted premium price.");
  }

  if (!input.paidAt || input.paidAt.getTime() + 120_000 < input.quoteCreatedAt.getTime()) {
    throw new AppError(400, "PAYMENT_BEFORE_QUOTE", "That transfer was sent before this premium quote.");
  }
}

export function addUtcMonths(from: Date, months: number) {
  const target = new Date(
    Date.UTC(
      from.getUTCFullYear(),
      from.getUTCMonth() + months,
      1,
      from.getUTCHours(),
      from.getUTCMinutes(),
      from.getUTCSeconds(),
      from.getUTCMilliseconds(),
    ),
  );
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(from.getUTCDate(), lastDay));
  return target;
}

export function nextPremiumExpiry(currentExpiresAt: Date | null, plan: PremiumPlan, now: Date) {
  const startsAt = currentExpiresAt && currentExpiresAt.getTime() > now.getTime() ? currentExpiresAt : now;
  return { startsAt, expiresAt: addUtcMonths(startsAt, PREMIUM_PLAN_MONTHS[plan]) };
}

export function premiumRpcUrl(network: LinkNetwork) {
  const override = {
    ETHEREUM: env.PREMIUM_RPC_ETHEREUM,
    POLYGON: env.PREMIUM_RPC_POLYGON,
    SEPOLIA: env.PREMIUM_RPC_SEPOLIA,
    AMOY: env.PREMIUM_RPC_AMOY,
  }[network];

  return override ?? defaultRpc[network];
}

export function solanaRpcUrl() {
  return env.PREMIUM_RPC_SOLANA ?? "https://api.mainnet-beta.solana.com";
}

export function assertPremiumPayment(input: {
  observed: ObservedNativeTransfer;
  payer: string;
  treasury: string;
  priceWei: string;
}) {
  if (input.observed.status === "PENDING") {
    throw new AppError(409, "PAYMENT_PENDING", "The transfer is not confirmed yet.");
  }

  if (input.observed.status !== "SUCCESS") {
    throw new AppError(400, "PAYMENT_FAILED", "The transfer did not succeed.");
  }

  if (input.observed.blockNumber === null) {
    throw new AppError(400, "PAYMENT_FAILED", "The transfer has no confirmed block.");
  }

  const inputData = input.observed.input === "" ? "0x" : input.observed.input;

  if (inputData !== "0x") {
    throw new AppError(400, "PAYMENT_NOT_NATIVE", "Premium is a native-coin transfer. A contract call is not accepted.");
  }

  const recipient = input.observed.to?.toLowerCase() ?? "";

  if (recipient !== input.treasury.toLowerCase()) {
    throw new AppError(400, "PAYMENT_RECIPIENT", "The transfer was not sent to the GoldX receiving address.");
  }

  if (input.observed.from.toLowerCase() !== input.payer.toLowerCase()) {
    throw new AppError(400, "PAYMENT_PAYER", "The transfer must come from the verified wallet.");
  }

  if (BigInt(input.observed.valueWei) !== BigInt(input.priceWei)) {
    throw new AppError(400, "PAYMENT_AMOUNT", "The transfer amount does not match the premium price.");
  }
}
