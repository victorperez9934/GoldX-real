import { Router } from "express";
import { idParamSchema, pageQuerySchema } from "../../common/schemas.js";
import { requireAuth, requireRoles } from "../../middleware/authenticate.js";
import { validate } from "../../middleware/validate.js";
import { approveKyc, listKyc, rejectKyc } from "../kyc/kyc.controller.js";
import { kycListQuerySchema, kycRejectSchema } from "../kyc/kyc.schema.js";
import {
  approveRedemption,
  auditLogs,
  createReserve,
  dashboard,
  listRedemptions,
  listReserves,
  listTransactions,
  listUsers,
  rejectRedemption,
  supply,
} from "./admin.controller.js";
import { redemptionApproveSchema, redemptionListQuerySchema, redemptionRejectSchema, reserveSchema, transactionListQuerySchema } from "./admin.schema.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRoles("ADMIN", "OPERATOR"));
adminRouter.get("/dashboard", dashboard);
adminRouter.get("/users", validate({ query: pageQuerySchema }), listUsers);
adminRouter.get("/transactions", validate({ query: transactionListQuerySchema }), listTransactions);
adminRouter.get("/reserves", listReserves);
adminRouter.post("/reserves", requireRoles("ADMIN"), validate({ body: reserveSchema }), createReserve);
adminRouter.get("/supply", supply);
adminRouter.get("/audit-logs", validate({ query: pageQuerySchema }), auditLogs);
adminRouter.get("/kyc", validate({ query: kycListQuerySchema }), listKyc);
adminRouter.patch("/kyc/:id/approve", validate({ params: idParamSchema }), approveKyc);
adminRouter.patch("/kyc/:id/reject", validate({ params: idParamSchema, body: kycRejectSchema }), rejectKyc);
adminRouter.get("/redemptions", validate({ query: redemptionListQuerySchema }), listRedemptions);
adminRouter.patch("/redemptions/:id/approve", validate({ params: idParamSchema, body: redemptionApproveSchema }), approveRedemption);
adminRouter.patch("/redemptions/:id/reject", validate({ params: idParamSchema, body: redemptionRejectSchema }), rejectRedemption);
