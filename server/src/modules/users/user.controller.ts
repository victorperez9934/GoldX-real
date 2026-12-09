import { asyncHandler } from "../../common/asyncHandler.js";
import { getAuth } from "../../middleware/authenticate.js";
import { userService, walletService } from "../wallet/wallet.service.js";

export const getProfile = asyncHandler(async (req, res) => {
  const user = await userService.profile(getAuth(req).id);
  res.json({ user });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(getAuth(req).id, req.body);
  res.json({ user });
});

export const getUserWallet = asyncHandler(async (req, res) => {
  const wallet = await walletService.view(getAuth(req).id);
  res.json({ wallet });
});

export const getWalletHistory = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { limit: number; offset: number };
  const history = await walletService.history(getAuth(req).id, query.limit, query.offset);
  res.json(history);
});
