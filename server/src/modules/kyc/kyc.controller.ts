import { asyncHandler } from "../../common/asyncHandler.js";
import { getAuth } from "../../middleware/authenticate.js";
import { kycService } from "./kyc.service.js";

export const submitKyc = asyncHandler(async (req, res) => {
  const result = await kycService.submit(getAuth(req).id, req.body.verificationMethod);
  res.status(201).json({ kyc: result });
});

export const kycStatus = asyncHandler(async (req, res) => {
  const result = await kycService.status(getAuth(req).id);
  res.json({ kyc: result });
});

export const listKyc = asyncHandler(async (req, res) => {
  const query = req.query as unknown as {
    status?: "NOT_SUBMITTED" | "PENDING" | "APPROVED" | "REJECTED";
    limit: number;
    offset: number;
  };
  const result = await kycService.list(query.status, query.limit, query.offset);
  res.json(result);
});

export const approveKyc = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const result = await kycService.approve(req.params.id ?? "", auth.id, req.ip ?? null);
  res.json({ kyc: result });
});

export const rejectKyc = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const result = await kycService.reject(req.params.id ?? "", auth.id, req.body.rejectionReason, req.ip ?? null);
  res.json({ kyc: result });
});
