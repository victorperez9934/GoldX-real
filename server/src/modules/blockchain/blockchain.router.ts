import { Router } from "express";
import { requireAuth, requireRoles } from "../../middleware/authenticate.js";
import { walletLinkRateLimit } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import {
  associateChainAccount,
  chainAccount,
  chainOperations,
  chainReconciliation,
  chainStatus,
  createWalletChallenge,
  disconnectWallet,
  verifyWalletChallenge,
} from "./blockchain.controller.js";
import {
  chainAccountQuerySchema,
  chainAccountSchema,
  chainOperationQuerySchema,
  walletChallengeSchema,
  walletDisconnectSchema,
  walletVerifySchema,
} from "./blockchain.schema.js";

export const blockchainRouter = Router();

blockchainRouter.get("/status", chainStatus);
blockchainRouter.get("/account", requireAuth, validate({ query: chainAccountQuerySchema }), chainAccount);
blockchainRouter.put("/account", requireAuth, validate({ body: chainAccountSchema }), associateChainAccount);
blockchainRouter.post("/connect/challenge", walletLinkRateLimit, requireAuth, validate({ body: walletChallengeSchema }), createWalletChallenge);
blockchainRouter.post("/connect/verify", walletLinkRateLimit, requireAuth, validate({ body: walletVerifySchema }), verifyWalletChallenge);
blockchainRouter.post("/connect/disconnect", walletLinkRateLimit, requireAuth, validate({ body: walletDisconnectSchema }), disconnectWallet);
blockchainRouter.get("/operations", requireAuth, validate({ query: chainOperationQuerySchema }), chainOperations);
blockchainRouter.get("/reconciliation", requireAuth, requireRoles("ADMIN", "OPERATOR"), chainReconciliation);
