import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AppError } from "../../common/errors/AppError.js";
import {
  assertPremiumPayment,
  assertQuotedPayment,
  nextPremiumExpiry,
  planUsd,
  usdToMinorUnits,
  type ObservedNativeTransfer,
} from "./premium.domain.js";
import { parseSpotUsd } from "./premium.rates.js";

const payer = "0x1111111111111111111111111111111111111111";
const treasury = "0x2222222222222222222222222222222222222222";

function observed(overrides: Partial<ObservedNativeTransfer> = {}): ObservedNativeTransfer {
  return {
    hash: `0x${"ab".repeat(32)}`,
    from: payer,
    to: treasury,
    valueWei: "1000000000000000",
    input: "0x",
    status: "SUCCESS",
    blockNumber: 10n,
    paidAt: new Date("2026-12-07T01:00:00.000Z"),
    ...overrides,
  };
}

describe("premium periods", () => {
  it("prices six months and a year as exact multiples of the monthly dollar amount", () => {
    assert.equal(planUsd("10.00", "MONTHLY"), "10.00");
    assert.equal(planUsd("10.00", "SIX_MONTH"), "60.00");
    assert.equal(planUsd("10.00", "YEARLY"), "120.00");
  });

  it("converts one dollar price into the minor units of each asset", () => {
    assert.equal(usdToMinorUnits("10.00", "2000", 18), "5000000000000000");
    assert.equal(usdToMinorUnits("10.00", "100", 9), "100000000");
    assert.equal(usdToMinorUnits("60.00", "50000", 8), "120000");
    assert.equal(usdToMinorUnits("10.00", "0.25", 18), "40000000000000000000");
    assert.equal(parseSpotUsd('{"data":{"amount":"1415.655","base":"ETH","currency":"USD"}}'), "1415.655");
  });

  it("extends an open period from its current end", () => {
    const now = new Date("2026-12-07T01:00:00.000Z");
    const open = nextPremiumExpiry(new Date("2027-01-07T01:00:00.000Z"), "MONTHLY", now);
    assert.equal(open.startsAt.toISOString(), "2027-01-07T01:00:00.000Z");
    assert.equal(open.expiresAt.toISOString(), "2027-02-07T01:00:00.000Z");

    const expired = nextPremiumExpiry(new Date("2026-11-07T01:00:00.000Z"), "SIX_MONTH", now);
    assert.equal(expired.startsAt.toISOString(), now.toISOString());
    assert.equal(expired.expiresAt.toISOString(), "2027-06-07T01:00:00.000Z");

    const yearEnd = nextPremiumExpiry(null, "YEARLY", new Date("2026-01-31T00:00:00.000Z"));
    assert.equal(yearEnd.expiresAt.toISOString(), "2027-01-31T00:00:00.000Z");
  });
});

describe("quoted premium payment", () => {
  it("accepts the locked amount and rejects an earlier transfer", () => {
    const quoteCreatedAt = new Date("2026-12-07T01:00:00.000Z");
    assert.doesNotThrow(() =>
      assertQuotedPayment({
        asset: "ETH",
        to: treasury,
        minorUnits: "5000000000000000",
        treasury,
        expectedMinorUnits: "5000000000000000",
        paidAt: quoteCreatedAt,
        quoteCreatedAt,
      }),
    );
    assert.throws(
      () =>
        assertQuotedPayment({
          asset: "BTC",
          to: "bc1qexample",
          minorUnits: "1",
          treasury: "bc1qother",
          expectedMinorUnits: "1",
          paidAt: quoteCreatedAt,
          quoteCreatedAt,
        }),
      (error: unknown) => error instanceof AppError && error.code === "PAYMENT_RECIPIENT",
    );
    assert.throws(
      () =>
        assertQuotedPayment({
          asset: "SOL",
          to: "So11111111111111111111111111111111111111112",
          minorUnits: "1",
          treasury: "So11111111111111111111111111111111111111112",
          expectedMinorUnits: "2",
          paidAt: quoteCreatedAt,
          quoteCreatedAt,
        }),
      (error: unknown) => error instanceof AppError && error.code === "PAYMENT_AMOUNT",
    );
    assert.throws(
      () =>
        assertQuotedPayment({
          asset: "ETH",
          to: treasury,
          minorUnits: "1",
          treasury,
          expectedMinorUnits: "1",
          paidAt: new Date("2026-12-07T00:00:00.000Z"),
          quoteCreatedAt,
        }),
      (error: unknown) => error instanceof AppError && error.code === "PAYMENT_BEFORE_QUOTE",
    );
  });
});

describe("premium payment", () => {
  it("accepts an exact native transfer from the verified wallet", () => {
    assert.doesNotThrow(() =>
      assertPremiumPayment({
        observed: observed(),
        payer,
        treasury,
        priceWei: "1000000000000000",
      }),
    );
  });

  it("waits while the transfer is unconfirmed and rejects a mismatch", () => {
    assert.throws(
      () => assertPremiumPayment({ observed: observed({ status: "PENDING", blockNumber: null }), payer, treasury, priceWei: "1000000000000000" }),
      (error: unknown) => error instanceof AppError && error.code === "PAYMENT_PENDING",
    );
    assert.throws(
      () => assertPremiumPayment({ observed: observed({ from: "0x3333333333333333333333333333333333333333" }), payer, treasury, priceWei: "1000000000000000" }),
      (error: unknown) => error instanceof AppError && error.code === "PAYMENT_PAYER",
    );
    assert.throws(
      () => assertPremiumPayment({ observed: observed({ valueWei: "1" }), payer, treasury, priceWei: "1000000000000000" }),
      (error: unknown) => error instanceof AppError && error.code === "PAYMENT_AMOUNT",
    );
    assert.throws(
      () => assertPremiumPayment({ observed: observed({ input: "0xa9059cbb" }), payer, treasury, priceWei: "1000000000000000" }),
      (error: unknown) => error instanceof AppError && error.code === "PAYMENT_NOT_NATIVE",
    );
  });
});
