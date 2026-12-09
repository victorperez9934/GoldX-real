export type Role = "CUSTOMER" | "ADMIN" | "OPERATOR";
export type UserStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";
export type KycStatus = "NOT_SUBMITTED" | "PENDING" | "APPROVED" | "REJECTED";
export type TransactionType = "PURCHASE" | "REDEMPTION" | "TRANSFER" | "MINT" | "BURN";
export type TransactionStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "REJECTED" | "CANCELLED";
export type RedemptionMethod = "VAULT_PICKUP" | "INSURED_DELIVERY";
export type RedemptionStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "FULFILLED" | "CANCELLED";

export type PublicUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
};

export type Session = {
  accessToken: string;
  expiresAt: string;
};

export type AuthResult = {
  accessToken: string;
  tokenType: "Bearer";
  expiresAt: string;
  user: PublicUser;
};

export type ChainNetwork = "ETHEREUM" | "POLYGON" | "SEPOLIA" | "AMOY";

export type ChainStatus = {
  mode: "disabled";
  standard: "ERC-20";
  symbol: "GLDX";
  decimals: number;
  network: string | null;
  tokenAddress: string | null;
  rpcConfigured: boolean;
  rpcUsed: false;
  disclaimer: string;
};

export type WalletChallenge = {
  challengeId: string;
  message: string;
  expiresAt: string;
  chainId: number;
  network: ChainNetwork;
  address: string;
};

