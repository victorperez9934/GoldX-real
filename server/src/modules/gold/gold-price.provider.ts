import type { GoldPrice } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { goldRepository } from "../../repositories/gold.repository.js";
import {
  gramPriceToOunce,
  MANUAL_PRICE_LABEL,
  MOCK_PRICE_LABEL,
  ouncePriceToGram,
} from "./gold.domain.js";

export type GoldQuote = {
  pricePerTroyOunce: Prisma.Decimal;
  pricePerGram: Prisma.Decimal;
  currency: "USD";
  quotedAt: Date;
  source: string;
  label: string;
};

export interface GoldPriceProvider {
  getCurrentPrice(): Promise<GoldQuote>;
  getHistory(limit: number): Promise<GoldQuote[]>;
}

function quoteFromStored(row: GoldPrice, label: string): GoldQuote {
  return {
    pricePerGram: row.pricePerGram,
    pricePerTroyOunce: gramPriceToOunce(row.pricePerGram),
    currency: "USD",
    quotedAt: row.effectiveAt,
    source: row.source,
    label,
  };
}

function labelForSource(source: string): string {
  if (source === "mock") {
    return MOCK_PRICE_LABEL;
  }

  return MANUAL_PRICE_LABEL;
}

export const mockGoldPriceProvider: GoldPriceProvider = {
  async getCurrentPrice() {
    const pricePerTroyOunce = new Prisma.Decimal(env.MOCK_GOLD_USD_PER_TROY_OUNCE);
    const pricePerGram = ouncePriceToGram(pricePerTroyOunce);

    if (pricePerGram.lte(0)) {
      throw new AppError(500, "INVALID_PRICE", "The mock gold price must be greater than zero");
    }

    return {
      pricePerTroyOunce,
      pricePerGram,
      currency: "USD",
      quotedAt: new Date(),
      source: "mock",
      label: MOCK_PRICE_LABEL,
    };
  },

  async getHistory(limit: number) {
    const rows = await goldRepository.listPrices(limit);
    return rows.map((row) => quoteFromStored(row, labelForSource(row.source)));
  },
};

export const manualGoldPriceProvider: GoldPriceProvider = {
  async getCurrentPrice() {
    const row = await goldRepository.latestPrice();

    if (!row) {
      throw new AppError(404, "PRICE_UNAVAILABLE", "No gold price has been recorded");
    }

    return quoteFromStored(row, labelForSource(row.source));
  },

  async getHistory(limit: number) {
    const rows = await goldRepository.listPrices(limit);
    return rows.map((row) => quoteFromStored(row, labelForSource(row.source)));
  },
};

export function getGoldPriceProvider(): GoldPriceProvider {
  if (env.GOLD_PRICE_PROVIDER === "manual") {
    return manualGoldPriceProvider;
  }

  return mockGoldPriceProvider;
}
