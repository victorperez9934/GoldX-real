import type { Prisma, UserRole, UserStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";

export const publicUserSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export const authUserSelect = {
  ...publicUserSelect,
  passwordHash: true,
} satisfies Prisma.UserSelect;

export const userRepository = {
  findPublicById(id: string, db: Db = prisma) {
    return db.user.findUnique({ where: { id }, select: publicUserSelect });
  },

  findForLogin(email: string) {
    return prisma.user.findUnique({ where: { email }, select: authUserSelect });
  },

  updateProfile(id: string, data: { firstName?: string; lastName?: string }) {
    return prisma.user.update({ where: { id }, data, select: publicUserSelect });
  },

  list(limit: number, offset: number) {
    return prisma.$transaction([
      prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        select: publicUserSelect,
      }),
      prisma.user.count(),
    ]);
  },

  countByRole(role: UserRole) {
    return prisma.user.count({ where: { role } });
  },

  countByStatus(status: UserStatus) {
    return prisma.user.count({ where: { status } });
  },
};
