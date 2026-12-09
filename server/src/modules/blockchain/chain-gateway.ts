import { CHAIN_DISABLED_MESSAGE, chainConfig } from "../../config/blockchain.js";
import type { SyncCursor } from "./blockchain.domain.js";

export type IssuanceRequest = {
  idempotencyKey: string;
  internalReference: string;
  toAddress: string;
  quantityBaseUnits: string;
};

export type RedemptionRequest = {
  idempotencyKey: string;
  internalReference: string;
  fromAddress: string;
  quantityBaseUnits: string;
};

export type ChainSubmission = {
  submitted: false;
  status: "NOT_SUBMITTED";
  txHash: null;
  blockNumber: null;
  message: string;
};

export type ChainConnection = {
  mode: "disabled";
  standard: "ERC-20";
  symbol: "GLDX";
  decimals: 18;
  network: string | null;
  tokenAddress: string | null;
  rpcConfigured: boolean;
  rpcUsed: false;
  disclaimer: string;
};

export interface ChainGateway {
  readonly mode: "disabled";
  describe(): ChainConnection;
  readSupply(): Promise<null>;
  readBalance(address: string): Promise<null>;
  prepareIssuance(request: IssuanceRequest): Promise<ChainSubmission>;
  prepareRedemption(request: RedemptionRequest): Promise<ChainSubmission>;
  synchronize(cursor: SyncCursor): Promise<{ cursor: SyncCursor; events: []; reason: "CHAIN_DISABLED" }>;
}

const notSubmitted: ChainSubmission = {
  submitted: false,
  status: "NOT_SUBMITTED",
  txHash: null,
  blockNumber: null,
  message: CHAIN_DISABLED_MESSAGE,
};

export const disabledChainGateway: ChainGateway = {
  mode: "disabled",

  describe() {
    return {
      mode: "disabled",
      standard: "ERC-20",
      symbol: "GLDX",
      decimals: 18,
      network: chainConfig.network,
      tokenAddress: chainConfig.tokenAddress,
      rpcConfigured: chainConfig.rpcConfigured,
      rpcUsed: false,
      disclaimer: CHAIN_DISABLED_MESSAGE,
    };
  },

  async readSupply() {
    return null;
  },

  async readBalance(_address: string) {
    return null;
  },

  async prepareIssuance(_request: IssuanceRequest) {
    return notSubmitted;
  },

  async prepareRedemption(_request: RedemptionRequest) {
    return notSubmitted;
  },

  async synchronize(cursor: SyncCursor) {
    return { cursor, events: [], reason: "CHAIN_DISABLED" };
  },
};
