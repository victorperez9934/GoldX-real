import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import type { Server } from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import bcrypt from "bcrypt";
import EmbeddedPostgres from "embedded-postgres";
import { Wallet } from "ethers";
import jwt from "jsonwebtoken";

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const repoDir = path.resolve(serverDir, "..");
const databaseDir = path.join(serverDir, ".pg-test");
const port = 54329;
const appDatabase = "goldx_itest";
const seedDatabase = "goldx_seed";
const appDatabaseUrl = `postgresql://goldx:goldx@127.0.0.1:${port}/${appDatabase}?schema=public`;
const seedDatabaseUrl = `postgresql://goldx:goldx@127.0.0.1:${port}/${seedDatabase}?schema=public`;

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = appDatabaseUrl;
process.env.JWT_SECRET = "integration-test-secret";
process.env.JWT_EXPIRES_IN = "1h";
process.env.BCRYPT_SALT_ROUNDS = "8";
process.env.GOLD_PRICE_PROVIDER = "mock";
process.env.MOCK_GOLD_USD_PER_TROY_OUNCE = "3110.34768";
process.env.PURCHASE_FEE_BPS = "100";
process.env.CLIENT_ORIGIN = "http://localhost:5173";

type Json = Record<string, unknown>;

type ApiResult = {
  status: number;
  json: Json | null;
  text: string;
  headers: Headers;
};

let postgres: EmbeddedPostgres;
let httpServer: Server;
let baseUrl = "";
let prisma: import("@prisma/client").PrismaClient;
let customerToken = "";
let customerId = "";
let adminToken = "";
let adminKycId = "";
let operatorToken = "";

function prismaBin() {
  return path.join(repoDir, "node_modules/.bin/prisma");
}

