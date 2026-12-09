import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { PREMIUM_ASSET_INFO, type PremiumAsset } from "./premium.domain.js";

const cacheTtlMs = 60_000;
let cache: { at: number; rates: Partial<Record<PremiumAsset, string>> } | null = null;

export function parseSpotUsd(body: string) {
  const match = body.match(/"amount"\s*:\s*"([0-9]+(?:\.[0-9]+)?)"/);

  if (!match) {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The asset price could not be read.");
  }

  const amount = new Prisma.Decimal(match[1]);

  if (!amount.isFinite() || amount.lte(0)) {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The asset price could not be read.");
  }

  return match[1];
}

export async function readAssetRates() {
  if (cache && Date.now() - cache.at < cacheTtlMs) {
    return cache.rates;
  }

  const entries = await Promise.all(
    (Object.keys(PREMIUM_ASSET_INFO) as PremiumAsset[]).map(async (asset) => {
      try {
        return [asset, await readSpot(PREMIUM_ASSET_INFO[asset].pair)] as const;
      } catch {
        return [asset, null] as const;
      }
    }),
  );
  const rates: Partial<Record<PremiumAsset, string>> = {};

  for (const [asset, rate] of entries) {
    if (rate) {
      rates[asset] = rate;
    }
  }

  cache = { at: Date.now(), rates };
  return rates;
}

async function readSpot(pair: string) {
  let response: Response;

  try {
    response = await fetch(`https://api.coinbase.com/v2/prices/${pair}/spot`, {
      headers: { accept: "application/json", "user-agent": "GoldX/0.1" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The asset price could not be loaded.");
  }

  if (!response.ok) {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The asset price could not be loaded.");
  }

  return parseSpotUsd(await response.text());
}
