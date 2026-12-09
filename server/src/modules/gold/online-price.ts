import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { ONLINE_PRICE_LABEL, ouncePriceToGram, parseOnlineSpotOunce } from "./gold.domain.js";
import type { GoldQuote } from "./gold-price.provider.js";

const cacheMs = 60_000;
let cached: { quote: GoldQuote; expiresAt: number } | null = null;

function quotedAtFrom(body: string, receivedAt: Date) {
  const match = body.match(/"updatedAt"\s*:\s*"([^"]+)"/);
  const parsed = match?.[1] ? new Date(match[1]) : receivedAt;
  return Number.isNaN(parsed.getTime()) ? receivedAt : parsed;
}

export function quoteFromOnlineBody(body: string, receivedAt = new Date()): GoldQuote {
  const pricePerTroyOunce = parseOnlineSpotOunce(body);

  return {
    pricePerTroyOunce,
    pricePerGram: ouncePriceToGram(pricePerTroyOunce),
    currency: "USD",
    quotedAt: quotedAtFrom(body, receivedAt),
    source: "gold-api.com",
    label: ONLINE_PRICE_LABEL,
  };
}

export async function readOnlineGoldPrice(now = new Date()): Promise<GoldQuote> {
  if (cached && cached.expiresAt > now.getTime()) {
    return cached.quote;
  }

  let response: Response;

  try {
    response = await fetch(env.GOLD_ONLINE_PRICE_URL, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The online gold price could not be loaded");
  }

  if (!response.ok) {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The online gold price could not be loaded");
  }

  const quote = quoteFromOnlineBody(await response.text(), now);
  cached = { quote, expiresAt: now.getTime() + cacheMs };
  return quote;
}