function tsxBin() {
  return path.join(repoDir, "node_modules/.bin/tsx");
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd: serverDir, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${path.basename(command)} ${args.join(" ")} exited ${code}`));
    });
  });
}

async function api(method: string, urlPath: string, options?: { token?: string; body?: unknown; idempotencyKey?: string; cookie?: string; rawBody?: string }): Promise<ApiResult> {
  const headers: Record<string, string> = {};

  if (options?.body !== undefined || options?.rawBody !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  if (options?.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  if (options?.cookie) {
    headers.Cookie = options.cookie;
  }

  const response = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: options?.rawBody ?? (options?.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
  const text = await response.text();
  return {
    status: response.status,
    text,
    json: text ? (JSON.parse(text) as Json) : null,
    headers: response.headers,
  };
}

function errorCode(result: ApiResult) {
  const error = result.json?.error as { code?: string } | undefined;
  return error?.code;
}

describe("system integration", { concurrency: false }, () => {
  before(async () => {
    await fs.rm(databaseDir, { recursive: true, force: true });
    postgres = new EmbeddedPostgres({
      databaseDir,
      user: "goldx",
      password: "goldx",
      port,
      persistent: false,
      autoRehydrateSymlinks: true,
      onLog: () => undefined,
      onError: () => undefined,
    });
    await postgres.initialise();
    await postgres.start();
    await postgres.createDatabase(appDatabase);
    await postgres.createDatabase(seedDatabase);
    await run(prismaBin(), ["migrate", "deploy"], { ...process.env, DATABASE_URL: appDatabaseUrl });
    await run(prismaBin(), ["migrate", "deploy"], { ...process.env, DATABASE_URL: seedDatabaseUrl });

    const loaded = await import("../app.js");
    const db = await import("../lib/prisma.js");
    prisma = db.prisma;
    httpServer = loaded.app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => httpServer.once("listening", () => resolve()));
    const address = httpServer.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not bind a TCP port");
    }

    baseUrl = `http://127.0.0.1:${address.port}`;

    const adminPassword = await bcrypt.hash("GoldX-admin-1", 8);
    const operatorPassword = await bcrypt.hash("GoldX-operator-1", 8);
    const admin = await prisma.user.create({
      data: {
        email: "admin@itest.local",
        passwordHash: adminPassword,
        firstName: "Integration",
        lastName: "Admin",
        role: "ADMIN",
        status: "ACTIVE",
      },
    });
    const adminKyc = await prisma.kyc.create({
      data: {
        userId: admin.id,
        status: "PENDING",
        verificationMethod: "MANUAL_REVIEW",
        submittedAt: new Date(),
      },
    });
    adminKycId = adminKyc.id;
    await prisma.user.create({
      data: {
        email: "issuance@itest.local",
        passwordHash: adminPassword,
        firstName: "Issuance",
        lastName: "Account",
        role: "OPERATOR",
        status: "ACTIVE",
        wallet: {
          create: {
            address: "gldx:issuance",
            goldBalance: "0",
            paymentBalance: "0.00",
            currency: "USD",
          },
        },
      },
    });
    await prisma.user.create({
      data: {
        email: "operator@itest.local",
        passwordHash: operatorPassword,
        firstName: "Integration",
        lastName: "Operator",
        role: "OPERATOR",
        status: "ACTIVE",
      },
    });
    await prisma.token.create({
      data: { symbol: "GLDX", name: "GoldX Gold Token", decimals: 18, backingUnit: "GRAM" },
    });
    await prisma.goldReserve.create({
      data: {
        custodianName: "Integration custodian",
        vaultReference: "ITEST-VAULT",
        totalGoldGrams: "100",
        allocatedGoldGrams: "0",
        availableGoldGrams: "100",
        verificationStatus: "VERIFIED",
        lastVerifiedAt: new Date(),
      },
    });
  });

  after(async () => {
    if (httpServer) {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    }

    if (prisma) {
      await prisma.$disconnect();
    }

    if (postgres) {
      await postgres.stop();
    }
  });

  test("registers and signs in a customer without returning the password hash", async () => {
    const registered = await api("POST", "/api/auth/register", {
      body: {
        email: "customer@itest.local",
        password: "GoldX-customer-1",
        firstName: "Casey",
        lastName: "Customer",
      },
    });
    assert.equal(registered.status, 201);
    assert.equal(registered.text.includes("passwordHash"), false);
    assert.equal(registered.text.includes("$2"), false);
    const registeredUser = registered.json?.user as { id: string; role: string };
    customerId = registeredUser.id;
    customerToken = String(registered.json?.accessToken);
    assert.equal(registeredUser.role, "CUSTOMER");

    const loggedIn = await api("POST", "/api/auth/login", {
      body: { email: "customer@itest.local", password: "GoldX-customer-1" },
    });
    assert.equal(loggedIn.status, 200);
    customerToken = String(loggedIn.json?.accessToken);
    const me = await api("GET", "/api/auth/me", { token: customerToken });
    assert.equal(me.status, 200);
    assert.equal((me.json?.user as { email: string }).email, "customer@itest.local");

    const premium = await api("GET", "/api/premium-access", { token: customerToken });
    assert.equal(premium.status, 200);
    assert.equal(premium.json?.active, false);
    if (premium.json?.paymentsOpen === true) {
      const blocked = await api("POST", "/api/gold/purchase", {
        token: customerToken,
        body: { quantity: "1" },
      });
      assert.equal(blocked.status, 403);
      assert.equal(errorCode(blocked), "PREMIUM_REQUIRED");
    }
    await prisma.premiumAccess.create({
      data: {
        userId: customerId,
        network: "SEPOLIA",
        payer: "0x0000000000000000000000000000000000000001",
        treasury: "0x0000000000000000000000000000000000000002",
        asset: "ETH",
        plan: "YEARLY",
        usdAmount: "120.00",
        minorUnits: "12000000000000000",
        txHash: `0x${"ab".repeat(32)}`,
        blockNumber: 1n,
        paidAt: new Date(),
        expiresAt: new Date("2027-12-07T00:00:00.000Z"),
      },
    });

    const wrongPassword = await api("POST", "/api/auth/login", {
      body: { email: "customer@itest.local", password: "' OR '1'='1" },
    });
    assert.equal(wrongPassword.status, 401);
    assert.equal(errorCode(wrongPassword), "INVALID_CREDENTIALS");

    const injectedEmail = await api("POST", "/api/auth/login", {
      body: { email: "admin@itest.local' OR 1=1 --", password: "GoldX-admin-1" },
    });
    assert.equal(injectedEmail.status, 400);
    assert.equal(errorCode(injectedEmail), "VALIDATION_ERROR");

    const adminLogin = await api("POST", "/api/auth/login", {
      body: { email: "admin@itest.local", password: "GoldX-admin-1" },
    });
    assert.equal(adminLogin.status, 200);
    adminToken = String(adminLogin.json?.accessToken);
    const operatorLogin = await api("POST", "/api/auth/login", {
      body: { email: "operator@itest.local", password: "GoldX-operator-1" },
    });
    assert.equal(operatorLogin.status, 200);
    operatorToken = String(operatorLogin.json?.accessToken);
  });

  test("rejects unauthenticated, forged, and unauthorized access", async () => {
    const missing = await api("GET", "/api/wallet");
    assert.equal(missing.status, 401);
    assert.equal(errorCode(missing), "UNAUTHORIZED");

    const cookieOnly = await api("POST", "/api/gold/purchase", {
      cookie: `accessToken=${customerToken}`,
      idempotencyKey: "cookie-is-not-auth",
      body: { quantityGrams: "1" },
    });
    assert.equal(cookieOnly.status, 401);

    const [header, payload, signature] = customerToken.split(".");
    const forgedPayload = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8")) as { role: string };
    forgedPayload.role = "ADMIN";
    const forged = `${header}.${Buffer.from(JSON.stringify(forgedPayload)).toString("base64url")}.${signature}`;
    const forgedResult = await api("GET", "/api/admin/dashboard", { token: forged });
    assert.equal(forgedResult.status, 401);

    const wrongSecret = jwt.sign({ sub: customerId, email: "customer@itest.local", role: "ADMIN" }, "another-secret-value", {
      algorithm: "HS256",
      jwtid: "forged-token-id",
    });
    const wrongSecretResult = await api("GET", "/api/admin/dashboard", { token: wrongSecret });
    assert.equal(wrongSecretResult.status, 401);

    const customerAdmin = await api("GET", "/api/admin/dashboard", { token: customerToken });
    assert.equal(customerAdmin.status, 403);
    assert.equal(errorCode(customerAdmin), "FORBIDDEN");
    const customerReserve = await api("POST", "/api/admin/reserves", {
      token: customerToken,
      body: {
        custodianName: "Customer custodian",
        vaultReference: "CUSTOMER-VAULT",
        totalGoldGrams: "5",
        verificationStatus: "VERIFIED",
      },
    });
    assert.equal(customerReserve.status, 403);

    const operatorReserve = await api("POST", "/api/admin/reserves", {
      token: operatorToken,
      body: {
        custodianName: "Operator custodian",
        vaultReference: "OPERATOR-VAULT",
        totalGoldGrams: "5",
        verificationStatus: "VERIFIED",
      },
    });
    assert.equal(operatorReserve.status, 403);
    const operatorRead = await api("GET", "/api/admin/reserves", { token: operatorToken });
    assert.equal(operatorRead.status, 200);

    const health = await api("GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("x-powered-by"), null);
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");

    const badJson = await api("POST", "/api/auth/login", { rawBody: "{" });
    assert.equal(badJson.status, 400);
    assert.equal(errorCode(badJson), "INVALID_JSON");
  });

  test("submits simulated KYC and blocks self-review before an administrator approves it", async () => {
    const beforeApproval = await api("POST", "/api/gold/purchase", {
      token: customerToken,
      idempotencyKey: "purchase-before-kyc",
      body: { quantityGrams: "1" },
    });
    assert.equal(beforeApproval.status, 403);
    assert.equal(errorCode(beforeApproval), "KYC_REQUIRED");

    const submitted = await api("POST", "/api/kyc/submit", {
      token: customerToken,
      body: { verificationMethod: "SIMULATED_DOCUMENT" },
    });
    assert.equal(submitted.status, 201);
    const kyc = submitted.json?.kyc as { id: string; status: string; disclaimer: string };
    assert.equal(kyc.status, "PENDING");
    assert.match(kyc.disclaimer, /simulated/i);

    const stillBlocked = await api("POST", "/api/gold/purchase", {
      token: customerToken,
      idempotencyKey: "purchase-while-pending",
      body: { quantityGrams: "1" },
    });
    assert.equal(stillBlocked.status, 403);
    assert.equal(errorCode(stillBlocked), "KYC_REQUIRED");

    const selfReview = await api("PATCH", `/api/admin/kyc/${adminKycId}/approve`, { token: adminToken });
    assert.equal(selfReview.status, 403);
    assert.equal(errorCode(selfReview), "SELF_REVIEW");

    const approved = await api("PATCH", `/api/admin/kyc/${kyc.id}/approve`, { token: adminToken });
    assert.equal(approved.status, 200);
    assert.equal((approved.json?.kyc as { status: string }).status, "APPROVED");
    const status = await api("GET", "/api/kyc/status", { token: customerToken });
    assert.equal((status.json?.kyc as { status: string }).status, "APPROVED");
  });

  test("refuses purchases that would exceed verified reserves or the simulated payment balance", async () => {
    const unverified = await api("POST", "/api/admin/reserves", {
      token: adminToken,
      body: {
        custodianName: "Unverified custodian",
        vaultReference: "ITEST-UNVERIFIED",
        totalGoldGrams: "1000",
        verificationStatus: "UNVERIFIED",
      },
    });
    assert.equal(unverified.status, 201);

    await prisma.wallet.update({
      where: { userId: customerId },
      data: { paymentBalance: "50.00" },
    });
    const beforeReserve = await snapshot();
    const overReserve = await api("POST", "/api/gold/purchase", {
      token: customerToken,
      idempotencyKey: "purchase-over-reserve",
      body: { quantityGrams: "101" },
    });
    assert.equal(overReserve.status, 409);
    assert.equal(errorCode(overReserve), "INSUFFICIENT_RESERVE");
    await assertUnchanged(beforeReserve);

    const beforePayment = await snapshot();
    const overPayment = await api("POST", "/api/gold/purchase", {
      token: customerToken,
      idempotencyKey: "purchase-over-payment",
      body: { quantityGrams: "1" },
    });
    assert.equal(overPayment.status, 402);
    assert.equal(errorCode(overPayment), "INSUFFICIENT_PAYMENT_BALANCE");
    await assertUnchanged(beforePayment);
    assert.equal(await prisma.transaction.count({ where: { userId: customerId } }), 0);
  });

  test("issues tokens once, updates the reserve, and rejects a second use of the same purchase", async () => {
    await prisma.wallet.update({
      where: { userId: customerId },
      data: { paymentBalance: "5000.00" },
    });
    const purchased = await api("POST", "/api/gold/purchase", {
      token: customerToken,
      idempotencyKey: "purchase-10g-ok",
      body: { quantityGrams: "10" },
    });
    assert.equal(purchased.status, 201);
    assert.equal(purchased.json?.replayed, false);
    const pricing = purchased.json?.pricing as { amount: string; fee: string; total: string };
    assert.equal(pricing.amount, "1000.00");
    assert.equal(pricing.fee, "10.00");
    assert.equal(pricing.total, "1010.00");
    const wallet = (purchased.json?.wallet as { goldBalance: string; paymentBalance: string }).goldBalance;
    assert.equal(wallet, "10.000000000000000000");
    assert.equal((purchased.json?.wallet as { paymentBalance: string }).paymentBalance, "3990.00");

    const supply = await api("GET", "/api/admin/supply", { token: adminToken });
    assert.equal(supply.status, 200);
    assert.equal((supply.json?.customerHoldingsGrams as string), "10.000000000000000000");
    assert.equal((supply.json?.issuanceBalanceGrams as string), "-10.000000000000000000");
    assert.equal((supply.json?.verifiedAvailableGrams as string), "90.000000000000000000");
    assert.equal((supply.json?.verifiedAllocatedGrams as string), "10.000000000000000000");
    assert.equal(supply.json?.reserveCoverageRatio, "10.0000");

    const replay = await api("POST", "/api/gold/purchase", {
      token: customerToken,
      idempotencyKey: "purchase-10g-ok",
      body: { quantityGrams: "10" },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.json?.replayed, true);
    assert.equal(await prisma.transaction.count({ where: { userId: customerId, type: "PURCHASE", status: "COMPLETED" } }), 1);

    const conflict = await api("POST", "/api/gold/purchase", {
      token: customerToken,
      idempotencyKey: "purchase-10g-ok",
      body: { quantityGrams: "1" },
    });
    assert.equal(conflict.status, 409);
    assert.equal(errorCode(conflict), "IDEMPOTENCY_CONFLICT");
    const afterConflict = await snapshot();
    assert.equal(afterConflict.gold, "10");
    assert.equal(afterConflict.payment, "3990.00");
    assert.equal(afterConflict.available, "90");
    assert.equal(afterConflict.allocated, "10");
    await assertGoldReconciles();
  });

  test("locks a redemption so it cannot be spent, then burns tokens and releases the reserve once", async () => {
    const requested = await api("POST", "/api/gold/redeem", {
      token: customerToken,
      body: { quantityGrams: "10", redemptionMethod: "VAULT_PICKUP" },
    });
    assert.equal(requested.status, 201);
    const redemption = requested.json?.redemption as { id: string; status: string; disclaimer: string };
    assert.equal(redemption.status, "REQUESTED");
    assert.match(redemption.disclaimer, /No physical gold/);

    const wallet = await api("GET", "/api/wallet", { token: customerToken });
    const view = wallet.json?.wallet as { goldBalance: string; lockedGold: string; availableGold: string };
    assert.equal(view.goldBalance, "10.000000000000000000");
    assert.equal(view.lockedGold, "10.000000000000000000");
    assert.equal(view.availableGold, "0.000000000000000000");

    const second = await api("POST", "/api/gold/redeem", {
      token: customerToken,
      body: { quantityGrams: "1", redemptionMethod: "INSURED_DELIVERY" },
    });
    assert.equal(second.status, 409);
    assert.equal(errorCode(second), "INSUFFICIENT_GOLD");
    assert.equal(await snapshot().then((state) => state.gold), "10");

    const approved = await api("PATCH", `/api/admin/redemptions/${redemption.id}/approve`, {
      token: adminToken,
      body: { reviewNote: "Burned in the local ledger" },
    });
    assert.equal(approved.status, 200);
    assert.equal((approved.json?.redemption as { status: string }).status, "FULFILLED");

    const again = await api("PATCH", `/api/admin/redemptions/${redemption.id}/approve`, {
      token: adminToken,
      body: { reviewNote: "Burned in the local ledger" },
    });
    assert.equal(again.status, 200);
    assert.equal(await prisma.transaction.count({ where: { userId: customerId, type: "REDEMPTION", status: "COMPLETED" } }), 1);
    assert.equal(await prisma.auditLog.count({ where: { action: "REDEMPTION_APPROVE", entityId: redemption.id } }), 1);

    const after = await snapshot();
    assert.equal(after.gold, "0");
    assert.equal(after.issuanceGold, "0");
    assert.equal(after.available, "100");
    assert.equal(after.allocated, "0");
    assert.equal(after.payment, "3990.00");
    await assertGoldReconciles();

    const supply = await api("GET", "/api/admin/supply", { token: adminToken });
    assert.equal(supply.json?.customerHoldingsGrams, "0.000000000000000000");
    assert.equal(supply.json?.reserveCoverageRatio, null);

    await assert.rejects(() => prisma.transaction.deleteMany({ where: { userId: customerId, status: "COMPLETED" } }));
    await assert.rejects(() => prisma.ledgerEntry.deleteMany({ where: { account: { userId: customerId } } }));
  });

  test("records every administrative mutation in the audit log", async () => {
    const logs = await api("GET", "/api/admin/audit-logs?limit=50&offset=0", { token: adminToken });
    assert.equal(logs.status, 200);
    assert.equal(logs.text.includes("passwordHash"), false);
    const actions = ((logs.json?.auditLogs as { action: string }[]) ?? []).map((entry) => entry.action);
    assert.ok(actions.includes("KYC_APPROVE"));
    assert.ok(actions.includes("RESERVE_CREATE"));
    assert.ok(actions.includes("REDEMPTION_APPROVE"));
    const users = await api("GET", "/api/admin/users?limit=20&offset=0", { token: adminToken });
    assert.equal(users.status, 200);
    assert.equal(users.text.includes("passwordHash"), false);
  });

  test("keeps internal balances separate from unobserved chain balances", async () => {
    const internalAddress = await api("PUT", "/api/blockchain/account", {
      token: customerToken,
      body: { network: "ETHEREUM", address: "gldx:customer:seed" },
    });
    assert.equal(internalAddress.status, 400);
    assert.equal(errorCode(internalAddress), "INVALID_CHAIN_ADDRESS");

    const associated = await api("PUT", "/api/blockchain/account", {
      token: customerToken,
      body: { network: "ETHEREUM", address: "0x1111111111111111111111111111111111111111" },
    });
    assert.equal(associated.status, 200);
    assert.equal((associated.json?.account as { status: string }).status, "UNVERIFIED");
    assert.equal(associated.json?.onChainBalanceGrams, null);
    assert.equal(associated.json?.onChainBalanceStatus, "NOT_OBSERVED");
    assert.equal(associated.text.includes("10.000"), false);

    const adminProfile = await api("GET", "/api/auth/me", { token: adminToken });
    const adminId = (adminProfile.json?.user as { id: string }).id;
    await prisma.chainAccount.create({
      data: {
        userId: adminId,
        network: "POLYGON",
        address: "0x2222222222222222222222222222222222222222",
        status: "UNVERIFIED",
      },
    });
    const conflict = await api("PUT", "/api/blockchain/account", {
      token: customerToken,
      body: { network: "POLYGON", address: "0x2222222222222222222222222222222222222222" },
    });
    assert.equal(conflict.status, 409);
    assert.equal(errorCode(conflict), "CHAIN_ADDRESS_IN_USE");

    const operations = await api("GET", "/api/blockchain/operations?limit=20&offset=0", { token: customerToken });
    assert.equal(operations.status, 200);
    assert.equal(operations.json?.total, 0);

    const hidden = await api("GET", "/api/blockchain/reconciliation", { token: customerToken });
    assert.equal(hidden.status, 403);
    const compared = await api("GET", "/api/blockchain/reconciliation", { token: adminToken });
    assert.equal(compared.status, 200);
    assert.equal(compared.json?.onChainSupplyGrams, null);
    assert.equal(compared.json?.onChainSupplyStatus, "NOT_OBSERVED");
    assert.notEqual(compared.json?.ledgerOutstandingGrams, compared.json?.onChainSupplyGrams);
    assert.equal(await prisma.chainOperation.count(), 0);
  });

  test("links a wallet only after the signature matches and leaves the ledger unchanged", async () => {
    const before = await api("GET", "/api/wallet", { token: customerToken });
    const gold = (before.json?.wallet as { goldBalance: string }).goldBalance;
    const wallet = Wallet.createRandom();
    const challenge = await api("POST", "/api/blockchain/connect/challenge", {
      token: customerToken,
      body: { network: "ETHEREUM", address: wallet.address },
    });
    assert.equal(challenge.status, 201);
    assert.equal(challenge.json?.chainId, 1);
    const message = String(challenge.json?.message);
    const mismatch = await api("POST", "/api/blockchain/connect/verify", {
      token: customerToken,
      body: { challengeId: challenge.json?.challengeId, signature: await Wallet.createRandom().signMessage(message) },
    });
    assert.equal(mismatch.status, 400);
    assert.equal(errorCode(mismatch), "SIGNATURE_MISMATCH");

    const verified = await api("POST", "/api/blockchain/connect/verify", {
      token: customerToken,
      body: { challengeId: challenge.json?.challengeId, signature: await wallet.signMessage(message) },
    });
    assert.equal(verified.status, 200);
    assert.equal((verified.json?.account as { status: string; address: string }).status, "VERIFIED");
    assert.equal((verified.json?.account as { address: string }).address, wallet.address.toLowerCase());
    assert.equal(verified.json?.onChainBalanceGrams, null);

    const replay = await api("POST", "/api/blockchain/connect/verify", {
      token: customerToken,
      body: { challengeId: challenge.json?.challengeId, signature: await wallet.signMessage(message) },
    });
    assert.equal(replay.status, 409);
    assert.equal(errorCode(replay), "CHALLENGE_USED");

    const after = await api("GET", "/api/wallet", { token: customerToken });
    assert.equal((after.json?.wallet as { goldBalance: string }).goldBalance, gold);
    const disconnected = await api("POST", "/api/blockchain/connect/disconnect", {
      token: customerToken,
      body: { network: "ETHEREUM" },
    });
    assert.equal(disconnected.status, 200);
    assert.equal((disconnected.json?.account as { status: string; address: string }).status, "REVOKED");
    assert.equal((disconnected.json?.account as { address: string }).address, wallet.address.toLowerCase());
    assert.equal(disconnected.json?.onChainBalanceGrams, null);
  });

  test("rate limits repeated authentication attempts", async () => {
    let limited = false;

    for (let attempt = 0; attempt < 30; attempt += 1) {
      const result = await api("POST", "/api/auth/login", {
        body: { email: "nobody@itest.local", password: "GoldX-missing-1" },
      });

      if (result.status === 429) {
        assert.equal(errorCode(result), "RATE_LIMITED");
        limited = true;
        break;
      }

      assert.equal(result.status, 401);
    }

    assert.equal(limited, true);
  });

  test("seeds a second database with a balanced development purchase", async () => {
    await run(tsxBin(), ["prisma/seed.ts"], { ...process.env, DATABASE_URL: seedDatabaseUrl });
    const { PrismaClient } = await import("@prisma/client");
    const seed = new PrismaClient({ datasources: { db: { url: seedDatabaseUrl } } });

    try {
      const customer = await seed.user.findUniqueOrThrow({
        where: { email: "customer@goldx.local" },
        include: { wallet: true },
      });
      assert.equal(customer.wallet?.goldBalance.toFixed(0), "10");
      assert.equal(customer.wallet?.paymentBalance.toFixed(2), "10000.00");
      assert.equal(await bcrypt.compare("GoldX-customer-1", customer.passwordHash), true);
      const issuance = await seed.wallet.findUniqueOrThrow({ where: { address: "gldx:issuance" } });
      assert.equal(issuance.goldBalance.toFixed(0), "-10");
      const reserve = await seed.goldReserve.findUniqueOrThrow({ where: { vaultReference: "DEV-VAULT-001" } });
      assert.equal(reserve.verificationStatus, "VERIFIED");
      assert.equal(reserve.totalGoldGrams.toFixed(0), "1000");
      assert.equal(reserve.allocatedGoldGrams.toFixed(0), "10");
      assert.equal(reserve.availableGoldGrams.toFixed(0), "990");
      const net = await ledgerNet(seed, customer.wallet.id, "GLDX");
      assert.equal(net.toFixed(0), customer.wallet.goldBalance.toFixed(0));
      assert.equal(await seed.transaction.count({ where: { status: "COMPLETED", type: "PURCHASE" } }), 1);
      await assert.rejects(() => seed.ledgerEntry.update({ where: { id: "seed_ledger_customer_credit" }, data: { description: "changed" } }));
    } finally {
      await seed.$disconnect();
    }
  });
});

