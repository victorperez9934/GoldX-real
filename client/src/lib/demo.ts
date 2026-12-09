import { accountForNetwork, clearConnectedWallet, saveConnectedWallet } from "@/lib/chainLink";
import { addDecimal, compareDecimal, multiplyDecimal, subtractDecimal } from "@/lib/decimal";
import type {
  AdminDashboard,
  AuditEntry,
  AuthResult,
  ChainAccountView,
  ChainNetwork,
  ChainReconciliation,
  ChainStatus,
  GoldPremium,
  GoldReserve,
  KycRecord,
  KycReview,
  KycStatus,
  PremiumAccessState,
  PremiumAsset,
  PremiumPlan,
  PremiumQuote,
  PriceQuote,
  PublicUser,
  PurchaseCalculation,
  PurchaseResult,
  Redemption,
  RedemptionMethod,
  RedemptionPage,
  RedemptionStatus,
  ReserveStatus,
  TokenSupply,
  Transaction,
  TransactionPage,
  TransactionStatus,
  TransactionType,
  Wallet,
  WalletHistoryPage,
} from "@/lib/types";
import { ApiError } from "@/lib/api";

const storageKey = "goldx.demo";
const gramPrice = "85.20";
const ouncePrice = "2650.00";

type DemoUser = PublicUser & { password: string };

type DemoState = {
  users: DemoUser[];
  sessions: Record<string, string>;
  wallets: Record<string, Wallet>;
  kyc: Record<string, KycRecord>;
  transactions: Transaction[];
  redemptions: Redemption[];
  idempotency: Record<string, string>;
  reserves: GoldReserve[];
};

export function isBrowserDemo() {
  return true;
}

function nowIso() {
  return new Date().toISOString();
}

