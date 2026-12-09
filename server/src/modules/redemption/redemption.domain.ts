import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { availableGold, MAX_QUANTITY_GRAMS } from "../gold/gold.domain.js";

export const SIMULATED_REDEMPTION_DISCLAIMER =
  "Simulated operational workflow. No physical gold has been delivered.";

export const LOCKED_REDEMPTION_STATUSES = ["REQUESTED", "APPROVED"] as const;

export function assertCanRedeem(balance: Prisma.Decimal, locked: Prisma.Decimal, quantity: Prisma.Decimal) {
  if (quantity.lte(0) || quantity.gt(MAX_QUANTITY_GRAMS)) {
    throw new AppError(400, "INVALID_QUANTITY", "Quantity must be greater than 0 and at most 10000 grams");
  }

  const available = availableGold(balance, locked);

  if (available.lt(quantity)) {
    throw new AppError(409, "INSUFFICIENT_GOLD", "Available GLDX balance cannot cover this redemption");
  }
}
