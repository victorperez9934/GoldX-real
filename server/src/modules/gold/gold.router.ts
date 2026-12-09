import { Router } from "express";
import { pageQuerySchema } from "../../common/schemas.js";
import { requireAuth, requireCustomer, requireIdempotencyKey } from "../../middleware/authenticate.js";
import { requirePremium } from "../../middleware/requirePremium.js";
import { validate } from "../../middleware/validate.js";
import {
  calculatePurchase,
  getPrice,
  getOnlinePrice,
  getPremium,
  getPriceHistory,
  listMyRedemptions,
  purchaseGold,
  redeemGold,
} from "./gold.controller.js";
import { calculateQuerySchema, historyQuerySchema, purchaseSchema, redeemSchema } from "./gold.schema.js";

export const goldRouter = Router();

goldRouter.get("/price", getPrice);
goldRouter.get("/price/online", getOnlinePrice);
goldRouter.get("/premium", getPremium);
goldRouter.get("/price/history", validate({ query: historyQuerySchema }), getPriceHistory);
goldRouter.get("/calculate", validate({ query: calculateQuerySchema }), calculatePurchase);
goldRouter.post("/purchase", requireAuth, requireCustomer, requirePremium, requireIdempotencyKey, validate({ body: purchaseSchema }), purchaseGold);
goldRouter.post("/redeem", requireAuth, requireCustomer, requirePremium, validate({ body: redeemSchema }), redeemGold);
goldRouter.get("/redemptions", requireAuth, requireCustomer, requirePremium, validate({ query: pageQuerySchema }), listMyRedemptions);
