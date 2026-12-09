import { randomBytes } from "node:crypto";
import type { ChainNetwork } from "@prisma/client";
import { CHAIN_DISABLED_MESSAGE } from "../../config/blockchain.js";
import { env } from "../../config/env.js";
import { AppError } from "../../common/errors/AppError.js";
import { grams, zero } from "../../common/money.js";
import { rethrowAsAppError } from "../../common/prismaErrors.js";
import { runInTransaction } from "../../lib/unitOfWork.js";
import { auditRepository } from "../../repositories/audit.repository.js";
import { chainRepository } from "../../repositories/chain.repository.js";
import { walletRepository } from "../../repositories/wallet.repository.js";
import { ISSUANCE_WALLET_ADDRESS } from "../gold/gold.domain.js";
import {
  assertAssociationChange,
  assertChallengeUsable,
  assertWalletLinkAllowed,
  buildWalletLinkMessage,
  chainIdForNetwork,
  normalizeEvmAddress,
  reconcileSupply,
  WALLET_LINK_TTL_MS,
  type LinkNetwork,
} from "./blockchain.domain.js";
import { disabledChainGateway } from "./chain-gateway.js";
import { recoverSigner } from "./wallet-signature.js";

const balanceDisclaimer =
  "On-chain balance is not observed. The gram balance in My Wallet is an internal ledger balance, not an ERC-20 balance.";

function presentAccount(account: {
  id: string;
  network: ChainNetwork;
  address: string;
  status: "UNVERIFIED" | "VERIFIED" | "REVOKED";
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
} | null) {
  return {
    account: account
      ? {
          id: account.id,
          network: account.network,
          address: account.address,
          status: account.status,
          verifiedAt: account.verifiedAt?.toISOString() ?? null,
          createdAt: account.createdAt.toISOString(),
          updatedAt: account.updatedAt.toISOString(),
        }
      : null,
    onChainBalanceGrams: null,
    onChainBalanceStatus: "NOT_OBSERVED" as const,
    disclaimer: balanceDisclaimer,
  };
}

