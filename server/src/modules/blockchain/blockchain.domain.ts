import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";

export const TOKEN_DECIMALS = 18;
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export const CHAIN_ROLES = ["MINTER", "BURNER", "KYC_ADMIN", "PAUSER"] as const;
export type ChainRole = (typeof CHAIN_ROLES)[number];

export type SupplyComparison = "NOT_OBSERVED" | "MATCHED" | "DIFFERENCE";
export type Erc20Movement = "MINT" | "BURN" | "TRANSFER";

export type SyncCursor = {
  lastBlock: bigint;
  lastLogIndex: number;
};

export type ObservedTransfer = {
  blockNumber: bigint;
  logIndex: number;
  txHash: string;
  removed: boolean;
  from: string;
  to: string;
  quantityGrams: Prisma.Decimal;
};

const evmAddress = /^0x[0-9a-fA-F]{40}$/i;

export function isInternalLedgerAddress(value: string) {
  return value.trim().toLowerCase().startsWith("gldx:");
}

export function normalizeEvmAddress(value: string) {
  return canonicalAddress(value, false);
}

export function gramsToBaseUnits(quantity: Prisma.Decimal) {
  if (quantity.lte(0)) {
    throw new AppError(400, "INVALID_QUANTITY", "Quantity must be greater than zero");
  }

  const units = quantity.mul(new Prisma.Decimal(10).pow(TOKEN_DECIMALS));

  if (!units.isInteger()) {
    throw new AppError(400, "INVALID_QUANTITY", "Quantity has more precision than 18 decimal places");
  }

  return units.toFixed(0);
}

export function baseUnitsToGrams(units: string) {
  if (!/^[1-9]\d*$|^0$/.test(units)) {
    throw new AppError(400, "INVALID_QUANTITY", "Base units must be a non-negative integer");
  }

  return new Prisma.Decimal(units).div(new Prisma.Decimal(10).pow(TOKEN_DECIMALS));
}

export function assertCanMint(input: {
  chainRoles: readonly ChainRole[];
  recipientKycStatus: string;
  recipientAccountStatus: string;
  recipientAddress: string;
  quantityGrams: Prisma.Decimal;
}) {
  if (!input.chainRoles.includes("MINTER")) {
    throw new AppError(403, "MINTER_ROLE_REQUIRED", "Only an address with the contract MINTER role can mint");
  }

  assertHolderReady(input.recipientKycStatus, input.recipientAccountStatus);
  normalizeEvmAddress(input.recipientAddress);
  gramsToBaseUnits(input.quantityGrams);
}

export function assertCanBurn(input: {
  chainRoles: readonly ChainRole[];
  holderKycStatus: string;
  holderAccountStatus: string;
  holderAddress: string;
  quantityGrams: Prisma.Decimal;
}) {
  if (!input.chainRoles.includes("BURNER")) {
    throw new AppError(403, "BURNER_ROLE_REQUIRED", "Only an address with the contract BURNER role can burn");
  }

  assertHolderReady(input.holderKycStatus, input.holderAccountStatus);
  normalizeEvmAddress(input.holderAddress);
  gramsToBaseUnits(input.quantityGrams);
}

export function assertTransferAllowed(input: {
  senderKycStatus: string;
  senderAccountStatus: string;
  recipientKycStatus: string;
  recipientAccountStatus: string;
}) {
  assertHolderReady(input.senderKycStatus, input.senderAccountStatus);
  assertHolderReady(input.recipientKycStatus, input.recipientAccountStatus);
}

export const WALLET_LINK_TTL_MS = 5 * 60 * 1000;

export const CHAIN_IDS = {
  ETHEREUM: 1,
  POLYGON: 137,
  SEPOLIA: 11155111,
  AMOY: 80002,
} as const;

export type LinkNetwork = keyof typeof CHAIN_IDS;

export function chainIdForNetwork(network: LinkNetwork) {
  return CHAIN_IDS[network];
}

export function buildWalletLinkMessage(input: {
  domain: string;
  userId: string;
  network: LinkNetwork;
  address: string;
  nonce: string;
  expiresAt: string;
}) {
  return [
    "GoldX wallet link",
    `Domain: ${input.domain}`,
    `User: ${input.userId}`,
    `Network: ${input.network}`,
    `Address: ${input.address}`,
    `Nonce: ${input.nonce}`,
    `Expires: ${input.expiresAt}`,
    "This signature proves control of the address. It does not send a transaction or move GLDX.",
  ].join("\n");
}

