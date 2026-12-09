import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import {
  assertPurchaseAllowed,
  classifyIdempotencyReplay,
  gramPriceToOunce,
  ledgerIsBalanced,
  ouncePriceToGram,
  parseOnlineSpotOunce,
  quotePremium,
  quotePurchase,
} from "./gold.domain.js";

const decimal = (value: string) => new Prisma.Decimal(value);

describe("gold price conversion", () => {
  it("converts a troy ounce price into an exact gram price", () => {
    const perGram = ouncePriceToGram(decimal("3110.34768"));
    assert.equal(perGram.toFixed(8), "100.00000000");
    assert.equal(gramPriceToOunce(perGram).toFixed(8), "3110.34768000");
  });

  it("uses 31.1034768 grams per troy ounce", () => {
    const perGram = ouncePriceToGram(decimal("31.1034768"));
    assert.equal(perGram.toFixed(8), "1.00000000");
  });

  it("reads the online ounce price from the response text", () => {
    const ounce = parseOnlineSpotOunce('{"price":3817.090088,"symbol":"XAU","updatedAt":"2026-12-07T00:07:49Z"}');
    assert.equal(ounce.toFixed(8), "3817.09008800");
    assert.equal(gramPriceToOunce(ouncePriceToGram(ounce)).toFixed(6), "3817.090088");
  });
});

describe("purchase quote", () => {
  it("rounds the fee with decimal half-up arithmetic", () => {
    const priced = quotePurchase(decimal("10"), decimal("75.25"), 100);
    assert.equal(priced.amount.toFixed(2), "752.50");
    assert.equal(priced.fee.toFixed(2), "7.53");
    assert.equal(priced.total.toFixed(2), "760.03");
  });
});

describe("gold premium", () => {
  it("measures the ledger quote against the online spot", () => {
    const above = quotePremium(decimal("100"), decimal("110"));
    assert.equal(above.direction, "PREMIUM");
    assert.equal(above.premiumPerTroyOunce.toFixed(8), "10.00000000");
    assert.equal(above.premiumPercent.toFixed(2), "10.00");

    const below = quotePremium(decimal("100"), decimal("90"));
    assert.equal(below.direction, "DISCOUNT");
    assert.equal(below.premiumPerTroyOunce.toFixed(8), "-10.00000000");
    assert.equal(below.premiumPercent.toFixed(2), "-10.00");

    const level = quotePremium(decimal("2650"), decimal("2650"));
    assert.equal(level.direction, "PAR");
    assert.equal(level.premiumPercent.toFixed(2), "0.00");
  });
});

describe("purchase guards", () => {
  const base = {
    userStatus: "ACTIVE",
    kycStatus: "APPROVED",
    quantity: decimal("1"),
    reserveAvailable: decimal("5"),
    reserveVerified: true,
    paymentBalance: decimal("1000.00"),
    total: decimal("100.00"),
    walletAddress: "gldx:customer",
  };

  it("allows a covered verified purchase", () => {
    assert.doesNotThrow(() => assertPurchaseAllowed(base));
  });

  it("rejects purchases before simulated KYC approval", () => {
    assert.throws(() => assertPurchaseAllowed({ ...base, kycStatus: "PENDING" }), (error: unknown) => {
      return error instanceof AppError && error.code === "KYC_REQUIRED";
    });
  });

  it("rejects unverified or insufficient reserves", () => {
    assert.throws(() => assertPurchaseAllowed({ ...base, reserveVerified: false }), (error: unknown) => {
      return error instanceof AppError && error.code === "INSUFFICIENT_RESERVE";
    });
    assert.throws(() => assertPurchaseAllowed({ ...base, reserveAvailable: decimal("0.5") }), (error: unknown) => {
      return error instanceof AppError && error.code === "INSUFFICIENT_RESERVE";
    });
  });

  it("rejects a simulated payment balance that cannot cover the total", () => {
    assert.throws(() => assertPurchaseAllowed({ ...base, paymentBalance: decimal("10.00") }), (error: unknown) => {
      return error instanceof AppError && error.code === "INSUFFICIENT_PAYMENT_BALANCE";
    });
  });
});

describe("idempotency", () => {
  it("replays the same purchase and rejects a different one", () => {
    const existing = { userId: "user-1", type: "PURCHASE", quantityGrams: decimal("1.500") };
    assert.equal(classifyIdempotencyReplay(existing, { userId: "user-1", quantity: decimal("1.5") }), "replay");
    assert.equal(classifyIdempotencyReplay(existing, { userId: "user-1", quantity: decimal("2") }), "conflict");
    assert.equal(classifyIdempotencyReplay(null, { userId: "user-1", quantity: decimal("1") }), "absent");
  });
});

describe("ledger", () => {
  it("accepts balanced single-sided entries and rejects a mismatch", () => {
    assert.equal(
      ledgerIsBalanced([
        { assetType: "GLDX", debitAmount: decimal("0"), creditAmount: decimal("2") },
        { assetType: "GLDX", debitAmount: decimal("2"), creditAmount: decimal("0") },
        { assetType: "USD", debitAmount: decimal("10.00"), creditAmount: decimal("0") },
        { assetType: "USD", debitAmount: decimal("0"), creditAmount: decimal("10.00") },
      ]),
      true,
    );
    assert.equal(
      ledgerIsBalanced([
        { assetType: "GLDX", debitAmount: decimal("1"), creditAmount: decimal("0") },
        { assetType: "GLDX", debitAmount: decimal("0"), creditAmount: decimal("2") },
      ]),
      false,
    );
  });
});
