import type { Prisma } from "@prisma/client";
import { availableGold } from "../modules/gold/gold.domain.js";
import { grams, money, unitPrice } from "./money.js";

type WalletRecord = {
  id: string;
  address: string;
  goldBalance: Prisma.Decimal;
  paymentBalance: Prisma.Decimal;
  currency: string;
  updatedAt: Date;
};

export function presentWallet(wallet: WalletRecord, locked: Prisma.Decimal) {
  return {
    id: wallet.id,
    address: wallet.address,
    addressType: "internal-ledger" as const,
    goldBalance: grams(wallet.goldBalance),
    lockedGold: grams(locked),
    availableGold: grams(availableGold(wallet.goldBalance, locked)),
    paymentBalance: money(wallet.paymentBalance),
    currency: wallet.currency,
    updatedAt: wallet.updatedAt.toISOString(),
  };
}

export function presentQuote(quote: {
  pricePerTroyOunce: Prisma.Decimal;
  pricePerGram: Prisma.Decimal;
  currency: string;
  quotedAt: Date;
  source: string;
  label: string;
}) {
  return {
    pricePerTroyOunce: unitPrice(quote.pricePerTroyOunce),
    pricePerGram: unitPrice(quote.pricePerGram),
    currency: quote.currency,
    quotedAt: quote.quotedAt.toISOString(),
    source: quote.source,
    label: quote.label,
  };
}

export function presentMoney(value: Prisma.Decimal) {
  return money(value);
}
