import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { availableGold } from "../gold/gold.domain.js";
import { assertCanRedeem } from "./redemption.domain.js";
import { assertPasswordAcceptable } from "../auth/passwordPolicy.js";

const decimal = (value: string) => new Prisma.Decimal(value);

describe("redemption availability", () => {
  it("subtracts locked grams from the spendable balance", () => {
    assert.equal(availableGold(decimal("10"), decimal("4")).toFixed(18), decimal("6").toFixed(18));
  });

  it("rejects a redemption larger than unlocked GLDX", () => {
    assert.doesNotThrow(() => assertCanRedeem(decimal("10"), decimal("4"), decimal("6")));
    assert.throws(() => assertCanRedeem(decimal("10"), decimal("4"), decimal("6.000000000000000001")), (error: unknown) => {
      return error instanceof AppError && error.code === "INSUFFICIENT_GOLD";
    });
  });
});

describe("password policy", () => {
  it("requires a letter, a number, and 8 to 72 characters", () => {
    assert.doesNotThrow(() => assertPasswordAcceptable("GoldX-dev-1"));
    assert.throws(() => assertPasswordAcceptable("short1"), (error: unknown) => error instanceof AppError);
    assert.throws(() => assertPasswordAcceptable("longpassword"), (error: unknown) => error instanceof AppError);
  });
});
