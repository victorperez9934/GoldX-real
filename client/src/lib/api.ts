import { demoRequest, isBrowserDemo } from "@/lib/demo";
import type {
  AuthResult,
  KycRecord,
  KycReview,
  KycStatus,
  PriceQuote,
  PremiumAccessState,
  PremiumAsset,
  PremiumPlan,
  PremiumQuote,
  GoldPremium,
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
  ChainAccountView,
  ChainNetwork,
  ChainReconciliation,
  ChainStatus,
  WalletChallenge,
  AdminDashboard,
  AuditEntry,
  GoldReserve,
} from "@/lib/types";

const storageKey = "goldx.session";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

type SessionRecord = { accessToken: string; expiresAt: string };

let memorySession: SessionRecord | null = null;
let readAccessToken: () => string | null = () => memorySession?.accessToken ?? null;
let onUnauthorized = () => {};

export function setAccessTokenReader(reader: () => string | null) {
  readAccessToken = reader;
}

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export function readSession(): SessionRecord | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return memorySession;
    }

    const parsed = JSON.parse(raw) as SessionRecord;
    if (!parsed.accessToken || !parsed.expiresAt || Date.parse(parsed.expiresAt) <= Date.now()) {
      localStorage.removeItem(storageKey);
      memorySession = null;
      return null;
    }

    memorySession = parsed;
    return parsed;
  } catch {
    return memorySession;
  }
}

export function writeSession(session: SessionRecord) {
  memorySession = session;
  localStorage.setItem(storageKey, JSON.stringify(session));
}

export function clearSession() {
  memorySession = null;
  localStorage.removeItem(storageKey);
}

function apiBase() {
  return import.meta.env.VITE_API_URL?.replace(/\/$/, "") ?? "";
}

