import { verifyMessage } from "ethers";
import { AppError } from "../../common/errors/AppError.js";
import { normalizeEvmAddress } from "./blockchain.domain.js";

const signaturePattern = /^0x[0-9a-fA-F]{130}$/;

export function recoverSigner(message: string, signature: string) {
  if (!signaturePattern.test(signature)) {
    throw new AppError(400, "INVALID_SIGNATURE", "The wallet signature is not a 65-byte hex value");
  }

  try {
    return normalizeEvmAddress(verifyMessage(message, signature));
  } catch {
    throw new AppError(400, "INVALID_SIGNATURE", "The wallet signature does not match this link request");
  }
}
