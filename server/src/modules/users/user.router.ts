import { Router } from "express";
import { pageQuerySchema } from "../../common/schemas.js";
import { requireAuth } from "../../middleware/authenticate.js";
import { validate } from "../../middleware/validate.js";
import { getProfile, getUserWallet, getWalletHistory, updateProfile } from "./user.controller.js";
import { updateProfileSchema } from "./user.schema.js";

export const userRouter = Router();

userRouter.use(requireAuth);
userRouter.get("/profile", getProfile);
userRouter.put("/profile", validate({ body: updateProfileSchema }), updateProfile);
userRouter.get("/wallet", getUserWallet);

export const walletRouter = Router();

walletRouter.use(requireAuth);
walletRouter.get("/", getUserWallet);
walletRouter.get("/balance", getUserWallet);
walletRouter.get("/history", validate({ query: pageQuerySchema }), getWalletHistory);
