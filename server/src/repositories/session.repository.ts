import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";
import { publicUserSelect } from "./user.repository.js";

export const sessionRepository = {
  create(data: { userId: string; jti: string; expiresAt: Date }, db: Db = prisma) {
    return db.authSession.create({ data });
  },

  findByJti(jti: string) {
    return prisma.authSession.findUnique({
      where: { jti },
      include: { user: { select: publicUserSelect } },
    });
  },

  revoke(jti: string) {
    return prisma.authSession.updateMany({
      where: { jti, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },
};