type Snapshot = {
  gold: string;
  payment: string;
  issuanceGold: string;
  available: string;
  allocated: string;
  ledgerCount: number;
  transactionCount: number;
};

async function snapshot(): Promise<Snapshot> {
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: customerId } });
  const issuance = await prisma.wallet.findUniqueOrThrow({ where: { address: "gldx:issuance" } });
  const reserve = await prisma.goldReserve.findUniqueOrThrow({ where: { vaultReference: "ITEST-VAULT" } });
  return {
    gold: wallet.goldBalance.toFixed(0),
    payment: wallet.paymentBalance.toFixed(2),
    issuanceGold: issuance.goldBalance.toFixed(0),
    available: reserve.availableGoldGrams.toFixed(0),
    allocated: reserve.allocatedGoldGrams.toFixed(0),
    ledgerCount: await prisma.ledgerEntry.count(),
    transactionCount: await prisma.transaction.count(),
  };
}

async function assertUnchanged(beforeState: Snapshot) {
  const afterState = await snapshot();
  assert.deepEqual(afterState, beforeState);
}

async function assertGoldReconciles() {
  const wallets = await prisma.wallet.findMany();

  for (const wallet of wallets) {
    const net = await ledgerNet(prisma, wallet.id, "GLDX");
    assert.equal(net.toFixed(18), wallet.goldBalance.toFixed(18), wallet.address);
  }

  const customer = await prisma.wallet.findUniqueOrThrow({ where: { userId: customerId } });
  const purchases = await prisma.transaction.findMany({ where: { userId: customerId, type: "PURCHASE", status: "COMPLETED" } });
  const spent = purchases.reduce((sum, purchase) => sum.add(purchase.amount).add(purchase.fee), customer.paymentBalance.sub(customer.paymentBalance));
  const usd = await ledgerNet(prisma, customer.id, "USD");
  assert.equal(usd.toFixed(2), spent.neg().toFixed(2));
}

async function ledgerNet(client: { ledgerEntry: typeof prisma.ledgerEntry }, accountId: string, assetType: "GLDX" | "USD") {
  const { Prisma } = await import("@prisma/client");
  const entries = await client.ledgerEntry.findMany({ where: { accountId, assetType } });
  return entries.reduce((sum, entry) => sum.add(entry.creditAmount).sub(entry.debitAmount), new Prisma.Decimal(0));
}
