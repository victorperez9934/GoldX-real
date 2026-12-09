import type { UserRole } from "@prisma/client";

export type AuthContext = {
  id: string;
  email: string;
  role: UserRole;
  jti: string;
};

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      idempotencyKey?: string;
    }
  }
}

export {};
