import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.router.js";
import { authRouter } from "../modules/auth/auth.router.js";
import { goldRouter } from "../modules/gold/gold.router.js";
import { healthRouter } from "../modules/health/health.router.js";
import { kycRouter } from "../modules/kyc/kyc.router.js";
import { transactionRouter } from "../modules/transactions/transaction.router.js";
import { blockchainRouter } from "../modules/blockchain/blockchain.router.js";
import { premiumAccessRouter } from "../modules/premium/premium.router.js";
import { userRouter, walletRouter } from "../modules/users/user.router.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/users", userRouter);
apiRouter.use("/kyc", kycRouter);
apiRouter.use("/gold", goldRouter);
apiRouter.use("/transactions", transactionRouter);
apiRouter.use("/wallet", walletRouter);
apiRouter.use("/blockchain", blockchainRouter);
apiRouter.use("/premium-access", premiumAccessRouter);
apiRouter.use("/admin", adminRouter);
