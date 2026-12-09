import { randomUUID } from "node:crypto";
import type { UserRole } from "@prisma/client";
import jwt from "jsonwebtoken";
import { AppError } from "../common/errors/AppError.js";
import { env } from "../config/env.js";

const roles: readonly UserRole[] = ["CUSTOMER", "ADMIN", "OPERATOR"];

export type AccessTokenPayload = {
  sub: string;
  email: string;
  role: UserRole;
  jti: string;
};

export type IssuedAccessToken = {
  token: string;
  jti: string;
  expiresAt: Date;
};

function isRole(value: unknown): value is UserRole {
  return typeof value === "string" && roles.includes(value as UserRole);
}

export function signAccessToken(user: { id: string; email: string; role: UserRole }): IssuedAccessToken {
  const jti = randomUUID();
  const token = jwt.sign({ sub: user.id, email: user.email, role: user.role }, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
    jwtid: jti,
  });
  const decoded = jwt.decode(token);

  if (typeof decoded !== "object" || decoded === null || typeof decoded.exp !== "number") {
    throw new AppError(500, "TOKEN_ERROR", "Could not issue an access token");
  }

  return {
    token,
    jti,
    expiresAt: new Date(decoded.exp * 1000),
  };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  let decoded: jwt.JwtPayload | string;

  try {
    decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  if (typeof decoded !== "object" || decoded === null || typeof decoded.sub !== "string") {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  if (typeof decoded.email !== "string" || typeof decoded.jti !== "string" || !isRole(decoded.role)) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  return {
    sub: decoded.sub,
    email: decoded.email,
    role: decoded.role,
    jti: decoded.jti,
  };
}