export function assertChallengeUsable(input: { expiresAt: Date; usedAt: Date | null; now: Date }) {
  if (input.usedAt) {
    throw new AppError(409, "CHALLENGE_USED", "This wallet link was already used");
  }

  if (input.expiresAt.getTime() <= input.now.getTime()) {
    throw new AppError(400, "CHALLENGE_EXPIRED", "This wallet link expired. Connect the wallet again.");
  }
}

export function assertWalletLinkAllowed(
  existing: { status: "UNVERIFIED" | "VERIFIED" | "REVOKED"; address: string } | null,
  nextAddress: string,
) {
  if (existing?.status === "VERIFIED" && existing.address !== nextAddress) {
    throw new AppError(409, "CHAIN_ACCOUNT_VERIFIED", "Disconnect the verified wallet before linking a different address");
  }
}

export function assertAssociationChange(status: "UNVERIFIED" | "VERIFIED" | "REVOKED" | null) {
  if (status === "VERIFIED") {
    throw new AppError(409, "CHAIN_ACCOUNT_VERIFIED", "A verified chain address cannot be replaced from this screen");
  }
}

export function classifyErc20Transfer(from: string, to: string): Erc20Movement {
  const sender = canonicalAddress(from, true);
  const recipient = canonicalAddress(to, true);

  if (sender === ZERO_ADDRESS && recipient === ZERO_ADDRESS) {
    throw new AppError(400, "INVALID_CHAIN_ADDRESS", "A transfer cannot use the zero address as both sides");
  }

  if (sender === ZERO_ADDRESS && recipient !== ZERO_ADDRESS) {
    return "MINT";
  }

  if (recipient === ZERO_ADDRESS && sender !== ZERO_ADDRESS) {
    return "BURN";
  }

  return "TRANSFER";
}

export function reconcileSupply(ledgerOutstandingGrams: Prisma.Decimal, onChainSupplyGrams: Prisma.Decimal | null) {
  if (onChainSupplyGrams === null) {
    return {
      status: "NOT_OBSERVED" as const,
      differenceGrams: null,
      onChainSupplyGrams: null,
      ledgerOutstandingGrams,
    };
  }

  const differenceGrams = ledgerOutstandingGrams.sub(onChainSupplyGrams);

  return {
    status: (differenceGrams.isZero() ? "MATCHED" : "DIFFERENCE") as SupplyComparison,
    differenceGrams,
    onChainSupplyGrams,
    ledgerOutstandingGrams,
  };
}

export function planEventSync(cursor: SyncCursor, logs: readonly ObservedTransfer[]) {
  const ordered = [...logs].sort((left, right) => {
    if (left.blockNumber === right.blockNumber) {
      return left.logIndex - right.logIndex;
    }

    return left.blockNumber < right.blockNumber ? -1 : 1;
  });

  const apply: ObservedTransfer[] = [];
  const duplicates: ObservedTransfer[] = [];
  const reorgs: ObservedTransfer[] = [];
  let next = { ...cursor };

  for (const log of ordered) {
    if (log.removed) {
      reorgs.push(log);
      continue;
    }

    const alreadySeen = log.blockNumber < next.lastBlock || (log.blockNumber === next.lastBlock && log.logIndex <= next.lastLogIndex);

    if (alreadySeen) {
      duplicates.push(log);
      continue;
    }

    apply.push(log);
    next = { lastBlock: log.blockNumber, lastLogIndex: log.logIndex };
  }

  return { next, apply, duplicates, reorgs };
}

function canonicalAddress(value: string, allowZero: boolean) {
  const trimmed = value.trim();

  if (isInternalLedgerAddress(trimmed) || !evmAddress.test(trimmed)) {
    throw new AppError(400, "INVALID_CHAIN_ADDRESS", "Enter an Ethereum-style address. An internal ledger id is not a chain address.");
  }

  const address = trimmed.toLowerCase();

  if (!allowZero && address === ZERO_ADDRESS) {
    throw new AppError(400, "INVALID_CHAIN_ADDRESS", "The zero address cannot be associated with an account");
  }

  return address;
}

function assertHolderReady(kycStatus: string, accountStatus: string) {
  if (kycStatus !== "APPROVED") {
    throw new AppError(403, "KYC_REQUIRED", "The chain allowlist requires approved KYC before mint, burn, or transfer");
  }

  if (accountStatus !== "ACTIVE") {
    throw new AppError(403, "ACCOUNT_INACTIVE", "The account must be active before a chain operation");
  }
}
