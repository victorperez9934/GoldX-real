import { Router } from "express";
import { requireAuth, requireCustomer } from "../../middleware/authenticate.js";
import { premiumPaymentRateLimit } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import { confirmPremiumPayment, createPremiumQuote, getPremiumAccess } from "./premium.controller.js";
import { premiumPaymentSchema, premiumQuoteSchema } from "./premium.schema.js";

export const premiumAccessRouter = Router();

premiumAccessRouter.use(requireAuth, requireCustomer);
premiumAccessRouter.get("/", getPremiumAccess);
premiumAccessRouter.post("/quotes", premiumPaymentRateLimit, validate({ body: premiumQuoteSchema }), createPremiumQuote);
premiumAccessRouter.post("/payments", premiumPaymentRateLimit, validate({ body: premiumPaymentSchema }), confirmPremiumPayment);
