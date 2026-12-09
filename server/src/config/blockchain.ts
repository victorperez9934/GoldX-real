import { env } from "./env.js";

export const CHAIN_DISABLED_MESSAGE =
  "Blockchain integration is disabled. No transaction is broadcast, and internal GLDX balances are not on-chain tokens.";

export const chainConfig = {
  mode: env.BLOCKCHAIN_MODE,
  network: env.BLOCKCHAIN_NETWORK ?? null,
  tokenAddress: env.BLOCKCHAIN_TOKEN_ADDRESS ?? null,
  rpcConfigured: env.BLOCKCHAIN_RPC_URL !== undefined,
};
