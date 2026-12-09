import { Router } from "express";
import { idParamSchema } from "../../common/schemas.js";
import { requireAuth } from "../../middleware/authenticate.js";
import { requirePremium } from "../../middleware/requirePremium.js";
import { validate } from "../../middleware/validate.js";
import { getTransaction, listTransactions } from "./transaction.controller.js";
import { transactionQuerySchema } from "./transaction.schema.js";

export const transactionRouter = Router();

transactionRouter.use(requireAuth, requirePremium);
transactionRouter.get("/", validate({ query: transactionQuerySchema }), listTransactions);
transactionRouter.get("/:id", validate({ params: idParamSchema }), getTransaction);
