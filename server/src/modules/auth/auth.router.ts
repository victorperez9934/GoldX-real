import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { authRateLimit } from "../../middleware/rateLimit.js";
import { requireAuth } from "../../middleware/authenticate.js";
import { login, logout, me, register } from "./auth.controller.js";
import { loginSchema, registerSchema } from "./auth.schema.js";

export const authRouter = Router();

authRouter.post("/register", authRateLimit, validate({ body: registerSchema }), register);
authRouter.post("/login", authRateLimit, validate({ body: loginSchema }), login);
authRouter.post("/logout", requireAuth, logout);
authRouter.get("/me", requireAuth, me);
