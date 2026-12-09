# GoldX

GoldX is a local MVP foundation for a gold-backed digital asset platform. Users will register, complete simulated KYC, buy digital gold, view a portfolio, and request redemption. This repository contains the application shell, the API, and the database. It does not call payment, identity, custody, or market-data providers.

## Stack

- **Client:** React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Lucide, Recharts, React Router, TanStack Query, React Hook Form

## Prerequisites

- Node.js 18 or newer
- npm

## Run locally
 
From the repository root:

```bash
npm install
npm run dev
```

The app is the browser demo at http://localhost:5173. Accounts, balances, and prices stay in the browser. Sign in with `customer@goldx.local` / `GoldX-customer-1`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the demo client |
| `npm run build` | Build the client |
| `npm run typecheck` | Type-check the client |

## Demo data

Accounts, balances, prices, and purchases are stored in the browser. There is no database.

| Email | Password | Role |
| --- | --- | --- |
| `admin@goldx.local` | `GoldX-admin-1` | ADMIN |
| `customer@goldx.local` | `GoldX-customer-1` | CUSTOMER |

## Layout

```text
client/                 React customer application
  src/components/       Layout, form controls, tables, and charts
  src/pages/            Sign-in, overview, buy, wallet, transactions, redemption, profile, settings
  src/lib/              API client, auth session, decimal formatting
server/
  prisma/               Schema and SQL migrations
  src/config/           Environment and CORS
  src/common/           Shared errors and async handler
  src/middleware/       Logging, validation, authentication, 404, errors
  src/lib/              Prisma, password hashing, JWT
  src/modules/          Auth, users, KYC, gold, wallet, transactions, admin, health
  src/routes/           API router
```

HTTP modules stay split into a router, a controller, and a service. Register new routes from `server/src/routes/index.ts`.

The customer app keeps the signed-in session in the browser. Prices, fees, and balances come from that demo data. One GLDX represents one gram of gold.

## API

Interactive docs: http://localhost:4000/api/docs

OpenAPI document: http://localhost:4000/api/openapi.json

Purchases and redemptions in the demo are saved in this browser.

Customer routes require a bearer token and the `CUSTOMER` role for purchases, redemptions, and KYC submission. Admin and operator routes are under `/api/admin`. The administration desk is at http://localhost:5173/admin. Administrators can register reserves. Operators can review them, along with KYC and redemptions. Customers receive 403 on `/api/admin`. Reserve registration is rejected for operators as well.

## What is functional

In the browser demo, these screens are available:

- Registration, bcrypt password checks, and JWT sessions stored in `auth_sessions`. Logout revokes the session. Protected routes read the role from that database session.
- Simulated KYC status changes, including administrator approval and rejection. A customer cannot review their own record.
- Mock or manually stored gold prices, purchase quotes, and purchases. A purchase allocates verified reserve grams, debits the simulated payment balance, credits GLDX, and writes balanced ledger rows in one serializable transaction.
- Redemption requests lock grams until an administrator approves or rejects them. Approval burns GLDX and releases allocated reserve grams once. A second approval does not burn again.
- Idempotency keys stop a completed purchase from being applied twice. Failed purchases leave balances and reserves unchanged.
- Administrator and operator authorization, reserve registration limited to administrators, and an audit row for each KYC review, redemption review, and reserve registration.
- The customer desk and the administration desk both call these APIs.

## What is simulated

- KYC does not collect or verify identity documents.
- The payment balance is a database number. There is no bank or card charge.
- The gold price comes from the mock provider or a row in `gold_prices`. It is not a live market feed.
- `VAULT_PICKUP` and `INSURED_DELIVERY` are status labels. No vault releases gold and no shipment is created.
- Password recovery validates the email and explains that no reset message is sent.
- There is no custody API or email provider.
- Blockchain broadcasting is disabled. A customer can connect a browser wallet on Settings. GoldX checks the selected network, a one-time server message, and that the signature recovers to that address. The link does not read an ERC-20 balance or send a transaction. Staff still see on-chain supply as not observed. The migration plan is in [docs/blockchain-migration.md](docs/blockchain-migration.md).

## Production boundary

Access tokens are HS256 JWTs. Passwords are bcrypt hashes and are not returned by the API. Requests are validated with Zod. Prisma parameterizes queries, including the row locks. The client renders text through React. State-changing requests require an `Authorization` bearer header, so a cookie submitted by another site is not accepted. Authentication attempts are rate limited. `.env` is gitignored; `.env.example` contains local development values only. Unexpected errors return a generic message, and invalid tokens return 401.
