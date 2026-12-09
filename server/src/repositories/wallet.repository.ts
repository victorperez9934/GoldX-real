import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";

export const walletRepository = {
  findByUserId(userId: string, db: Db = prisma) {
    return db.wallet.findUnique({ where: { userId } });
  },

  findByAddress(address: string, db: Db = prisma) {
    return db.wallet.findUnique({ where: { address } });
  },

  create(
    data: {
      userId: string;
      address: string;
      goldBalance: Prisma.Decimal;
      paymentBalance: Prisma.Decimal;
      currency: string;
    },
    db: Db,
  ) {
    return db.wallet.create({ data });
  },

  lock(id: string, db: Db) {
    return db.$queryRaw`SELECT id FROM wallets WHERE id = ${id} FOR UPDATE`;
  },

  sumCustomerBalances(issuanceAddress: string) {
    return prisma.wallet.aggregate({
      where: { address: { not: issuanceAddress } },
      _sum: { goldBalance: true, paymentBalance: true },
    });
  },
};
