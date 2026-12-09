import { Router } from "express";
import { requireAuth, requireCustomer } from "../../middleware/authenticate.js";
import { requirePremium } from "../../middleware/requirePremium.js";
import { validate } from "../../middleware/validate.js";
import { kycStatus, submitKyc } from "./kyc.controller.js";
import { kycSubmitSchema } from "./kyc.schema.js";

export const kycRouter = Router();

kycRouter.use(requireAuth, requireCustomer);
kycRouter.post("/submit", requirePremium, validate({ body: kycSubmitSchema }), submitKyc);
kycRouter.get("/status", kycStatus);