function id(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function publicUser(user: DemoUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function emptyAccount(): ChainAccountView {
  return {
    account: null,
    onChainBalanceGrams: null,
    onChainBalanceStatus: "NOT_OBSERVED",
    disclaimer: "The connected address stays in this browser.",
  };
}

function quote(at = nowIso()): PriceQuote {
  return {
    pricePerTroyOunce: ouncePrice,
    pricePerGram: gramPrice,
    currency: "USD",
    quotedAt: at,
    source: "demo",
    label: "Demo gram price",
  };
}

function premiumOffer(): GoldPremium {
  return {
    spotPerTroyOunce: ouncePrice,
    spotPerGram: gramPrice,
    offerPerTroyOunce: ouncePrice,
    offerPerGram: gramPrice,
    premiumPerTroyOunce: "0.00",
    premiumPerGram: "0.00",
    premiumPercent: "0.00",
    direction: "PAR",
    currency: "USD",
    spotQuotedAt: nowIso(),
    offerSource: "demo",
    label: "Demo price",
  };
}

function premiumAccess(): PremiumAccessState {
  const plans: PremiumAccessState["plans"] = [
    { plan: "MONTHLY", label: "Monthly", months: 1, usdAmount: "10.00" },
    { plan: "SIX_MONTH", label: "6 monthly", months: 6, usdAmount: "60.00" },
    { plan: "YEARLY", label: "Yearly", months: 12, usdAmount: "120.00" },
  ];
  const amounts = plans.map((plan) => ({
    plan: plan.plan,
    minorUnits: "0",
    displayAmount: "0.000000",
    rateUsd: ouncePrice,
  }));

  return {
    active: true,
    paymentsOpen: false,
    plans,
    assets: [
      { asset: "ETH", symbol: "ETH", name: "Ether", network: "ETHEREUM", networkName: "Ethereum", chainId: 1, treasury: null, payable: false, amounts },
      { asset: "POL", symbol: "POL", name: "POL", network: "POLYGON", networkName: "Polygon", chainId: 137, treasury: null, payable: false, amounts },
      { asset: "SOL", symbol: "SOL", name: "Solana", network: "SOLANA", networkName: "Solana", chainId: null, treasury: null, payable: false, amounts },
      { asset: "BTC", symbol: "BTC", name: "Bitcoin", network: "BITCOIN", networkName: "Bitcoin", chainId: null, treasury: null, payable: false, amounts },
    ],
    payment: null,
  };
}

function chainStatus(): ChainStatus {
  return {
    mode: "disabled",
    standard: "ERC-20",
    symbol: "GLDX",
    decimals: 18,
    network: null,
    tokenAddress: null,
    rpcConfigured: false,
    rpcUsed: false,
    disclaimer: "This temporary deployment keeps data in the browser.",
  };
}

function seed(): DemoState {
  const createdAt = "2026-12-01T00:00:00.000Z";
  const customer: DemoUser = {
    id: "demo_customer",
    email: "customer@goldx.local",
    password: "GoldX-customer-1",
    firstName: "Avery",
    lastName: "Cole",
    role: "CUSTOMER",
    status: "ACTIVE",
    createdAt,
    updatedAt: createdAt,
  };
  const admin: DemoUser = {
    id: "demo_admin",
    email: "admin@goldx.local",
    password: "GoldX-admin-1",
    firstName: "GoldX",
    lastName: "Admin",
    role: "ADMIN",
    status: "ACTIVE",
    createdAt,
    updatedAt: createdAt,
  };
  const wallet: Wallet = {
    id: "demo_wallet_customer",
    address: "gldx:demo_customer",
    addressType: "internal-ledger",
    goldBalance: "10",
    lockedGold: "0",
    availableGold: "10",
    paymentBalance: "1000.00",
    currency: "USD",
    updatedAt: createdAt,
  };
  const user = publicUser(customer);
  const transaction: Transaction = {
    id: "demo_tx_purchase",
    userId: customer.id,
    type: "PURCHASE",
    status: "COMPLETED",
    quantityGrams: "10",
    goldPricePerGram: gramPrice,
    goldPricePerTroyOunce: ouncePrice,
    amount: "852.00",
    currency: "USD",
    fee: "8.52",
    reference: "DEMO-PURCHASE-1",
    createdAt,
    updatedAt: createdAt,
    user,
    ledgerEntries: [
      {
        id: "demo_ledger_gold",
        accountId: wallet.id,
        assetType: "GLDX",
        debitAmount: "0",
        creditAmount: "10",
        description: "Demo gold credit",
        createdAt,
      },
    ],
  };

  return {
    users: [customer, admin],
    sessions: {},
    wallets: { [customer.id]: wallet },
    kyc: {
      [customer.id]: {
        id: "demo_kyc_customer",
        userId: customer.id,
        status: "APPROVED",
        verificationMethod: "SIMULATED_DOCUMENT",
        reviewedBy: admin.id,
        reviewedAt: createdAt,
        rejectionReason: null,
        submittedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
        disclaimer: "Simulated review stored in this browser.",
      },
    },
    transactions: [transaction],
    redemptions: [],
    idempotency: {},
    reserves: [
      {
        id: "demo_reserve",
        custodianName: "Demo vault",
        vaultReference: "DEMO-VAULT",
        totalGoldGrams: "1000",
        allocatedGoldGrams: "10",
        availableGoldGrams: "990",
        verificationStatus: "VERIFIED",
        lastVerifiedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      },
    ],
  };
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      const initial = seed();
      localStorage.setItem(storageKey, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw) as DemoState;
  } catch {
    return seed();
  }
}

function save(state: DemoState) {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function currentUser(state: DemoState, token: string | null) {
  const userId = token ? state.sessions[token] : undefined;
  const user = state.users.find((item) => item.id === userId);
  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "Authentication is required");
  }
  return user;
}

function walletFor(state: DemoState, userId: string) {
  const wallet = state.wallets[userId];
  if (!wallet) {
    throw new ApiError(404, "WALLET_NOT_FOUND", "No wallet was found for this account");
  }
  return wallet;
}

function calculation(quantityGrams: string): PurchaseCalculation {
  const amount = multiplyDecimal(quantityGrams, gramPrice, 2) ?? "0.00";
  const fee = multiplyDecimal(amount, "0.01", 2) ?? "0.00";
  const total = addDecimal(amount, fee) ?? amount;
  return { ...quote(), quantityGrams, amount, fee, total };
}

function page<T>(items: T[], limit: number, offset: number) {
  return { total: items.length, limit, offset, items: items.slice(offset, offset + limit) };
}

function authResult(state: DemoState, user: DemoUser): AuthResult {
  const accessToken = id("demo");
  state.sessions[accessToken] = user.id;
  save(state);
  return {
    accessToken,
    tokenType: "Bearer",
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    user: publicUser(user),
  };
}

