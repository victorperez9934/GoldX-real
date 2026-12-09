import { asyncHandler } from "../../common/asyncHandler.js";
import { getAuth } from "../../middleware/authenticate.js";
import { blockchainService } from "./blockchain.service.js";

export const chainStatus = asyncHandler(async (_req, res) => {
  res.json(blockchainService.status());
});

export const chainAccount = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { network: "ETHEREUM" | "POLYGON" | "SEPOLIA" | "AMOY" };
  res.json(await blockchainService.account(getAuth(req).id, query.network));
});

export const createWalletChallenge = asyncHandler(async (req, res) => {
  const body = req.body as { network: "ETHEREUM" | "POLYGON" | "SEPOLIA" | "AMOY"; address: string };
  const challenge = await blockchainService.createLinkChallenge(getAuth(req).id, body.network, body.address);
  res.status(201).json(challenge);
});

export const verifyWalletChallenge = asyncHandler(async (req, res) => {
  const body = req.body as { challengeId: string; signature: string };
  const saved = await blockchainService.verifyLink(getAuth(req).id, body.challengeId, body.signature, req.ip ?? null);
  res.status(200).json(saved);
});

export const disconnectWallet = asyncHandler(async (req, res) => {
  const body = req.body as { network: "ETHEREUM" | "POLYGON" | "SEPOLIA" | "AMOY" };
  const saved = await blockchainService.disconnect(getAuth(req).id, body.network, req.ip ?? null);
  res.status(200).json(saved);
});

export const associateChainAccount = asyncHandler(async (req, res) => {
  const body = req.body as { network: "ETHEREUM" | "POLYGON" | "SEPOLIA" | "AMOY"; address: string };
  const saved = await blockchainService.associate(getAuth(req).id, body.network, body.address, req.ip ?? null);
  res.status(200).json(saved);
});

export const chainOperations = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { limit: number; offset: number };
  res.json(await blockchainService.operations(getAuth(req).id, query.limit, query.offset));
});

export const chainReconciliation = asyncHandler(async (_req, res) => {
  res.json(await blockchainService.reconciliation());
});
