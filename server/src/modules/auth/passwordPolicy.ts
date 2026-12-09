import { AppError } from "../../common/errors/AppError.js";

export const SIMULATED_KYC_DISCLAIMER = "Simulated KYC. This MVP does not collect identity documents.";

export function assertPasswordAcceptable(password: string) {
  if (password.length < 8 || password.length > 72) {
    throw new AppError(400, "WEAK_PASSWORD", "Password must be 8 to 72 characters");
  }

  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new AppError(400, "WEAK_PASSWORD", "Password must include a letter and a number");
  }
}
