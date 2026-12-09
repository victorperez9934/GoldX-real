import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError.js";
import { Wallet } from "ethers";
import { disabledChainGateway } from "./chain-gateway.js";
import {
  assertCanBurn,
  assertCanMint,
  assertChallengeUsable,
  assertTransferAllowed,
  baseUnitsToGrams,
  buildWalletLinkMessage,
  chainIdForNetwork,
  classifyErc20Transfer,
  gramsToBaseUnits,
  normalizeEvmAddress,
  planEventSync,
  reconcileSupply,
  ZERO_ADDRESS,
} from "./blockchain.domain.js";
import { recoverSigner } from "./wallet-signature.js";

const decimal = (value: string) => new Prisma.Decimal(value);
const holder = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";

describe("chain addresses", () => {
  it("rejects an internal ledger id and the zero address", () => {
    assert.throws(() => normalizeEvmAddress("gldx:customer:seed"), (error: unknown) => error instanceof AppError && error.code === "INVALID_CHAIN_ADDRESS");
    assert.throws(() => normalizeEvmAddress(ZERO_ADDRESS), (error: unknown) => error instanceof AppError && error.code === "INVALID_CHAIN_ADDRESS");
    assert.equal(normalizeEvmAddress(holder.toUpperCase()), holder);
  });
});

describe("token units", () => {
  it("converts grams to 18-decimal base units without binary floats", () => {
    assert.equal(gramsToBaseUnits(decimal("1")), "1000000000000000000");
    assert.equal(gramsToBaseUnits(decimal("1.5")), "1500000000000000000");
    assert.equal(baseUnitsToGrams("1").toFixed(18), "0.000000000000000001");
    assert.throws(() => gramsToBaseUnits(decimal("0.0000000000000000001")), (error: unknown) => error instanceof AppError && error.code === "INVALID_QUANTITY");
  });
});

describe("contract permissions", () => {
  it("requires the contract minter role and approved KYC", () => {
    assert.throws(
      () => assertCanMint({ chainRoles: [], recipientKycStatus: "APPROVED", recipientAccountStatus: "ACTIVE", recipientAddress: holder, quantityGrams: decimal("1") }),
      (error: unknown) => error instanceof AppError && error.code === "MINTER_ROLE_REQUIRED",
    );
    assert.throws(
      () => assertCanMint({ chainRoles: ["MINTER"], recipientKycStatus: "PENDING", recipientAccountStatus: "ACTIVE", recipientAddress: holder, quantityGrams: decimal("1") }),
      (error: unknown) => error instanceof AppError && error.code === "KYC_REQUIRED",
    );
    assert.doesNotThrow(() =>
      assertCanMint({ chainRoles: ["MINTER"], recipientKycStatus: "APPROVED", recipientAccountStatus: "ACTIVE", recipientAddress: holder, quantityGrams: decimal("1") }),
    );
  });

  it("requires the burner role and restricts transfers to approved accounts", () => {
    assert.throws(
      () => assertCanBurn({ chainRoles: ["MINTER"], holderKycStatus: "APPROVED", holderAccountStatus: "ACTIVE", holderAddress: holder, quantityGrams: decimal("1") }),
      (error: unknown) => error instanceof AppError && error.code === "BURNER_ROLE_REQUIRED",
    );
    assert.throws(
      () => assertTransferAllowed({ senderKycStatus: "APPROVED", senderAccountStatus: "ACTIVE", recipientKycStatus: "NOT_SUBMITTED", recipientAccountStatus: "ACTIVE" }),
      (error: unknown) => error instanceof AppError && error.code === "KYC_REQUIRED",
    );
  });
});

describe("wallet link", () => {
  it("binds the signature to the address, user, and network", async () => {
    assert.equal(chainIdForNetwork("POLYGON"), 137);
    const wallet = Wallet.createRandom();
    const message = buildWalletLinkMessage({
      domain: "localhost:5173",
      userId: "user-1",
      network: "ETHEREUM",
      address: wallet.address.toLowerCase(),
      nonce: "abc",
      expiresAt: "2026-12-07T00:05:00.000Z",
    });
    const signature = await wallet.signMessage(message);
    assert.equal(recoverSigner(message, signature), wallet.address.toLowerCase());
    const other = await Wallet.createRandom().signMessage(message);
    assert.notEqual(recoverSigner(message, other), wallet.address.toLowerCase());
    assert.throws(() => recoverSigner(message, `0x${"11".repeat(65)}`), (error: unknown) => error instanceof AppError && error.code === "INVALID_SIGNATURE");
    assert.throws(
      () => assertChallengeUsable({ expiresAt: new Date("2026-12-07T00:00:00.000Z"), usedAt: null, now: new Date("2026-12-07T00:00:01.000Z") }),
      (error: unknown) => error instanceof AppError && error.code === "CHALLENGE_EXPIRED",
    );
    assert.throws(
      () => assertChallengeUsable({ expiresAt: new Date("2026-12-07T00:10:00.000Z"), usedAt: new Date(), now: new Date("2026-12-07T00:00:01.000Z") }),
      (error: unknown) => error instanceof AppError && error.code === "CHALLENGE_USED",
    );
  });
});

describe("event sync and supply", () => {
  it("classifies ERC-20 transfers and ignores a duplicate log", () => {
    assert.equal(classifyErc20Transfer(ZERO_ADDRESS, holder), "MINT");
    assert.equal(classifyErc20Transfer(holder, ZERO_ADDRESS), "BURN");
    assert.equal(classifyErc20Transfer(holder, other), "TRANSFER");

    const log = {
      blockNumber: 10n,
      logIndex: 1,
      txHash: "0xabc",
      removed: false,
      from: ZERO_ADDRESS,
      to: holder,
      quantityGrams: decimal("1"),
    };
    const first = planEventSync({ lastBlock: 0n, lastLogIndex: -1 }, [log]);
    assert.equal(first.apply.length, 1);
    assert.equal(first.next.lastBlock, 10n);
    const second = planEventSync(first.next, [log, { ...log, logIndex: 2, removed: true }]);
    assert.equal(second.duplicates.length, 1);
    assert.equal(second.reorgs.length, 1);
    assert.equal(second.apply.length, 0);
    assert.equal(second.next.lastLogIndex, 1);
  });

  it("does not treat a missing on-chain supply as a match", async () => {
    const compared = reconcileSupply(decimal("10"), null);
    assert.equal(compared.status, "NOT_OBSERVED");
    assert.equal(compared.differenceGrams, null);
    assert.equal(compared.onChainSupplyGrams, null);

    const matched = reconcileSupply(decimal("10"), decimal("10"));
    assert.equal(matched.status, "MATCHED");
    const difference = reconcileSupply(decimal("10"), decimal("9"));
    assert.equal(difference.status, "DIFFERENCE");
    assert.equal(difference.differenceGrams?.toFixed(0), "1");

    const ledgerBalance = decimal("10");
    assert.equal(await disabledChainGateway.readBalance(holder), null);
    assert.equal(await disabledChainGateway.readSupply(), null);
    const submission = await disabledChainGateway.prepareIssuance({
      idempotencyKey: "chain-mint-1",
      internalReference: "GX-PUR-1",
      toAddress: holder,
      quantityBaseUnits: gramsToBaseUnits(ledgerBalance),
    });
    assert.equal(submission.submitted, false);
    assert.equal(submission.txHash, null);
    assert.equal(submission.status, "NOT_SUBMITTED");
  });
});