function createCustomer(state: DemoState, input: { email: string; password: string; firstName: string; lastName: string }) {
  const email = input.email.trim().toLowerCase();
  if (state.users.some((user) => user.email.toLowerCase() === email)) {
    throw new ApiError(409, "EMAIL_IN_USE", "An account with this email already exists");
  }
  const createdAt = nowIso();
  const user: DemoUser = {
    id: id("user"),
    email,
    password: input.password,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    role: "CUSTOMER",
    status: "ACTIVE",
    createdAt,
    updatedAt: createdAt,
  };
  state.users.push(user);
  state.wallets[user.id] = {
    id: id("wallet"),
    address: `gldx:${user.id}`,
    addressType: "internal-ledger",
    goldBalance: "0",
    lockedGold: "0",
    availableGold: "0",
    paymentBalance: "1000.00",
    currency: "USD",
    updatedAt: createdAt,
  };
  state.kyc[user.id] = {
    id: id("kyc"),
    userId: user.id,
    status: "APPROVED",
    verificationMethod: "SIMULATED_DOCUMENT",
    reviewedBy: null,
    reviewedAt: createdAt,
    rejectionReason: null,
    submittedAt: createdAt,
    createdAt,
    updatedAt: createdAt,
    disclaimer: "Simulated review stored in this browser.",
  };
  return user;
}

function purchase(state: DemoState, user: DemoUser, quantityGrams: string, idempotencyKey: string): PurchaseResult {
  const existingId = state.idempotency[idempotencyKey];
  const existing = existingId ? state.transactions.find((item) => item.id === existingId) : undefined;
  const wallet = walletFor(state, user.id);
  const pricing = calculation(quantityGrams);

  if (existing) {
    return {
      replayed: true,
      disclaimer: "This purchase was already saved in this browser.",
      quote: quote(existing.createdAt),
      pricing: { amount: existing.amount, fee: existing.fee, total: addDecimal(existing.amount, existing.fee) ?? existing.amount, currency: "USD" },
      transaction: existing,
      wallet,
    };
  }

  if (compareDecimal(wallet.paymentBalance, pricing.total) === -1) {
    throw new ApiError(409, "INSUFFICIENT_PAYMENT", "The demo payment balance is too small for this purchase.");
  }

  const createdAt = nowIso();
  wallet.paymentBalance = subtractDecimal(wallet.paymentBalance, pricing.total) ?? wallet.paymentBalance;
  wallet.goldBalance = addDecimal(wallet.goldBalance, quantityGrams) ?? wallet.goldBalance;
  wallet.availableGold = addDecimal(wallet.availableGold, quantityGrams) ?? wallet.availableGold;
  wallet.updatedAt = createdAt;
  const transaction: Transaction = {
    id: id("tx"),
    userId: user.id,
    type: "PURCHASE",
    status: "COMPLETED",
    quantityGrams,
    goldPricePerGram: gramPrice,
    goldPricePerTroyOunce: ouncePrice,
    amount: pricing.amount,
    currency: "USD",
    fee: pricing.fee,
    reference: `DEMO-${state.transactions.length + 1}`,
    createdAt,
    updatedAt: createdAt,
    user: publicUser(user),
    ledgerEntries: [
      {
        id: id("ledger"),
        accountId: wallet.id,
        assetType: "GLDX",
        debitAmount: "0",
        creditAmount: quantityGrams,
        description: "Demo gold purchase",
        createdAt,
      },
    ],
  };
  state.transactions.unshift(transaction);
  state.idempotency[idempotencyKey] = transaction.id;
  save(state);
  return {
    replayed: false,
    disclaimer: "Saved in this browser. No database is used.",
    quote: quote(createdAt),
    pricing: { amount: pricing.amount, fee: pricing.fee, total: pricing.total, currency: "USD" },
    transaction,
    wallet,
  };
}

function history(transactions: Transaction[]): WalletHistoryPage["entries"] {
  return transactions.flatMap((transaction) =>
    transaction.ledgerEntries.map((entry) => ({
      id: entry.id,
      transactionId: transaction.id,
      reference: transaction.reference,
      transactionType: transaction.type,
      transactionStatus: transaction.status,
      assetType: entry.assetType,
      debitAmount: entry.debitAmount,
      creditAmount: entry.creditAmount,
      description: entry.description,
      createdAt: entry.createdAt,
    })),
  );
}

