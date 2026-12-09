import type { ChainNetwork } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { Db } from "../common/money.js";

export const chainRepository = {
  async findAccount(userId: string, network: ChainNetwork, db: Db = prisma) {
    const verified = await db.chainAccount.findFirst({
      where: { userId, network, status: "VERIFIED" },
      orderBy: { updatedAt: "desc" },
    });

    if (verified) {
      return verified;
    }

    return (
      (await db.chainAccount.findFirst({
        where: { userId, network, status: { not: "REVOKED" } },
        orderBy: { updatedAt: "desc" },
      })) ??
      db.chainAccount.findFirst({
        where: { userId, network },
        orderBy: { updatedAt: "desc" },
      })
    );
  },

  findByAddress(network: ChainNetwork, address: string, db: Db = prisma) {
    return db.chainAccount.findUnique({ where: { network_address: { network, address } } });
  },

  createAccount(
    data: { userId: string; network: ChainNetwork; address: string },
    db: Db,
  ) {
    return db.chainAccount.create({ data: { ...data, status: "UNVERIFIED" } });
  },

  replaceAddress(id: string, address: string, db: Db) {
    return db.chainAccount.update({
      where: { id },
      data: { address, status: "UNVERIFIED", verifiedAt: null },
    });
  },

  retireOpenChallenges(userId: string, network: ChainNetwork, db: Db) {
    return db.chainLinkNonce.updateMany({
      where: { userId, network, usedAt: null },
      data: { usedAt: new Date() },
    });
  },

  createChallenge(
    data: {
      userId: string;
      network: ChainNetwork;
      address: string;
      nonce: string;
      message: string;
      expiresAt: Date;
    },
    db: Db,
  ) {
    return db.chainLinkNonce.create({ data });
  },

  findChallenge(id: string, db: Db = prisma) {
    return db.chainLinkNonce.findUnique({ where: { id } });
  },

  markChallengeUsed(id: string, db: Db) {
    return db.chainLinkNonce.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: new Date() },
    });
  },

  async saveVerifiedAccount(userId: string, network: ChainNetwork, address: string, verifiedAt: Date, db: Db) {
    const existing = await db.chainAccount.findUnique({ where: { network_address: { network, address } } });

    if (existing) {
      return db.chainAccount.update({
        where: { id: existing.id },
        data: { status: "VERIFIED", verifiedAt },
      });
    }

    return db.chainAccount.create({
      data: { userId, network, address, status: "VERIFIED", verifiedAt },
    });
  },

  revokeAccount(id: string, db: Db) {
    return db.chainAccount.updateMany({
      where: { id, status: { not: "REVOKED" } },
      data: { status: "REVOKED", verifiedAt: null },
    });
  },

  listOperations(userId: string, limit: number, offset: number) {
    return prisma.$transaction([
      prisma.chainOperation.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
      }),
      prisma.chainOperation.count({ where: { userId } }),
    ]);
  },
};
