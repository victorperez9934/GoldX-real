import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { reserveCoverageRatio } from "./admin.domain.js";

describe("reserve coverage", () => {
  it("divides verified grams by outstanding GLDX", () => {
    assert.equal(reserveCoverageRatio(new Prisma.Decimal("1000"), new Prisma.Decimal("10")), "100.0000");
    assert.equal(reserveCoverageRatio(new Prisma.Decimal("10"), new Prisma.Decimal("10")), "1.0000");
    assert.equal(reserveCoverageRatio(new Prisma.Decimal("1"), new Prisma.Decimal("3")), "0.3333");
  });

  it("does not invent a ratio when no GLDX is outstanding", () => {
    assert.equal(reserveCoverageRatio(new Prisma.Decimal("1000"), new Prisma.Decimal("0")), null);
  });
});