async function request<T>(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (init.auth) {
    const token = readAccessToken();
    if (!token) {
      throw new ApiError(401, "UNAUTHORIZED", "Authentication is required");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (isBrowserDemo()) {
    return demoRequest<T>(path, { method: init.method, body: init.body, headers, token: readAccessToken() });
  }

  const response = await fetch(`${apiBase()}${path}`, { ...init, headers });
  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;

  if (!response.ok) {
    const code = payload?.error?.code ?? "REQUEST_FAILED";
    const message = payload?.error?.message ?? `Request failed (${response.status})`;
    if (response.status === 401 && init.auth) {
      onUnauthorized();
    }
    throw new ApiError(response.status, code, message);
  }

  return payload as T;
}

function queryString(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const api = {
  login(body: { email: string; password: string }) {
    return request<AuthResult>("/api/auth/login", { method: "POST", body: JSON.stringify(body) });
  },
  register(body: { email: string; password: string; firstName: string; lastName: string }) {
    return request<AuthResult>("/api/auth/register", { method: "POST", body: JSON.stringify(body) });
  },
  logout() {
    return request<void>("/api/auth/logout", { method: "POST", auth: true });
  },
  me() {
    return request<{ user: PublicUser }>("/api/auth/me", { auth: true }).then((result) => result.user);
  },
  profile() {
    return request<{ user: PublicUser }>("/api/users/profile", { auth: true }).then((result) => result.user);
  },
  updateProfile(body: { firstName: string; lastName: string }) {
    return request<{ user: PublicUser }>("/api/users/profile", {
      method: "PUT",
      auth: true,
      body: JSON.stringify(body),
    }).then((result) => result.user);
  },
  wallet() {
    return request<{ wallet: Wallet }>("/api/wallet", { auth: true }).then((result) => result.wallet);
  },
  walletHistory(limit: number, offset: number) {
    return request<WalletHistoryPage>(`/api/wallet/history${queryString({ limit, offset })}`, { auth: true });
  },
  kyc() {
    return request<{ kyc: KycRecord }>("/api/kyc/status", { auth: true }).then((result) => result.kyc);
  },
  submitKyc() {
    return request<{ kyc: KycRecord }>("/api/kyc/submit", {
      method: "POST",
      auth: true,
      body: JSON.stringify({ verificationMethod: "SIMULATED_DOCUMENT" }),
    }).then((result) => result.kyc);
  },
  price() {
    return request<PriceQuote>("/api/gold/price");
  },
  onlinePrice() {
    return request<PriceQuote>("/api/gold/price/online");
  },
  premium() {
    return request<GoldPremium>("/api/gold/premium");
  },
  premiumAccess() {
    return request<PremiumAccessState>("/api/premium-access", { auth: true });
  },
  createPremiumQuote(body: { plan: PremiumPlan; asset: PremiumAsset }) {
    return request<PremiumQuote>("/api/premium-access/quotes", {
      method: "POST",
      auth: true,
      body: JSON.stringify(body),
    });
  },
  confirmPremiumPayment(body: { quoteId: string; txHash: string }) {
    return request<{ active: boolean; payment: PremiumAccessState["payment"] }>("/api/premium-access/payments", {
      method: "POST",
      auth: true,
      body: JSON.stringify(body),
    });
  },
  priceHistory(limit = 100) {
    return request<{ prices: PriceQuote[] }>(`/api/gold/price/history${queryString({ limit })}`).then(
      (result) => result.prices,
    );
  },
  calculate(quantityGrams: string) {
    return request<PurchaseCalculation>(`/api/gold/calculate${queryString({ quantityGrams })}`);
  },
  purchase(quantityGrams: string, idempotencyKey: string) {
    return request<PurchaseResult>("/api/gold/purchase", {
      method: "POST",
      auth: true,
      body: JSON.stringify({ quantityGrams }),
      headers: { "Idempotency-Key": idempotencyKey },
    });
  },
  transactions(input: { limit: number; offset: number; type?: TransactionType | ""; status?: TransactionStatus | "" }) {
    return request<TransactionPage>(
      `/api/transactions${queryString({
        limit: input.limit,
        offset: input.offset,
        type: input.type || undefined,
        status: input.status || undefined,
      })}`,
      { auth: true },
    );
  },
  transaction(id: string) {
    return request<{ transaction: Transaction }>(`/api/transactions/${encodeURIComponent(id)}`, { auth: true }).then(
      (result) => result.transaction,
    );
  },
  redeem(body: { quantityGrams: string; redemptionMethod: RedemptionMethod }) {
    return request<{ redemption: Redemption }>("/api/gold/redeem", {
      method: "POST",
      auth: true,
      body: JSON.stringify(body),
    }).then((result) => result.redemption);
  },
  redemptions(limit: number, offset: number) {
    return request<RedemptionPage>(`/api/gold/redemptions${queryString({ limit, offset })}`, { auth: true });
  },
  adminDashboard() {
    return request<AdminDashboard>("/api/admin/dashboard", { auth: true });
  },
  adminUsers(limit: number, offset: number) {
    return request<{ total: number; limit: number; offset: number; users: PublicUser[] }>(
      `/api/admin/users${queryString({ limit, offset })}`,
      { auth: true },
    );
  },
  adminKyc(status: KycStatus | "", limit: number, offset: number) {
    return request<{ total: number; limit: number; offset: number; records: KycReview[] }>(
      `/api/admin/kyc${queryString({ status: status || undefined, limit, offset })}`,
      { auth: true },
    );
  },
  approveKyc(id: string) {
    return request<{ kyc: KycReview }>(`/api/admin/kyc/${encodeURIComponent(id)}/approve`, {
      method: "PATCH",
      auth: true,
    }).then((result) => result.kyc);
  },
  rejectKyc(id: string, rejectionReason: string) {
    return request<{ kyc: KycReview }>(`/api/admin/kyc/${encodeURIComponent(id)}/reject`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify({ rejectionReason }),
    }).then((result) => result.kyc);
  },
  adminReserves() {
    return request<{ reserves: GoldReserve[] }>("/api/admin/reserves", { auth: true }).then((result) => result.reserves);
  },
  createReserve(body: {
    custodianName: string;
    vaultReference: string;
    totalGoldGrams: string;
    verificationStatus: ReserveStatus;
  }) {
    return request<{ reserve: GoldReserve }>("/api/admin/reserves", {
      method: "POST",
      auth: true,
      body: JSON.stringify(body),
    }).then((result) => result.reserve);
  },
  adminSupply() {
    return request<TokenSupply>("/api/admin/supply", { auth: true });
  },
  adminTransactions(input: { limit: number; offset: number; type?: TransactionType | ""; status?: TransactionStatus | "" }) {
    return request<TransactionPage>(
      `/api/admin/transactions${queryString({
        limit: input.limit,
        offset: input.offset,
        type: input.type || undefined,
        status: input.status || undefined,
      })}`,
      { auth: true },
    );
  },
  adminRedemptions(status: RedemptionStatus | "", limit: number, offset: number) {
    return request<RedemptionPage>(
      `/api/admin/redemptions${queryString({ status: status || undefined, limit, offset })}`,
      { auth: true },
    );
  },
  approveRedemption(id: string, reviewNote: string) {
    return request<{ redemption: Redemption }>(`/api/admin/redemptions/${encodeURIComponent(id)}/approve`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify({ reviewNote }),
    }).then((result) => result.redemption);
  },
  rejectRedemption(id: string, reviewNote: string) {
    return request<{ redemption: Redemption }>(`/api/admin/redemptions/${encodeURIComponent(id)}/reject`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify({ reviewNote }),
    }).then((result) => result.redemption);
  },
  chainStatus() {
    return request<ChainStatus>("/api/blockchain/status");
  },
  chainAccount(network: ChainNetwork) {
    return request<ChainAccountView>(`/api/blockchain/account?network=${network}`, { auth: true });
  },
  chainChallenge(body: { network: ChainNetwork; address: string }) {
    return request<WalletChallenge>("/api/blockchain/connect/challenge", {
      method: "POST",
      auth: true,
      body: JSON.stringify(body),
    });
  },
  chainVerify(body: { challengeId: string; signature: string }) {
    return request<ChainAccountView>("/api/blockchain/connect/verify", {
      method: "POST",
      auth: true,
      body: JSON.stringify(body),
    });
  },
  chainDisconnect(network: ChainNetwork) {
    return request<ChainAccountView>("/api/blockchain/connect/disconnect", {
      method: "POST",
      auth: true,
      body: JSON.stringify({ network }),
    });
  },
  saveChainAccount(body: { network: ChainNetwork; address: string }) {
    return request<ChainAccountView>("/api/blockchain/account", {
      method: "PUT",
      auth: true,
      body: JSON.stringify(body),
    });
  },
  chainReconciliation() {
    return request<ChainReconciliation>("/api/blockchain/reconciliation", { auth: true });
  },
  adminAudit(limit: number, offset: number) {
    return request<{ total: number; limit: number; offset: number; auditLogs: AuditEntry[] }>(
      `/api/admin/audit-logs${queryString({ limit, offset })}`,
      { auth: true },
    );
  },
};
