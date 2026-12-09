import type { ChainNetwork, PremiumAsset, PremiumPlan, PremiumQuote } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { runInTransaction } from "../../lib/unitOfWork.js";
import { AppError } from "../../common/errors/AppError.js";
import { isUniqueConflict } from "../../common/prismaErrors.js";
import { auditRepository } from "../../repositories/audit.repository.js";
import {
  assertPremiumPayment,
  assertQuotedPayment,
  canonicalPaymentId,
  formatMinorUnits,
  nextPremiumExpiry,
  PREMIUM_ASSET_INFO,
  premiumCatalog,
  premiumPaymentsOpen,
  QUOTE_TTL_MS,
  usdToMinorUnits,
} from "./premium.domain.js";
import { readBitcoinTransfer } from "./premium.bitcoin.js";
import { readAssetRates } from "./premium.rates.js";
import { readNativeTransfer } from "./premium.rpc.js";
import { readSolanaTransfer } from "./premium.solana.js";

const evmNetwork: Partial<Record<PremiumAsset, ChainNetwork>> = {
  ETH: "ETHEREUM",
  POL: "POLYGON",
};

function isOpen(expiresAt: Date, now = new Date()) {
  return expiresAt.getTime() > now.getTime();
}

function presentAccess(row: {
  asset: PremiumAsset;
  network: ChainNetwork | null;
  plan: PremiumPlan;
  payer: string;
  treasury: string;
  usdAmount: { toFixed(digits: number): string };
  minorUnits: string;
  txHash: string;
  blockNumber: bigint;
  paidAt: Date;
  expiresAt: Date;
}) {
  return {
    asset: row.asset,
    symbol: PREMIUM_ASSET_INFO[row.asset].symbol,
    network: row.network,
    plan: row.plan,
    payer: row.payer,
    treasury: row.treasury,
    usdAmount: row.usdAmount.toFixed(2),
    minorUnits: row.minorUnits,
    displayAmount: formatMinorUnits(row.minorUnits, PREMIUM_ASSET_INFO[row.asset].decimals),
    txHash: row.txHash,
    blockNumber: row.blockNumber.toString(),
    paidAt: row.paidAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

function presentQuote(quote: PremiumQuote) {
  const info = PREMIUM_ASSET_INFO[quote.asset];

  return {
    quoteId: quote.id,
    plan: quote.plan,
    asset: quote.asset,
    symbol: info.symbol,
    chainId: info.chainId,
    usdAmount: quote.usdAmount.toFixed(2),
    minorUnits: quote.minorUnits,
    displayAmount: formatMinorUnits(quote.minorUnits, info.decimals),
    rateUsd: quote.rateUsd,
    treasury: premiumCatalog().assets.find((asset) => asset.asset === quote.asset)?.treasury ?? null,
    expiresAt: quote.expiresAt.toISOString(),
  };
}

async function currentAccess(userId: string) {
  const access = await prisma.premiumAccess.findUnique({ where: { userId } });
  return { active: access !== null && isOpen(access.expiresAt), payment: access ? presentAccess(access) : null };
}

export const premiumAccessService = {
  async hasAccess(userId: string) {
    const row = await prisma.premiumAccess.findUnique({ where: { userId }, select: { expiresAt: true } });
    return row !== null && isOpen(row.expiresAt);
  },

  async status(userId: string) {
    const catalog = premiumCatalog();
    const rates = await readAssetRates();
    const access = await currentAccess(userId);

    return {
      active: access.active,
      paymentsOpen: premiumPaymentsOpen(),
      plans: catalog.plans,
      assets: catalog.assets.map((asset) => {
        const rate = rates[asset.asset] ?? null;
        const amounts = catalog.plans.map((plan) => {
          if (!rate) {
            return null;
          }

          try {
            const minorUnits = usdToMinorUnits(plan.usdAmount, rate, asset.decimals);
            return {
              plan: plan.plan,
              minorUnits,
              displayAmount: formatMinorUnits(minorUnits, asset.decimals),
              rateUsd: rate,
            };
          } catch {
            return null;
          }
        });

        return {
          asset: asset.asset,
          symbol: asset.symbol,
          name: asset.name,
          network: asset.network,
          networkName: asset.networkName,
          chainId: asset.chainId,
          treasury: asset.treasury,
          payable: asset.treasury !== null && amounts.every((amount) => amount !== null),
          amounts: amounts.filter((amount) => amount !== null),
        };
      }),
      payment: access.payment,
    };
  },

  async createQuote(userId: string, plan: PremiumPlan, asset: PremiumAsset) {
    const catalog = premiumCatalog();
    const selected = catalog.assets.find((item) => item.asset === asset);
    const usdAmount = catalog.plans.find((item) => item.plan === plan)?.usdAmount;

    if (!selected?.treasury || !usdAmount) {
      throw new AppError(503, "PREMIUM_UNAVAILABLE", "This asset is not accepting premium payments yet.");
    }

    const rates = await readAssetRates();
    const rate = rates[asset];

    if (!rate) {
      throw new AppError(503, "PRICE_UNAVAILABLE", "The dollar price for this asset could not be loaded.");
    }

    const quote = await prisma.premiumQuote.create({
      data: {
        userId,
        plan,
        asset,
        usdAmount,
        minorUnits: usdToMinorUnits(usdAmount, rate, selected.decimals),
        rateUsd: rate,
        expiresAt: new Date(Date.now() + QUOTE_TTL_MS),
      },
    });

    return presentQuote(quote);
  },

  async confirm(userId: string, quoteId: string, txHash: string, ipAddress: string | null) {
    const quote = await prisma.premiumQuote.findFirst({ where: { id: quoteId, userId } });

    if (!quote) {
      throw new AppError(404, "QUOTE_NOT_FOUND", "Create a premium quote before paying.");
    }

    const paymentId = canonicalPaymentId(quote.asset, txHash);
    const existingPayment = await prisma.premiumPayment.findUnique({ where: { txHash: paymentId } });

    if (existingPayment) {
      if (existingPayment.userId !== userId) {
        throw new AppError(409, "PAYMENT_USED", "This transfer was already used for premium access.");
      }

      return currentAccess(userId);
    }

    if (quote.usedAt || quote.expiresAt.getTime() <= Date.now()) {
      throw new AppError(409, quote.usedAt ? "QUOTE_USED" : "QUOTE_EXPIRED", quote.usedAt ? "This quote was already used." : "This quote expired. Choose the plan again.");
    }

    const catalog = premiumCatalog();
    const selected = catalog.assets.find((item) => item.asset === quote.asset);

    if (!selected?.treasury) {
      throw new AppError(503, "PREMIUM_UNAVAILABLE", "This asset is not accepting premium payments yet.");
    }

    const treasury = selected.treasury;
    const observed = await observePayment(quote.asset, paymentId, treasury);

    if (observed.status === "PENDING") {
      throw new AppError(409, "PAYMENT_PENDING", "The transfer is not confirmed yet.");
    }

    if (observed.status !== "SUCCESS" || observed.blockNumber === null) {
      throw new AppError(400, "PAYMENT_FAILED", "The transfer did not succeed.");
    }

    if (quote.asset === "ETH" || quote.asset === "POL") {
      assertPremiumPayment({
        observed: {
          hash: paymentId,
          from: observed.from,
          to: observed.to,
          valueWei: observed.minorUnits,
          input: observed.input,
          status: observed.status,
          blockNumber: observed.blockNumber,
          paidAt: observed.paidAt,
        },
        payer: await verifiedPayer(userId, observed.from),
        treasury,
        priceWei: quote.minorUnits,
      });
    }

    assertQuotedPayment({
      asset: quote.asset,
      to: observed.to,
      minorUnits: observed.minorUnits,
      treasury,
      expectedMinorUnits: quote.minorUnits,
      paidAt: observed.paidAt,
      quoteCreatedAt: quote.createdAt,
    });

    try {
      const saved = await runInTransaction(async (db) => {
        const marked = await db.premiumQuote.updateMany({
          where: { id: quote.id, usedAt: null },
          data: { usedAt: new Date() },
        });

        if (marked.count !== 1) {
          throw new AppError(409, "QUOTE_USED", "This quote was already used.");
        }

        const now = new Date();
        const current = await db.premiumAccess.findUnique({ where: { userId } });
        const period = nextPremiumExpiry(current?.expiresAt ?? null, quote.plan, now);
        const fields = {
          asset: quote.asset,
          network: evmNetwork[quote.asset] ?? null,
          plan: quote.plan,
          payer: quote.asset === "ETH" || quote.asset === "POL" ? observed.from.toLowerCase() : observed.from,
          treasury,
          usdAmount: quote.usdAmount,
          minorUnits: quote.minorUnits,
          txHash: paymentId,
          blockNumber: observed.blockNumber!,
          paidAt: now,
          expiresAt: period.expiresAt,
        };
        const access = current
          ? await db.premiumAccess.update({ where: { userId }, data: fields })
          : await db.premiumAccess.create({ data: { userId, ...fields } });

        await db.premiumPayment.create({
          data: {
            userId,
            asset: quote.asset,
            network: fields.network,
            plan: quote.plan,
            payer: fields.payer,
            treasury: fields.treasury!,
            usdAmount: quote.usdAmount,
            minorUnits: quote.minorUnits,
            txHash: paymentId,
            blockNumber: fields.blockNumber,
            startsAt: period.startsAt,
            expiresAt: period.expiresAt,
            paidAt: now,
          },
        });

        await auditRepository.create(
          {
            actorId: userId,
            action: "PREMIUM_PAYMENT",
            entityType: "PremiumAccess",
            entityId: access.id,
            newValues: {
              asset: quote.asset,
              plan: quote.plan,
              txHash: paymentId,
              usdAmount: quote.usdAmount.toFixed(2),
              minorUnits: quote.minorUnits,
              expiresAt: period.expiresAt.toISOString(),
            },
            ipAddress,
          },
          db,
        );

        return access;
      });

      return { active: true, payment: presentAccess(saved) };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      if (!isUniqueConflict(error)) {
        throw error;
      }

      const replayed = await prisma.premiumPayment.findUnique({ where: { txHash: paymentId } });

      if (replayed?.userId === userId) {
        return currentAccess(userId);
      }

      throw new AppError(409, "PAYMENT_USED", "This transfer was already used for premium access.");
    }
  },
};

async function verifiedPayer(userId: string, from: string) {
  const accounts = await prisma.chainAccount.findMany({
    where: { userId, status: "VERIFIED" },
    select: { address: true },
  });
  const match = accounts.find((account) => account.address.toLowerCase() === from.toLowerCase());

  if (!match) {
    throw new AppError(409, "WALLET_REQUIRED", "Verify the paying wallet before paying the premium in ETH or POL.");
  }

  return match.address;
}

async function observePayment(asset: PremiumAsset, paymentId: string, treasury: string) {
  if (asset === "SOL") {
    const payment = await readSolanaTransfer(paymentId, treasury);
    return { ...payment, input: "0x" };
  }

  if (asset === "BTC") {
    const payment = await readBitcoinTransfer(paymentId, treasury);
    return { ...payment, input: "0x" };
  }

  const payment = await readNativeTransfer(asset === "POL" ? "POLYGON" : "ETHEREUM", paymentId);
  return {
    status: payment.status,
    from: payment.from,
    to: payment.to,
    minorUnits: payment.valueWei,
    input: payment.input,
    blockNumber: payment.blockNumber,
    paidAt: payment.paidAt,
  };
}
