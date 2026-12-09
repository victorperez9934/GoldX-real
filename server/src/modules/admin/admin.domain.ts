import { Prisma } from "@prisma/client";

export function reserveCoverageRatio(verifiedGrams: Prisma.Decimal, outstandingGrams: Prisma.Decimal): string | null {
  if (outstandingGrams.lte(0)) {
    return null;
  }

  return verifiedGrams.div(outstandingGrams).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toFixed(4);
}
