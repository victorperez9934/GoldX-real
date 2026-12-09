import { AppError } from "../../common/errors/AppError.js";
import { chainIdForNetwork, type LinkNetwork } from "../blockchain/blockchain.domain.js";
import { premiumRpcUrl, type ObservedNativeTransfer } from "./premium.domain.js";

type RpcTransaction = {
  hash?: string;
  from?: string;
  to?: string | null;
  value?: string;
  input?: string;
  blockNumber?: string | null;
};

type RpcReceipt = {
  status?: string;
  blockNumber?: string | null;
};

export async function readNativeTransfer(network: LinkNetwork, txHash: string): Promise<ObservedNativeTransfer> {
  const url = premiumRpcUrl(network);
  const chainId = await rpcCall(url, "eth_chainId", []);

  if (hexToBigInt(chainId) !== BigInt(chainIdForNetwork(network))) {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "The premium network check is pointed at a different chain.");
  }

  const transaction = (await rpcCall(url, "eth_getTransactionByHash", [txHash])) as RpcTransaction | null;

  if (!transaction) {
    throw new AppError(400, "PAYMENT_NOT_FOUND", "That transfer was not found on the selected network.");
  }

  const receipt = (await rpcCall(url, "eth_getTransactionReceipt", [txHash])) as RpcReceipt | null;
  const status = !receipt ? "PENDING" : receipt.status === "0x1" ? "SUCCESS" : "FAILED";
  const blockNumber = receipt?.blockNumber ? hexToBigInt(receipt.blockNumber) : null;
  const paidAt = blockNumber === null ? null : await readBlockTime(url, blockNumber);

  return {
    hash: txHash.toLowerCase(),
    from: String(transaction.from ?? ""),
    to: transaction.to ?? null,
    valueWei: transaction.value ? hexToBigInt(transaction.value).toString() : "0",
    input: transaction.input && transaction.input.length > 0 ? transaction.input : "0x",
    status,
    blockNumber,
    paidAt,
  };
}

async function readBlockTime(url: string, blockNumber: bigint) {
  const block = (await rpcCall(url, "eth_getBlockByNumber", [`0x${blockNumber.toString(16)}`, false])) as { timestamp?: string } | null;

  if (!block?.timestamp) {
    return null;
  }

  return new Date(Number(hexToBigInt(block.timestamp)) * 1000);
}

async function rpcCall(url: string, method: string, params: unknown[]) {
  let response: Response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "The network could not be reached to confirm the transfer.");
  }

  if (!response.ok) {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "The network could not be reached to confirm the transfer.");
  }

  const body = (await response.json()) as { result?: unknown; error?: { message?: string } };

  if (body.error) {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "The network could not confirm the transfer.");
  }

  return body.result;
}

function hexToBigInt(value: unknown) {
  const hex = String(value ?? "");

  if (!/^0x[0-9a-fA-F]+$/.test(hex)) {
    throw new AppError(503, "PAYMENT_UNAVAILABLE", "The network returned an unreadable amount.");
  }

  return BigInt(hex);
}
