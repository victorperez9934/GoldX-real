import { Prisma } from "@prisma/client";
import { asyncHandler } from "../../common/asyncHandler.js";
import { idParamSchema } from "../../common/schemas.js";
import { getAuth } from "../../middleware/authenticate.js";
import { adminService } from "./admin.service.js";
import { redemptionService } from "../redemption/redemption.service.js";
import { transactionService } from "../transactions/transaction.service.js";

export const dashboard = asyncHandler(async (_req, res) => {
  res.json(await adminService.dashboard());
});

export const listUsers = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { limit: number; offset: number };
  res.json(await adminService.users(query.limit, query.offset));
});

export const listTransactions = asyncHandler(async (req, res) => {
  const query = req.query as unknown as {
    limit: number;
    offset: number;
    type?: "PURCHASE" | "REDEMPTION" | "TRANSFER" | "MINT" | "BURN";
    status?: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "REJECTED" | "CANCELLED";
  };
  res.json(await transactionService.listAll(query.limit, query.offset, query.type, query.status));
});

export const listReserves = asyncHandler(async (_req, res) => {
  res.json({ reserves: await adminService.reserves() });
});

export const createReserve = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const reserve = await adminService.createReserve(
    {
      custodianName: req.body.custodianName,
      vaultReference: req.body.vaultReference,
      totalGoldGrams: new Prisma.Decimal(req.body.totalGoldGrams),
      verificationStatus: req.body.verificationStatus,
    },
    auth.id,
    req.ip ?? null,
  );
  res.status(201).json({ reserve });
});

export const supply = asyncHandler(async (_req, res) => {
  res.json(await adminService.supply());
});

export const auditLogs = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { limit: number; offset: number };
  res.json(await adminService.auditLogs(query.limit, query.offset));
});

export const listRedemptions = asyncHandler(async (req, res) => {
  const query = req.query as unknown as {
    limit: number;
    offset: number;
    status?: "REQUESTED" | "APPROVED" | "REJECTED" | "FULFILLED" | "CANCELLED";
  };
  res.json(await redemptionService.listAll(query.limit, query.offset, query.status));
});

export const approveRedemption = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const params = idParamSchema.parse(req.params);
  const redemption = await redemptionService.approve(params.id, auth.id, req.ip ?? null, req.body.reviewNote ?? null);
  res.json({ redemption });
});

export const rejectRedemption = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const params = idParamSchema.parse(req.params);
  const redemption = await redemptionService.reject(params.id, auth.id, req.ip ?? null, req.body.reviewNote);
  res.json({ redemption });
});
