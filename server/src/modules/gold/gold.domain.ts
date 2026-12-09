import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { decimal } from "../../common/money.js";

export const GRAMS_PER_TROY_OUNCE = new Prisma.Decimal("31.1034768");
export const MAX_QUANTITY_GRAMS = new Prisma.Decimal("10000");
export const ISSUANCE_WALLET_ADDRESS = "gldx:issuance";

export const SIMULATED_PURCHASE_DISCLAIMER =
  "Simulated purchase. GLDX is issued only against verified reserve grams stored in this database.";

export const MOCK_PRICE_LABEL = "Development mock price. This is not a live market feed.";
export const MANUAL_PRICE_LABEL = "Manually recorded development price. This is not a live market feed.";
export const ONLINE_PRICE_LABEL =
  "Current online spot price in USD per troy ounce. Buy and redeem quotes still use the ledger price.";

export function parseOnlineSpotOunce(body: string): Prisma.Decimal {
  const match = body.match(/"price"\s*:\s*([0-9]+(?:\.[0-9]+)?)/);

  if (!match?.[1]) {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The online gold price did not include a USD ounce price");
  }

  const ounce = new Prisma.Decimal(match[1]);

  if (!ounce.isFinite() || ounce.lte(0)) {
    throw new AppError(503, "PRICE_UNAVAILABLE", "The online gold price did not include a USD ounce price");
  }

  return ounce;
}

export type LedgerLine = {
  assetType: "GLDX" | "GOLD_GRAM" | "USD";
  debitAmount: Prisma.Decimal;
  creditAmount: Prisma.Decimal;
};

export type IdempotencyState = "absent" | "replay" | "conflict";

export function ouncePriceToGram(pricePerTroyOunce: Prisma.Decimal): Prisma.Decimal {
  return pricePerTroyOunce.div(GRAMS_PER_TROY_OUNCE).toDecimalPlaces(8, Prisma.Decimal.ROUND_HALF_UP);
}

export function gramPriceToOunce(pricePerGram: Prisma.Decimal): Prisma.Decimal {
  return pricePerGram.mul(GRAMS_PER_TROY_OUNCE).toDecimalPlaces(8, Prisma.Decimal.ROUND_HALF_UP);
}

export function quotePurchase(quantity: Prisma.Decimal, pricePerGram: Prisma.Decimal, feeBps: number) {
  const amount = quantity.mul(pricePerGram).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const fee = amount.mul(feeBps).div(10_000).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return {
    amount,
    fee,
    total: amount.add(fee),
  };
}

export function quotePremium(spotPerTroyOunce: Prisma.Decimal, offerPerTroyOunce: Prisma.Decimal) {
  if (!spotPerTroyOunce.isFinite() || !offerPerTroyOunce.isFinite() || spotPerTroyOunce.lte(0) || offerPerTroyOunce.lte(0)) {
    throw new AppError(400, "INVALID_PRICE", "Premium prices must be greater than zero");
  }

  const spotPerGram = ouncePriceToGram(spotPerTroyOunce);
  const offerPerGram = ouncePriceToGram(offerPerTroyOunce);
  const premiumPerTroyOunce = offerPerTroyOunce.minus(spotPerTroyOunce).toDecimalPlaces(8, Prisma.Decimal.ROUND_HALF_UP);
  const premiumPerGram = offerPerGram.minus(spotPerGram).toDecimalPlaces(8, Prisma.Decimal.ROUND_HALF_UP);
  const premiumPercent = premiumPerTroyOunce.div(spotPerTroyOunce).mul(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const direction = premiumPerTroyOunce.gt(0) ? "PREMIUM" : premiumPerTroyOunce.lt(0) ? "DISCOUNT" : "PAR";

  return {
    spotPerTroyOunce,
    spotPerGram,
    offerPerTroyOunce,
    offerPerGram,
    premiumPerTroyOunce,
    premiumPerGram,
    premiumPercent,
    direction,
  } as const;
}

export function availableGold(balance: Prisma.Decimal, locked: Prisma.Decimal): Prisma.Decimal {
  return balance.minus(locked);
}

export function assertPurchaseAllowed(input: {
  userStatus: string;
  kycStatus: string | null;
  quantity: Prisma.Decimal;
  reserveAvailable: Prisma.Decimal | null;
  reserveVerified: boolean;
  paymentBalance: Prisma.Decimal;
  total: Prisma.Decimal;
  walletAddress: string;
}) {
  if (input.userStatus !== "ACTIVE") {
    throw new AppError(403, "ACCOUNT_INACTIVE", "This account cannot purchase gold");
  }

  if (input.kycStatus !== "APPROVED") {
    throw new AppError(403, "KYC_REQUIRED", "Simulated KYC must be approved before a purchase");
  }

  if (input.quantity.lte(0) || input.quantity.gt(MAX_QUANTITY_GRAMS)) {
    throw new AppError(400, "INVALID_QUANTITY", "Quantity must be greater than 0 and at most 10000 grams");
  }

  if (input.walletAddress === ISSUANCE_WALLET_ADDRESS) {
    throw new AppError(403, "ISSUANCE_ACCOUNT", "The issuance account cannot purchase GLDX");
  }

  if (!input.reserveVerified || input.reserveAvailable === null || input.reserveAvailable.lt(input.quantity)) {
    throw new AppError(409, "INSUFFICIENT_RESERVE", "Verified gold reserves cannot cover this purchase");
  }

  if (input.paymentBalance.lt(input.total)) {
    throw new AppError(402, "INSUFFICIENT_PAYMENT_BALANCE", "Simulated payment balance is too low");
  }

  if (input.total.lte(0)) {
    throw new AppError(409, "INVALID_PRICE", "The current gold price cannot be used for a purchase");
  }
}

export function classifyIdempotencyReplay(
  existing: { userId: string; type: string; quantityGrams: Prisma.Decimal } | null,
  request: { userId: string; quantity: Prisma.Decimal },
): IdempotencyState {
  if (!existing) {
    return "absent";
  }

  if (existing.type === "PURCHASE" && existing.userId === request.userId && existing.quantityGrams.equals(request.quantity)) {
    return "replay";
  }

  return "conflict";
}

export function ledgerIsBalanced(lines: LedgerLine[]): boolean {
  if (lines.length === 0) {
    return false;
  }

  const totals = new Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>();

  for (const line of lines) {
    if (line.debitAmount.lt(0) || line.creditAmount.lt(0)) {
      return false;
    }

    const singleSided =
      (line.debitAmount.gt(0) && line.creditAmount.eq(0)) || (line.creditAmount.gt(0) && line.debitAmount.eq(0));

    if (!singleSided) {
      return false;
    }

    const current = totals.get(line.assetType) ?? { debit: decimal("0"), credit: decimal("0") };
    current.debit = current.debit.add(line.debitAmount);
    current.credit = current.credit.add(line.creditAmount);
    totals.set(line.assetType, current);
  }

  for (const total of totals.values()) {
    if (!total.debit.equals(total.credit) || total.debit.eq(0)) {
      return false;
    }
  }

  return true;
}

export function assertLedgerBalanced(lines: LedgerLine[]) {
  if (!ledgerIsBalanced(lines)) {
    throw new AppError(500, "UNBALANCED_LEDGER", "Ledger entries do not balance");
  }
}