function dashboard(state: DemoState): AdminDashboard {
  const customers = state.users.filter((user) => user.role === "CUSTOMER");
  const purchases = state.transactions.filter((item) => item.type === "PURCHASE" && item.status === "COMPLETED");
  const reserve = state.reserves[0];
  return {
    users: state.users.length,
    customers: customers.length,
    approvedKyc: Object.values(state.kyc).filter((item) => item.status === "APPROVED").length,
    pendingKyc: Object.values(state.kyc).filter((item) => item.status === "PENDING").length,
    pendingRedemptions: state.redemptions.filter((item) => item.status === "REQUESTED").length,
    purchaseVolume: {
      count: purchases.length,
      amount: purchases.reduce((sum, item) => addDecimal(sum, item.amount) ?? sum, "0.00"),
      quantityGrams: purchases.reduce((sum, item) => addDecimal(sum, item.quantityGrams) ?? sum, "0"),
      currency: "USD",
    },
    verifiedReserves: {
      totalGoldGrams: reserve?.totalGoldGrams ?? "0",
      allocatedGoldGrams: reserve?.allocatedGoldGrams ?? "0",
      availableGoldGrams: reserve?.availableGoldGrams ?? "0",
    },
    customerGoldGrams: customers.reduce((sum, user) => addDecimal(sum, state.wallets[user.id]?.goldBalance ?? "0") ?? sum, "0"),
  };
}

function supply(state: DemoState): TokenSupply {
  const reserve = state.reserves[0];
  return {
    token: { symbol: "GLDX", name: "GoldX Gold Token", decimals: 18, backingUnit: "GRAM", definition: "1 GLDX = 1 gram" },
    customerHoldingsGrams: dashboard(state).customerGoldGrams,
    verifiedTotalGrams: reserve?.totalGoldGrams ?? "0",
    verifiedAllocatedGrams: reserve?.allocatedGoldGrams ?? "0",
    verifiedAvailableGrams: reserve?.availableGoldGrams ?? "0",
    reserveCoverageRatio: "1",
  };
}

