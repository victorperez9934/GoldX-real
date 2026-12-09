import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";
import { publicUserSelect } from "./user.repository.js";

export const auditRepository = {
  create(
    data: {
      actorId: string;
      action: string;
      entityType: string;
      entityId: string;
      previousValues?: Prisma.InputJsonValue;
      newValues?: Prisma.InputJsonValue;
      ipAddress?: string | null;
    },
    db: Db = prisma,
  ) {
    return db.auditLog.create({ data });
  },

  list(limit: number, offset: number) {
    return prisma.$transaction([
      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        include: { actor: { select: publicUserSelect } },
      }),
      prisma.auditLog.count(),
    ]);
  },
};

export const notificationRepository = {
  create(
    data: { userId: string; type: "KYC_UPDATE" | "TRANSACTION_UPDATE" | "REDEMPTION_UPDATE" | "SYSTEM"; title: string; body: string },
    db: Db,
  ) {
    return db.notification.create({ data });
  },
};
