import { asyncHandler } from "../../common/asyncHandler.js";
import { getAuth } from "../../middleware/authenticate.js";
import { authService } from "./auth.service.js";

export const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body);
  res.status(201).json(result);
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  res.status(200).json(result);
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout(getAuth(req).jti);
  res.status(204).send();
});

export const me = asyncHandler(async (req, res) => {
  const user = await authService.me(getAuth(req).id);
  res.json({ user });
});
