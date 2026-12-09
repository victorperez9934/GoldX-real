import { compareDecimal, divideDecimal, multiplyDecimal, subtractDecimal } from "@/lib/decimal";
import type { PriceQuote } from "@/lib/types";

const dayMs = 24 * 60 * 60 * 1000;

function percentChange(current: string, previous: string) {
  const direction = compareDecimal(previous, "0");
  if (direction === 0 || direction === null) {
    return null;
  }

  const difference = subtractDecimal(current, previous);
  if (!difference) {
    return null;
  }

  const ratio = divideDecimal(difference, previous, 6);
  if (!ratio) {
    return null;
  }

  return multiplyDecimal(ratio, "100", 2);
}

export function dayChange(current: PriceQuote, history: PriceQuote[]) {
  const currentMs = Date.parse(current.quotedAt);
  if (!Number.isFinite(currentMs)) {
    return null;
  }

  const prior = history
    .filter((quote) => quote.source === current.source && Date.parse(quote.quotedAt) <= currentMs - dayMs)
    .sort((left, right) => Date.parse(right.quotedAt) - Date.parse(left.quotedAt))[0];

  if (!prior) {
    return null;
  }

  const difference = subtractDecimal(current.pricePerGram, prior.pricePerGram);
  const percent = percentChange(current.pricePerGram, prior.pricePerGram);
  if (!difference || !percent) {
    return null;
  }

  return { difference, percent, comparedAt: prior.quotedAt, source: prior.source };
}
