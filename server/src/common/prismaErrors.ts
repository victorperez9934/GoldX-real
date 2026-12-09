import { Prisma } from "@prisma/client";
import { AppError } from "../common/errors/AppError.js";

export function rethrowAsAppError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(" ") : String(error.meta?.target ?? "");

    if (target.includes("email")) {
      throw new AppError(409, "EMAIL_IN_USE", "An account with this email already exists");
    }

    if (target.includes("vault")) {
      throw new AppError(409, "VAULT_REFERENCE_IN_USE", "This vault reference already exists");
    }

    if (target.includes("network") && target.includes("address")) {
      throw new AppError(409, "CHAIN_ADDRESS_IN_USE", "This address is already associated with another account");
    }

    throw new AppError(409, "CONFLICT", "This record already exists");
  }

  throw error;
}

export function isUniqueConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
