import { env } from "../../config/env.js";
import { AppError } from "../../common/errors/AppError.js";

type BitcoinTransaction = {
  vin?: { prevout?: { scriptpubkey_address?: string } }[];
  vout?: { scriptpubkey_address?: string; value?: number }[];
  status?: { confirmed?: boolean; block_height?: number; block_time?: number };
};

export async function readBitcoinTransfer(txId: string, treasury: string) {
  let response: Response;

  try {
    response = await fetch(`${env.PREMIUM_BTC_API_URL.replace(/\/$/, "")}/tx/${txId}`, {
      headers: { accept: "application/json", "user-agent": "GoldX/0.1" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "Bitcoin could not be reached to confirm the transfer.");
  }

  if (response.status === 404) {
    return { status: "PENDING" as const, from: "", to: null, minorUnits: "0", blockNumber: null, paidAt: null };
  }

  if (!response.ok) {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "Bitcoin could not be reached to confirm the transfer.");
  }

  const transaction = (await response.json()) as BitcoinTransaction;

  if (!transaction.status?.confirmed) {
    return { status: "PENDING" as const, from: "", to: null, minorUnits: "0", blockNumber: null, paidAt: null };
  }

  let satoshis = 0n;

  for (const output of transaction.vout ?? []) {
    const value = output.value;

    if (output.scriptpubkey_address?.toLowerCase() !== treasury.toLowerCase() || typeof value !== "number" || !Number.isSafeInteger(value)) {
      continue;
    }

    satoshis += BigInt(value);
  }

  return {
    status: "SUCCESS" as const,
    from: transaction.vin?.[0]?.prevout?.scriptpubkey_address ?? "unknown",
    to: satoshis > 0n ? treasury : null,
    minorUnits: satoshis.toString(),
    blockNumber: transaction.status.block_height === undefined ? null : BigInt(transaction.status.block_height),
    paidAt: transaction.status.block_time ? new Date(transaction.status.block_time * 1000) : null,
  };
}
