import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../common/errors/AppError.js";
import { sessionRepository } from "../repositories/session.repository.js";
import type { AuthContext } from "../types/express.js";
import { verifyAccessToken } from "../lib/token.js";

export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  return req.auth;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.get("authorization");

    if (!header?.startsWith("Bearer ")) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
    }

    const payload = verifyAccessToken(header.slice("Bearer ".length).trim());
    const session = await sessionRepository.findByJti(payload.jti);

    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
    }

    if (session.user.status !== "ACTIVE" || session.user.id !== payload.sub) {
      throw new AppError(403, "ACCOUNT_INACTIVE", "This account cannot access GoldX");
    }

    req.auth = {
      id: session.user.id,
      email: session.user.email,
      role: session.user.role,
      jti: payload.jti,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRoles(...roles: AuthContext["role"][]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = getAuth(req);

    if (!roles.includes(auth.role)) {
      next(new AppError(403, "FORBIDDEN", "You do not have access to this resource"));
      return;
    }

    next();
  };
}

export function requireCustomer(req: Request, _res: Response, next: NextFunction) {
  const auth = getAuth(req);

  if (auth.role !== "CUSTOMER") {
    next(new AppError(403, "FORBIDDEN", "This action is available to customer accounts"));
    return;
  }

  next();
}

export const idempotencyKeySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9:_-]{8,128}$/);

export function requireIdempotencyKey(req: Request, _res: Response, next: NextFunction) {
  const parsed = idempotencyKeySchema.safeParse(req.get("Idempotency-Key"));

  if (!parsed.success) {
    next(
      new AppError(
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Send an Idempotency-Key header of 8 to 128 letters, numbers, colons, underscores, or hyphens",
      ),
    );
    return;
  }

  req.idempotencyKey = parsed.data;
  next();
}
