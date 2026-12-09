import { Prisma } from "@prisma/client";
import { asyncHandler } from "../../common/asyncHandler.js";
import { money, unitPrice } from "../../common/money.js";
import { presentQuote, presentWallet } from "../../common/present.js";
import { getAuth, requireIdempotencyKey } from "../../middleware/authenticate.js";
import { presentTransaction } from "../transactions/transaction.service.js";
import { goldService } from "./gold.service.js";
import { quotePremium } from "./gold.domain.js";
import { readOnlineGoldPrice } from "./online-price.js";
import { redemptionService } from "../redemption/redemption.service.js";

export { requireIdempotencyKey };

export const getPrice = asyncHandler(async (_req, res) => {
  const quote = await goldService.currentPrice();
  res.json(presentQuote(quote));
});

export const getOnlinePrice = asyncHandler(async (_req, res) => {
  const quote = await readOnlineGoldPrice();
  res.json(presentQuote(quote));
});

export const getPremium = asyncHandler(async (_req, res) => {
  const [spot, offer] = await Promise.all([readOnlineGoldPrice(), goldService.currentPrice()]);
  const premium = quotePremium(spot.pricePerTroyOunce, offer.pricePerTroyOunce);
  const label =
    premium.direction === "PREMIUM"
      ? "The ledger quote is above the online spot. Purchases use the ledger quote. The purchase fee is separate."
      : premium.direction === "DISCOUNT"
        ? "The ledger quote is below the online spot, so this figure is a discount to spot. Purchases use the ledger quote."
        : "The ledger quote matches the online spot. Purchases use the ledger quote.";

  res.json({
    spotPerTroyOunce: unitPrice(premium.spotPerTroyOunce),
    spotPerGram: unitPrice(premium.spotPerGram),
    offerPerTroyOunce: unitPrice(premium.offerPerTroyOunce),
    offerPerGram: unitPrice(premium.offerPerGram),
    premiumPerTroyOunce: unitPrice(premium.premiumPerTroyOunce),
    premiumPerGram: unitPrice(premium.premiumPerGram),
    premiumPercent: premium.premiumPercent.toFixed(2),
    direction: premium.direction,
    currency: "USD",
    spotQuotedAt: spot.quotedAt.toISOString(),
    offerSource: offer.source,
    label,
  });
});

export const getPriceHistory = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { limit: number };
  const history = await goldService.priceHistory(query.limit);
  res.json({ prices: history.map(presentQuote) });
});

export const calculatePurchase = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { quantityGrams: string };
  const result = await goldService.calculate(new Prisma.Decimal(query.quantityGrams));
  res.json({
    quantityGrams: query.quantityGrams,
    ...presentQuote(result.quote),
    amount: money(result.priced.amount),
    fee: money(result.priced.fee),
    total: money(result.priced.total),
  });
});

export const purchaseGold = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const result = await goldService.purchase({
    userId: auth.id,
    role: auth.role,
    quantity: new Prisma.Decimal(req.body.quantityGrams),
    idempotencyKey: req.idempotencyKey ?? "",
  });

  res.status(result.replayed ? 200 : 201).json({
    replayed: result.replayed,
    disclaimer: result.disclaimer,
    quote: presentQuote(result.quote),
    pricing: {
      amount: money(result.priced.amount),
      fee: money(result.priced.fee),
      total: money(result.priced.total),
      currency: result.quote.currency,
    },
    transaction: presentTransaction(result.transaction),
    wallet: presentWallet(result.wallet, result.locked),
  });
});

export const redeemGold = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const redemption = await redemptionService.submit({
    userId: auth.id,
    quantity: new Prisma.Decimal(req.body.quantityGrams),
    redemptionMethod: req.body.redemptionMethod,
  });
  res.status(201).json({ redemption });
});

export const listMyRedemptions = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { limit: number; offset: number };
  const result = await redemptionService.listForUser(getAuth(req).id, query.limit, query.offset);
  res.json(result);
});