export function demoRequest<T>(path: string, init: { method?: string; body?: BodyInit | null; headers?: Headers; token?: string | null } = {}): T {
  const url = new URL(path, "https://goldx.demo");
  const method = (init.method ?? "GET").toUpperCase();
  const pathname = url.pathname;
  const state = load();
  const body = typeof init.body === "string" && init.body.length > 0 ? (JSON.parse(init.body) as Record<string, string>) : {};
  const limit = Number(url.searchParams.get("limit") ?? 20);
  const offset = Number(url.searchParams.get("offset") ?? 0);

  if (pathname === "/api/auth/login" && method === "POST") {
    const user = state.users.find((item) => item.email.toLowerCase() === String(body.email ?? "").toLowerCase());
    if (!user || user.password !== body.password) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "The email or password is incorrect");
    }
    return authResult(state, user) as T;
  }

  if (pathname === "/api/auth/register" && method === "POST") {
    return authResult(state, createCustomer(state, body as { email: string; password: string; firstName: string; lastName: string })) as T;
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    if (init.token) {
      delete state.sessions[init.token];
      save(state);
    }
    return undefined as T;
  }

  if (pathname === "/api/gold/price" && method === "GET") {
    return quote() as T;
  }

  if (pathname === "/api/gold/price/online" && method === "GET") {
    return quote() as T;
  }

  if (pathname === "/api/gold/price/history" && method === "GET") {
    const prices = Array.from({ length: Math.min(limit, 30) }, (_, index) => {
      const at = new Date(Date.now() - (29 - index) * 24 * 60 * 60 * 1000).toISOString();
      return quote(at);
    });
    return { prices } as T;
  }

  if (pathname === "/api/gold/premium" && method === "GET") {
    return premiumOffer() as T;
  }

  if (pathname === "/api/gold/calculate" && method === "GET") {
    return calculation(url.searchParams.get("quantityGrams") ?? "0") as T;
  }

  if (pathname === "/api/blockchain/status" && method === "GET") {
    return chainStatus() as T;
  }

  const user = currentUser(state, init.token ?? null);
  const viewer = publicUser(user);

  if (pathname === "/api/auth/me" || pathname === "/api/users/profile") {
    if (method === "PUT") {
      user.firstName = String(body.firstName ?? user.firstName);
      user.lastName = String(body.lastName ?? user.lastName);
      user.updatedAt = nowIso();
      save(state);
    }
    return { user: publicUser(user) } as T;
  }

  if (pathname === "/api/wallet" && method === "GET") {
    return { wallet: walletFor(state, user.id) } as T;
  }

  if (pathname === "/api/wallet/history" && method === "GET") {
    const entries = history(state.transactions.filter((item) => item.userId === user.id));
    const sliced = page(entries, limit, offset);
    return { total: sliced.total, limit, offset, entries: sliced.items } as WalletHistoryPage as T;
  }

  if (pathname === "/api/kyc/status" && method === "GET") {
    return { kyc: state.kyc[user.id] } as T;
  }

  if (pathname === "/api/kyc/submit" && method === "POST") {
    const record = state.kyc[user.id];
    if (record) {
      record.status = "PENDING";
      record.submittedAt = nowIso();
      record.updatedAt = record.submittedAt;
      save(state);
    }
    return { kyc: state.kyc[user.id] } as T;
  }

  if (pathname === "/api/premium-access" && method === "GET") {
    return premiumAccess() as T;
  }

  if (pathname === "/api/premium-access/quotes" && method === "POST") {
    const plan = (body.plan ?? "MONTHLY") as PremiumPlan;
    const asset = (body.asset ?? "ETH") as PremiumAsset;
    const result: PremiumQuote = {
      quoteId: id("quote"),
      plan,
      asset,
      symbol: asset,
      chainId: asset === "ETH" ? 1 : asset === "POL" ? 137 : null,
      usdAmount: plan === "YEARLY" ? "120.00" : plan === "SIX_MONTH" ? "60.00" : "10.00",
      minorUnits: "0",
      displayAmount: "0.000000",
      rateUsd: ouncePrice,
      treasury: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    };
    return result as T;
  }

  if (pathname === "/api/premium-access/payments" && method === "POST") {
    return { active: true, payment: premiumAccess().payment } as T;
  }

  if (pathname === "/api/gold/purchase" && method === "POST") {
    const key = init.headers?.get("Idempotency-Key") || id("idem");
    return purchase(state, user, String(body.quantityGrams ?? "0"), key) as T;
  }

  if (pathname === "/api/transactions" && method === "GET") {
    return transactionPage(state.transactions.filter((item) => item.userId === user.id), url, limit, offset) as T;
  }

  if (pathname.startsWith("/api/transactions/") && method === "GET") {
    const transaction = state.transactions.find((item) => item.id === decodeURIComponent(pathname.split("/").pop() ?? ""));
    if (!transaction || transaction.userId !== user.id) {
      throw new ApiError(404, "TRANSACTION_NOT_FOUND", "Transaction not found");
    }
    return { transaction } as T;
  }

  if (pathname === "/api/gold/redeem" && method === "POST") {
    const wallet = walletFor(state, user.id);
    const quantityGrams = String(body.quantityGrams ?? "0");
    if (compareDecimal(wallet.availableGold, quantityGrams) === -1) {
      throw new ApiError(409, "INSUFFICIENT_GOLD", "Not enough available gold for this redemption.");
    }
    const createdAt = nowIso();
    wallet.availableGold = subtractDecimal(wallet.availableGold, quantityGrams) ?? wallet.availableGold;
    wallet.lockedGold = addDecimal(wallet.lockedGold, quantityGrams) ?? wallet.lockedGold;
    wallet.updatedAt = createdAt;
    const redemption: Redemption = {
      id: id("redeem"),
      userId: user.id,
      quantityGrams,
      redemptionMethod: (body.redemptionMethod as RedemptionMethod) ?? "VAULT_PICKUP",
      status: "REQUESTED",
      fee: "0.00",
      reference: `DEMO-RDM-${state.redemptions.length + 1}`,
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt,
      updatedAt: createdAt,
      user: viewer,
      disclaimer: "Saved in this browser.",
    };
    state.redemptions.unshift(redemption);
    save(state);
    return { redemption } as T;
  }

  if (pathname === "/api/gold/redemptions" && method === "GET") {
    const own = state.redemptions.filter((item) => item.userId === user.id);
    const sliced = page(own, limit, offset);
    return { total: sliced.total, limit, offset, redemptions: sliced.items } as RedemptionPage as T;
  }

  if (pathname === "/api/blockchain/account" && method === "GET") {
    return accountForNetwork((url.searchParams.get("network") ?? "ETHEREUM") as ChainNetwork) as T;
  }

  if (pathname === "/api/blockchain/account" && method === "PUT") {
    return saveConnectedWallet(body.network as ChainNetwork, body.address) as T;
  }

  if (pathname === "/api/blockchain/connect/disconnect" && method === "POST") {
    clearConnectedWallet();
    return emptyAccount() as T;
  }

  if (pathname === "/api/blockchain/reconciliation" && method === "GET") {
    const report: ChainReconciliation = {
      ...chainStatus(),
      ledgerOutstandingGrams: walletFor(state, user.id).goldBalance,
      onChainSupplyGrams: null,
      onChainSupplyStatus: "NOT_OBSERVED",
      differenceGrams: null,
      disclaimer: "On-chain supply is not observed in this temporary deployment.",
    };
    return report as T;
  }

  if (pathname === "/api/admin/dashboard" && method === "GET") {
    return dashboard(state) as T;
  }

  if (pathname === "/api/admin/users" && method === "GET") {
    const sliced = page(state.users.map(publicUser), limit, offset);
    return { total: sliced.total, limit, offset, users: sliced.items } as T;
  }

  if (pathname === "/api/admin/kyc" && method === "GET") {
    const status = url.searchParams.get("status") as KycStatus | null;
    const records: KycReview[] = Object.values(state.kyc)
      .filter((item) => !status || item.status === status)
      .map((item) => ({ ...item, user: publicUser(state.users.find((entry) => entry.id === item.userId) ?? user) }));
    const sliced = page(records, limit, offset);
    return { total: sliced.total, limit, offset, records: sliced.items } as T;
  }

  if (pathname === "/api/admin/reserves" && method === "GET") {
    return { reserves: state.reserves } as T;
  }

  if (pathname === "/api/admin/reserves" && method === "POST") {
    const createdAt = nowIso();
    const reserve: GoldReserve = {
      id: id("reserve"),
      custodianName: body.custodianName,
      vaultReference: body.vaultReference,
      totalGoldGrams: body.totalGoldGrams,
      allocatedGoldGrams: "0",
      availableGoldGrams: body.totalGoldGrams,
      verificationStatus: (body.verificationStatus as ReserveStatus) ?? "UNVERIFIED",
      lastVerifiedAt: null,
      createdAt,
      updatedAt: createdAt,
    };
    state.reserves.unshift(reserve);
    save(state);
    return { reserve } as T;
  }

  if (pathname === "/api/admin/supply" && method === "GET") {
    return supply(state) as T;
  }

  if (pathname === "/api/admin/transactions" && method === "GET") {
    return transactionPage(state.transactions, url, limit, offset) as T;
  }

  if (pathname === "/api/admin/redemptions" && method === "GET") {
    const status = url.searchParams.get("status") as RedemptionStatus | null;
    const records = state.redemptions.filter((item) => !status || item.status === status);
    const sliced = page(records, limit, offset);
    return { total: sliced.total, limit, offset, redemptions: sliced.items } as T;
  }

  if (pathname === "/api/admin/audit-logs" && method === "GET") {
    const logs: AuditEntry[] = [];
    const sliced = page(logs, limit, offset);
    return { total: sliced.total, limit, offset, auditLogs: sliced.items } as T;
  }

  const kycAction = pathname.match(/^\/api\/admin\/kyc\/([^/]+)\/(approve|reject)$/);
  if (kycAction && method === "PATCH") {
    const record = Object.values(state.kyc).find((item) => item.id === decodeURIComponent(kycAction[1]));
    if (!record) {
      throw new ApiError(404, "KYC_NOT_FOUND", "KYC record not found");
    }
    record.status = kycAction[2] === "approve" ? "APPROVED" : "REJECTED";
    record.rejectionReason = kycAction[2] === "reject" ? body.rejectionReason : null;
    record.reviewedAt = nowIso();
    record.updatedAt = record.reviewedAt;
    save(state);
    return { kyc: { ...record, user: viewer } } as T;
  }

  const redemptionAction = pathname.match(/^\/api\/admin\/redemptions\/([^/]+)\/(approve|reject)$/);
  if (redemptionAction && method === "PATCH") {
    const redemption = state.redemptions.find((item) => item.id === decodeURIComponent(redemptionAction[1]));
    if (!redemption) {
      throw new ApiError(404, "REDEMPTION_NOT_FOUND", "Redemption not found");
    }
    redemption.status = redemptionAction[2] === "approve" ? "APPROVED" : "REJECTED";
    redemption.reviewNote = body.reviewNote ?? null;
    redemption.reviewedAt = nowIso();
    redemption.updatedAt = redemption.reviewedAt;
    save(state);
    return { redemption } as T;
  }

  throw new ApiError(404, "NOT_FOUND", "This temporary deployment does not include that request");
}

function transactionPage(transactions: Transaction[], url: URL, limit: number, offset: number): TransactionPage {
  const type = url.searchParams.get("type") as TransactionType | null;
  const status = url.searchParams.get("status") as TransactionStatus | null;
  const filtered = transactions.filter((item) => (!type || item.type === type) && (!status || item.status === status));
  const sliced = page(filtered, limit, offset);
  return { total: sliced.total, limit, offset, transactions: sliced.items };
}