export const blockchainService = {
  status() {
    return disabledChainGateway.describe();
  },

  async account(userId: string, network: ChainNetwork) {
    const record = await chainRepository.findAccount(userId, network);
    return presentAccount(record);
  },

  async createLinkChallenge(userId: string, network: LinkNetwork, rawAddress: string) {
    const address = normalizeEvmAddress(rawAddress);
    const existing = await chainRepository.findAccount(userId, network);
    assertWalletLinkAllowed(existing, address);
    const taken = await chainRepository.findByAddress(network, address);

    if (taken && taken.userId !== userId) {
      throw new AppError(409, "CHAIN_ADDRESS_IN_USE", "This address is already associated with another account");
    }

    const nonce = randomBytes(16).toString("hex");
    const expiresAt = new Date(Date.now() + WALLET_LINK_TTL_MS);
    const message = buildWalletLinkMessage({
      domain: new URL(env.CLIENT_ORIGIN).host,
      userId,
      network,
      address,
      nonce,
      expiresAt: expiresAt.toISOString(),
    });

    const challenge = await runInTransaction(async (tx) => {
      await chainRepository.retireOpenChallenges(userId, network, tx);
      return chainRepository.createChallenge({ userId, network, address, nonce, message, expiresAt }, tx);
    });

    return {
      challengeId: challenge.id,
      message,
      expiresAt: expiresAt.toISOString(),
      chainId: chainIdForNetwork(network),
      network,
      address,
    };
  },

  async verifyLink(userId: string, challengeId: string, signature: string, ipAddress: string | null) {
    try {
      const saved = await runInTransaction(async (tx) => {
        const challenge = await chainRepository.findChallenge(challengeId, tx);

        if (!challenge || challenge.userId !== userId) {
          throw new AppError(404, "CHALLENGE_NOT_FOUND", "Wallet link request not found");
        }

        assertChallengeUsable({ expiresAt: challenge.expiresAt, usedAt: challenge.usedAt, now: new Date() });
        const signer = recoverSigner(challenge.message, signature);

        if (signer !== challenge.address) {
          throw new AppError(400, "SIGNATURE_MISMATCH", "The wallet that signed is not the address in this link request");
        }

        const existing = await chainRepository.findAccount(userId, challenge.network, tx);
        assertWalletLinkAllowed(existing, challenge.address);
        const taken = await chainRepository.findByAddress(challenge.network, challenge.address, tx);

        if (taken && taken.userId !== userId) {
          throw new AppError(409, "CHAIN_ADDRESS_IN_USE", "This address is already associated with another account");
        }

        const consumed = await chainRepository.markChallengeUsed(challenge.id, tx);

        if (consumed.count !== 1) {
          throw new AppError(409, "CHALLENGE_USED", "This wallet link was already used");
        }

        const verifiedAt = new Date();
        const account = await chainRepository.saveVerifiedAccount(userId, challenge.network, challenge.address, verifiedAt, tx);
        await auditRepository.create(
          {
            actorId: userId,
            action: "CHAIN_WALLET_CONNECT",
            entityType: "ChainAccount",
            entityId: account.id,
            previousValues: existing ? { address: existing.address, status: existing.status } : undefined,
            newValues: { network: challenge.network, address: challenge.address, status: "VERIFIED" },
            ipAddress,
          },
          tx,
        );
        return account;
      });

      return presentAccount(saved);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      rethrowAsAppError(error);
    }
  },

  async disconnect(userId: string, network: ChainNetwork, ipAddress: string | null) {
    const existing = await chainRepository.findAccount(userId, network);

    if (!existing || existing.status === "REVOKED") {
      throw new AppError(404, "CHAIN_ACCOUNT_NOT_FOUND", "No linked wallet was found for this network");
    }

    const revokedAccount = await runInTransaction(async (tx) => {
      const revoked = await chainRepository.revokeAccount(existing.id, tx);

      if (revoked.count !== 1) {
        throw new AppError(404, "CHAIN_ACCOUNT_NOT_FOUND", "No linked wallet was found for this network");
      }

      await auditRepository.create(
        {
          actorId: userId,
          action: "CHAIN_WALLET_DISCONNECT",
          entityType: "ChainAccount",
          entityId: existing.id,
          previousValues: { address: existing.address, status: existing.status },
          newValues: { network, address: existing.address, status: "REVOKED" },
          ipAddress,
        },
        tx,
      );

      return tx.chainAccount.findUnique({ where: { id: existing.id } });
    });

    return presentAccount(revokedAccount);
  },

  async associate(userId: string, network: ChainNetwork, rawAddress: string, ipAddress: string | null) {
    const address = normalizeEvmAddress(rawAddress);

    try {
      const saved = await runInTransaction(async (tx) => {
        const taken = await chainRepository.findByAddress(network, address, tx);

        if (taken && taken.userId !== userId) {
          throw new AppError(409, "CHAIN_ADDRESS_IN_USE", "This address is already associated with another account");
        }

        const existing = await chainRepository.findAccount(userId, network, tx);
        assertAssociationChange(existing?.status ?? null);

        const savedAccount = existing
          ? await chainRepository.replaceAddress(existing.id, address, tx)
          : await chainRepository.createAccount({ userId, network, address }, tx);

        await auditRepository.create(
          {
            actorId: userId,
            action: "CHAIN_ACCOUNT_ASSOCIATE",
            entityType: "ChainAccount",
            entityId: savedAccount.id,
            previousValues: existing ? { address: existing.address, status: existing.status } : undefined,
            newValues: { network, address, status: "UNVERIFIED" },
            ipAddress,
          },
          tx,
        );

        return savedAccount;
      });

      return presentAccount(saved);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      rethrowAsAppError(error);
    }
  },

  async operations(userId: string, limit: number, offset: number) {
    const [records, total] = await chainRepository.listOperations(userId, limit, offset);

    return {
      total,
      limit,
      offset,
      operations: records.map((record) => ({
        id: record.id,
        network: record.network,
        kind: record.kind,
        status: record.status,
        quantityGrams: grams(record.quantityGrams),
        txHash: record.txHash,
        blockNumber: record.blockNumber?.toString() ?? null,
        createdAt: record.createdAt.toISOString(),
      })),
      disclaimer: CHAIN_DISABLED_MESSAGE,
    };
  },

  async reconciliation() {
    const connection = disabledChainGateway.describe();
    const [ledger, onChainSupply] = await Promise.all([
      walletRepository.sumCustomerBalances(ISSUANCE_WALLET_ADDRESS),
      disabledChainGateway.readSupply(),
    ]);
    const compared = reconcileSupply(ledger._sum.goldBalance ?? zero(), onChainSupply);

    return {
      ...connection,
      ledgerOutstandingGrams: grams(compared.ledgerOutstandingGrams),
      onChainSupplyGrams: null,
      onChainSupplyStatus: compared.status,
      differenceGrams: compared.differenceGrams === null ? null : grams(compared.differenceGrams),
      disclaimer:
        "Ledger outstanding is the internal customer GLDX total. On-chain supply is not read from a contract. A missing chain figure is not a match.",
    };
  },
};