export type ChainAccountView = {
  account: {
    id: string;
    network: ChainNetwork;
    address: string;
    status: "UNVERIFIED" | "VERIFIED" | "REVOKED";
    verifiedAt: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  onChainBalanceGrams: null;
  onChainBalanceStatus: "NOT_OBSERVED";
  disclaimer: string;
};

export type ChainReconciliation = ChainStatus & {
  ledgerOutstandingGrams: string;
  onChainSupplyGrams: null;
  onChainSupplyStatus: "NOT_OBSERVED" | "MATCHED" | "DIFFERENCE";
  differenceGrams: string | null;
  disclaimer: string;
};

export type Wallet = {
  id: string;
  address: string;
  addressType: "internal-ledger";
  goldBalance: string;
  lockedGold: string;
  availableGold: string;
  paymentBalance: string;
  currency: string;
  updatedAt: string;
};

export type PriceQuote = {
  pricePerTroyOunce: string;
  pricePerGram: string;
  currency: string;
  quotedAt: string;
  source: string;
  label: string;
};

export type PremiumPlan = "MONTHLY" | "SIX_MONTH" | "YEARLY";
export type PremiumAsset = "ETH" | "SOL" | "BTC" | "POL";
export type PremiumNetwork = "ETHEREUM" | "POLYGON" | "SOLANA" | "BITCOIN";

export type PremiumQuote = {
  quoteId: string;
  plan: PremiumPlan;
  asset: PremiumAsset;
  symbol: string;
  chainId: number | null;
  usdAmount: string;
  minorUnits: string;
  displayAmount: string;
  rateUsd: string;
  treasury: string | null;
  expiresAt: string;
};

export type PremiumAccessState = {
  active: boolean;
  paymentsOpen: boolean;
  plans: { plan: PremiumPlan; label: string; months: number; usdAmount: string }[];
  assets: {
    asset: PremiumAsset;
    symbol: string;
    name: string;
    network: PremiumNetwork;
    networkName: string;
    chainId: number | null;
    treasury: string | null;
    payable: boolean;
    amounts: { plan: PremiumPlan; minorUnits: string; displayAmount: string; rateUsd: string }[];
  }[];
  payment: {
    asset: PremiumAsset;
    symbol: string;
    network: ChainNetwork | null;
    plan: PremiumPlan;
    payer: string;
    treasury: string;
    usdAmount: string;
    minorUnits: string;
    displayAmount: string;
    txHash: string;
    blockNumber: string;
    paidAt: string;
    expiresAt: string;
  } | null;
};

export type GoldPremium = {
  spotPerTroyOunce: string;
  spotPerGram: string;
  offerPerTroyOunce: string;
  offerPerGram: string;
  premiumPerTroyOunce: string;
  premiumPerGram: string;
  premiumPercent: string;
  direction: "PREMIUM" | "DISCOUNT" | "PAR";
  currency: string;
  spotQuotedAt: string;
  offerSource: string;
  label: string;
};

export type PurchaseCalculation = PriceQuote & {
  quantityGrams: string;
  amount: string;
  fee: string;
  total: string;
};

export type LedgerEntry = {
  id: string;
  accountId: string;
  assetType: "GLDX" | "GOLD_GRAM" | "USD";
  debitAmount: string;
  creditAmount: string;
  description: string;
  createdAt: string;
};

export type Transaction = {
  id: string;
  userId: string;
  type: TransactionType;
  status: TransactionStatus;
  quantityGrams: string;
  goldPricePerGram: string;
  goldPricePerTroyOunce: string;
  amount: string;
  currency: string;
  fee: string;
  reference: string;
  createdAt: string;
  updatedAt: string;
  user: PublicUser;
  ledgerEntries: LedgerEntry[];
};

export type TransactionPage = {
  total: number;
  limit: number;
  offset: number;
  transactions: Transaction[];
};

export type PurchaseResult = {
  replayed: boolean;
  disclaimer: string;
  quote: PriceQuote;
  pricing: {
    amount: string;
    fee: string;
    total: string;
    currency: string;
  };
  transaction: Transaction;
  wallet: Wallet;
};

export type WalletHistoryEntry = {
  id: string;
  transactionId: string;
  reference: string;
  transactionType: TransactionType;
  transactionStatus: TransactionStatus;
  assetType: "GLDX" | "GOLD_GRAM" | "USD";
  debitAmount: string;
  creditAmount: string;
  description: string;
  createdAt: string;
};

export type WalletHistoryPage = {
  total: number;
  limit: number;
  offset: number;
  entries: WalletHistoryEntry[];
};

export type KycRecord = {
  id: string;
  userId: string;
  status: KycStatus;
  verificationMethod: "MANUAL_REVIEW" | "SIMULATED_DOCUMENT";
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  disclaimer: string;
};

export type Redemption = {
  id: string;
  userId: string;
  quantityGrams: string;
  redemptionMethod: RedemptionMethod;
  status: RedemptionStatus;
  fee: string;
  reference: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  user: PublicUser;
  disclaimer: string;
};

export type KycReview = KycRecord & { user: PublicUser };

export type ReserveStatus = "UNVERIFIED" | "PENDING" | "VERIFIED" | "DISCREPANCY";

export type GoldReserve = {
  id: string;
  custodianName: string;
  vaultReference: string;
  totalGoldGrams: string;
  allocatedGoldGrams: string;
  availableGoldGrams: string;
  verificationStatus: ReserveStatus;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminDashboard = {
  users: number;
  customers: number;
  approvedKyc: number;
  pendingKyc: number;
  pendingRedemptions: number;
  purchaseVolume: { count: number; amount: string; quantityGrams: string; currency: string };
  verifiedReserves: { totalGoldGrams: string; allocatedGoldGrams: string; availableGoldGrams: string };
  customerGoldGrams: string;
};

export type TokenSupply = {
  token: { symbol: string; name: string; decimals: number; backingUnit: string; definition: string } | null;
  customerHoldingsGrams: string;
  verifiedTotalGrams: string;
  verifiedAllocatedGrams: string;
  verifiedAvailableGrams: string;
  reserveCoverageRatio: string | null;
};

export type AuditEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValues: unknown;
  newValues: unknown;
  ipAddress: string | null;
  createdAt: string;
  actor: PublicUser;
};

export type RedemptionPage = {
  total: number;
  limit: number;
  offset: number;
  redemptions: Redemption[];
};
