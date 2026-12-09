import { AppError } from "../../common/errors/AppError.js";
import { solanaRpcUrl } from "./premium.domain.js";

type ParsedTransfer = {
  type?: string;
  info?: { source?: string; destination?: string; lamports?: number };
};

type SolanaTransaction = {
  blockTime?: number | null;
  slot?: number;
  meta?: { err?: unknown };
  transaction?: {
    message?: {
      instructions?: { program?: string; parsed?: ParsedTransfer }[];
    };
  };
};

export async function readSolanaTransfer(signature: string, treasury: string) {
  const transaction = (await rpc("getTransaction", [
    signature,
    { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 },
  ])) as SolanaTransaction | null;

  if (!transaction) {
    return { status: "PENDING" as const, from: "", to: null, minorUnits: "0", blockNumber: null, paidAt: null };
  }

  if (transaction.meta?.err) {
    return { status: "FAILED" as const, from: "", to: null, minorUnits: "0", blockNumber: null, paidAt: null };
  }

  let lamports = 0n;
  let source = "";

  for (const instruction of transaction.transaction?.message?.instructions ?? []) {
    const parsed = instruction.parsed;

    if (instruction.program !== "system" || parsed?.type !== "transfer" || parsed.info?.destination !== treasury) {
      continue;
    }

    const amount = parsed.info.lamports;

    if (typeof amount !== "number" || !Number.isSafeInteger(amount)) {
      continue;
    }

    lamports += BigInt(amount);
    source = parsed.info.source ?? source;
  }

  return {
    status: "SUCCESS" as const,
    from: source,
    to: lamports > 0n ? treasury : null,
    minorUnits: lamports.toString(),
    blockNumber: transaction.slot === undefined ? null : BigInt(transaction.slot),
    paidAt: transaction.blockTime ? new Date(transaction.blockTime * 1000) : null,
  };
}

async function rpc(method: string, params: unknown[]) {
  let response: Response;

  try {
    response = await fetch(solanaRpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "Solana could not be reached to confirm the transfer.");
  }

  if (!response.ok) {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "Solana could not be reached to confirm the transfer.");
  }

  const body = (await response.json()) as { result?: unknown; error?: { message?: string } };

  if (body.error) {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "Solana could not confirm the transfer.");
  }

  return body.result;
}
