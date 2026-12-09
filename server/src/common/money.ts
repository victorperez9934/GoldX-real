import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";

export type Db = Prisma.TransactionClient | PrismaClient;

export function decimal(value: string | Prisma.Decimal): Prisma.Decimal {
  return value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
}

export function zero(): Prisma.Decimal {
  return new Prisma.Decimal(0);
}

export function createReference(prefix: string): string {
  return `${prefix}-${randomBytes(6).toString("hex").toUpperCase()}`;
}

export function grams(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(18, Prisma.Decimal.ROUND_HALF_UP).toFixed(18);
}

export function money(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

export function unitPrice(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(8, Prisma.Decimal.ROUND_HALF_UP).toFixed(8);
}
