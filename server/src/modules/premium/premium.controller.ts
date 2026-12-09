import { asyncHandler } from "../../common/asyncHandler.js";
import { getAuth } from "../../middleware/authenticate.js";
import { premiumAccessService } from "./premium.service.js";

export const getPremiumAccess = asyncHandler(async (req, res) => {
  res.json(await premiumAccessService.status(getAuth(req).id));
});

export const createPremiumQuote = asyncHandler(async (req, res) => {
  const quote = await premiumAccessService.createQuote(getAuth(req).id, req.body.plan, req.body.asset);
  res.status(201).json(quote);
});

export const confirmPremiumPayment = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const result = await premiumAccessService.confirm(auth.id, req.body.quoteId, req.body.txHash, req.ip ?? null);
  res.status(200).json(result);
});
