# Migration from the internal GLDX ledger to a smart contract

GoldX currently records GLDX in PostgreSQL. One internal GLDX is one gram. That balance is not an Ethereum or Polygon token. This document is the plan for a later ERC-20. It does not authorize deployment, and this repository does not contain a signer, an RPC client, or a contract artifact.

## Current boundary

Purchases and redemptions commit in `runInTransaction`. They update `wallets`, `gold_reserves`, `gold_allocations`, `transactions`, and append-only `ledger_entries`. The wallet address `gldx:…` is an internal id.

`server/src/modules/blockchain` is the only place that knows about a future chain:

- `blockchain.domain.ts` holds issuance, redemption, transfer, unit conversion, event ordering, and supply comparison. It does not import the purchase service.
- `chain-gateway.ts` is the adapter interface. The only implementation is `disabledChainGateway`. Its balance and supply reads return `null`. Its issuance and redemption methods return `submitted: false` and `txHash: null`.
- `config/blockchain.ts` reads chain settings from the environment. `BLOCKCHAIN_MODE` accepts only `disabled`. An RPC URL is never called and is never returned by the API.
- `chain_accounts` stores an address a person typed. Status `UNVERIFIED` means no signature was checked. `chain_operations` is for a later broadcast. The disabled gateway does not insert those rows. `chain_event_cursors` is the indexer checkpoint and stays empty.

Contract roles (`MINTER`, `BURNER`, `KYC_ADMIN`, `PAUSER`) are separate from the application roles `ADMIN` and `OPERATOR`. An application administrator cannot mint by holding that application role.

## Target contract

A later audited ERC-20, deployed separately on Ethereum or Polygon, with Sepolia or Amoy used only for trials:

- Name GoldX Gold Token, symbol GLDX, 18 decimals. One token equals one gram, matching the ledger unit. `gramsToBaseUnits` is the conversion the adapter must use.
- Mint and burn are restricted to contract roles. There is no public `mint`.
- `transfer` and `transferFrom` revert unless both addresses are on a KYC allowlist and neither account is frozen. The application sets that allowlist only after its own KYC status is `APPROVED` and the account is `ACTIVE`.
- The minter key lives in a multisig or HSM. It is not an environment variable in this application.
- The token contract does not custody gold. Reserve verification stays off-chain. A mint is allowed only after the existing reserve and payment checks have committed.

## Event synchronization

The future adapter subscribes to, or polls, ERC-20 `Transfer` logs for the configured token address.

- `from = 0x0` is a mint. `to = 0x0` is a burn. Any other pair is a transfer.
- `planEventSync` orders logs by block and log index, skips logs at or behind the cursor, and separates `removed` logs as reorgs. A reorg must not advance the cursor. The indexer unwinds the affected `chain_operations` before reading that block again.
- Each applied log is stored once, keyed by transaction hash plus log index, and linked to the internal transaction through `ledger_transaction_id` when the broadcast was started by GoldX.
- The cursor row is updated in the same database transaction as the applied logs.

Until that adapter exists, `synchronize` returns the cursor unchanged and an empty event list.

## Supply reconciliation

`reconcileSupply` compares customer ledger grams, excluding the issuance wallet, with the contract `totalSupply` converted back to grams.

- `null` on-chain supply is `NOT_OBSERVED`. It is not a match, including when the ledger total is zero.
- Equal quantities are `MATCHED`.
- Any other pair is `DIFFERENCE`. The sign is ledger outstanding minus on-chain supply.

Staff read this from `GET /api/blockchain/reconciliation`. The disabled gateway always reports `NOT_OBSERVED`.

## Phases

1. **Now.** Keep the ledger authoritative. Record unverified addresses if a customer wants a future link. Do not show the ledger balance as an on-chain balance.
2. **Contract project.** Write and audit the ERC-20 and allowlist in a separate deployment process. Deploy only to a testnet, with the minter role on a test multisig. This application still uses `disabledChainGateway`.
3. **Read-only indexer.** Add an adapter that implements `ChainGateway` with a real RPC client. It may fill `chain_operations` and the cursor. It still must not copy those balances into `wallets.gold_balance`. Reconciliation may show `DIFFERENCE` while the testnet supply is zero. That difference is expected.
4. **Dual write.** After a purchase commits in the ledger, enqueue one mint with the same idempotency key. Broadcast only when reserve coverage, KYC, and the contract `MINTER` role all pass. Store the hash only after the node accepts the transaction. Confirmation moves the chain operation to `CONFIRMED`. A failed or reorged chain operation does not reverse the ledger by itself; an operator resolves it with a new audited action.
5. **Redemption.** Approval continues to release reserve grams in the database. The chain step is a burn of the same quantity from the holder address, using the `BURNER` role or a holder signature. The second approval path stays idempotent: one chain burn per redemption id.
6. **Cutover.** New issuance happens on-chain first, and the ledger becomes a projection of indexed events plus the historical rows already stored. Do not delete completed transactions or ledger entries. Record the cutover block and the opening supply in the audit log. Production cutover waits until reconciliation has stayed `MATCHED` across finality on the chosen network, the contract audit is finished, and the minter key is held outside this application.

Polygon and Ethereum are the intended production networks. Choosing one does not change the ledger rules above. Switching networks requires a new contract address, a new cursor, and a fresh reconciliation. Addresses already stored as `UNVERIFIED` are not treated as verified holders.
