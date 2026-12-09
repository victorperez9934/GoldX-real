import type { NextFunction, Request, Response } from "express";
import { AppError } from "../common/errors/AppError.js";
import { premiumPaymentsOpen } from "../modules/premium/premium.domain.js";
import { premiumAccessService } from "../modules/premium/premium.service.js";
import { getAuth } from "./authenticate.js";

export async function requirePremium(req: Request, _res: Response, next: NextFunction) {
  try {
    const auth = getAuth(req);

    if (auth.role !== "CUSTOMER") {
      next();
      return;
    }

    if (premiumPaymentsOpen() && !(await premiumAccessService.hasAccess(auth.id))) {
      next(new AppError(403, "PREMIUM_REQUIRED", "Pay the premium in cryptocurrency before using GoldX."));
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
}
