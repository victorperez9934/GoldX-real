import { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { AppError } from "../common/errors/AppError.js";

function isSerializationConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

export async function runInTransaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const attempts = 3;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (isSerializationConflict(error) && attempt < attempts) {
        continue;
      }
      throw error;
    }
  }

  throw new AppError(503, "CONCURRENCY_CONFLICT", "The operation could not be completed. Try again.");
}
