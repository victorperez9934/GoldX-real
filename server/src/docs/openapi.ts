export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "GoldX API",
    version: "0.1.0",
    description:
      "Local MVP for a gold-backed ledger. KYC is simulated and does not collect identity documents. Purchases and redemptions update internal GLDX balances and reserve rows. They do not deliver physical gold, broadcast a blockchain transaction, or call a payment, custody, or market-data provider. Internal GLDX balances are not ERC-20 balances. The development price source is labeled mock or manual.",
  },
  servers: [{ url: "http://localhost:4000" }],
  tags: [
    { name: "Auth" },
    { name: "Users" },
    { name: "KYC" },
    { name: "Gold" },
    { name: "Wallet" },
    { name: "Blockchain" },
    { name: "Premium" },
    { name: "Transactions" },
    { name: "Admin" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string" },
              message: { type: "string" },
            },
            required: ["code", "message"],
          },
        },
      },
      Quantity: {
        type: "string",
        description: "Decimal gram quantity as text, so the API does not use binary floating point.",
        example: "1.500000000000000000",
      },
    },
  },
  paths: {
    "/api/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a customer",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password", "firstName", "lastName"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string", format: "password" },
                  firstName: { type: "string" },
                  lastName: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Account, wallet, and access token created" }, "409": { description: "Email already registered" } },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Log in",
        responses: { "200": { description: "Access token" }, "401": { description: "Invalid credentials" } },
      },
    },
    "/api/auth/logout": {
      post: { tags: ["Auth"], summary: "Revoke the current session", security: [{ bearerAuth: [] }], responses: { "204": { description: "Revoked" } } },
    },
    "/api/auth/me": {
      get: { tags: ["Auth"], summary: "Current user", security: [{ bearerAuth: [] }], responses: { "200": { description: "Public user" } } },
    },
    "/api/users/profile": {
      get: { tags: ["Users"], summary: "Get profile", security: [{ bearerAuth: [] }], responses: { "200": { description: "Profile" } } },
      put: { tags: ["Users"], summary: "Update name", security: [{ bearerAuth: [] }], responses: { "200": { description: "Updated profile" } } },
    },
    "/api/users/wallet": {
      get: { tags: ["Users"], summary: "Get the current user's wallet", security: [{ bearerAuth: [] }], responses: { "200": { description: "Wallet" } } },
    },
    "/api/kyc/submit": {
      post: {
        tags: ["KYC"],
        summary: "Submit simulated KYC",
        description: "Does not accept identity documents.",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Pending review" } },
      },
    },
    "/api/kyc/status": {
      get: { tags: ["KYC"], summary: "KYC status", security: [{ bearerAuth: [] }], responses: { "200": { description: "Status" } } },
    },
    "/api/admin/kyc": {
      get: { tags: ["Admin"], summary: "List KYC records", security: [{ bearerAuth: [] }], responses: { "200": { description: "KYC queue" } } },
    },
    "/api/admin/kyc/{id}/approve": {
      patch: { tags: ["Admin"], summary: "Approve simulated KYC", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Approved" } } },
    },
    "/api/admin/kyc/{id}/reject": {
      patch: { tags: ["Admin"], summary: "Reject simulated KYC", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Rejected" } } },
    },
    "/api/gold/price": {
      get: {
        tags: ["Gold"],
        summary: "Ledger gold price per troy ounce and per gram",
        description: "Development responses include source mock or manual. Purchases and redemptions use this quote. 1 troy ounce = 31.1034768 grams.",
        responses: { "200": { description: "Price quote" } },
      },
    },
    "/api/gold/price/online": {
      get: {
        tags: ["Gold"],
        summary: "Current online gold spot price",
        description: "USD per troy ounce from the configured online source, also converted to a gram price. This quote is not used for purchases or redemptions.",
        responses: { "200": { description: "Online spot quote" }, "503": { description: "The online price could not be loaded" } },
      },
    },
    "/api/gold/premium": {
      get: {
        tags: ["Gold"],
        summary: "Premium of the ledger quote over the online spot",
        description: "Premium equals the ledger ounce price minus the online spot. A negative percent is a discount to spot. Purchases are not repriced by this figure.",
        responses: { "200": { description: "Premium quote" }, "503": { description: "The online price could not be loaded" } },
      },
    },
    "/api/gold/price/history": {
      get: { tags: ["Gold"], summary: "Stored gold price history", responses: { "200": { description: "Quotes" } } },
    },
    "/api/premium-access": {
      get: {
        tags: ["Premium"],
        summary: "Whether this customer has paid the cryptocurrency access fee",
        description: "Plans are priced in USD. The same dollar amount can be paid in ETH on Ethereum, POL on Polygon, SOL on Solana, or BTC on Bitcoin at the current Coinbase spot rate. Six months costs six times the monthly price, and a year costs twelve times it.",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Premium access status" } },
      },
    },
    "/api/premium-access/quotes": {
      post: {
        tags: ["Premium"],
        summary: "Lock the crypto amount for one USD premium plan",
        description: "The quote expires after 10 minutes. The transfer must match this amount exactly.",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Locked quote" }, "503": { description: "The asset price or receiving address is unavailable" } },
      },
    },
    "/api/premium-access/payments": {
      post: {
        tags: ["Premium"],
        summary: "Confirm a native-coin premium transfer",
        description: "Confirms the quoted native transfer on Ethereum, Polygon, Solana, or Bitcoin. ETH and POL must come from a verified wallet. A payment during an open period extends that period.",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Premium access is active" },
          "409": { description: "The transfer is pending or already used" },
          "503": { description: "Payments are not configured or the network could not be read" },
        },
      },
    },
    "/api/gold/calculate": {
      get: {
        tags: ["Gold"],
        summary: "Calculate a purchase without posting it",
        parameters: [{ name: "quantityGrams", in: "query", required: true, schema: { $ref: "#/components/schemas/Quantity" } }],
        responses: { "200": { description: "Amount, fee, and total" } },
      },
    },
    "/api/gold/purchase": {
      post: {
        tags: ["Gold"],
        summary: "Buy GLDX against verified reserves",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string" } }],
        responses: { "201": { description: "Purchase completed" }, "200": { description: "Idempotent replay" } },
      },
    },
    "/api/transactions": {
      get: {
        tags: ["Transactions"],
        summary: "List the caller's transactions",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          { name: "type", in: "query", schema: { type: "string", enum: ["PURCHASE", "REDEMPTION", "TRANSFER", "MINT", "BURN"] } },
          { name: "status", in: "query", schema: { type: "string", enum: ["PENDING", "PROCESSING", "COMPLETED", "FAILED", "REJECTED", "CANCELLED"] } },
        ],
        responses: { "200": { description: "Transactions" } },
      },
    },
    "/api/transactions/{id}": {
      get: { tags: ["Transactions"], summary: "Get a transaction owned by the caller, or any transaction for staff", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Transaction and ledger lines" } } },
    },
    "/api/gold/redeem": {
      post: { tags: ["Gold"], summary: "Request a simulated redemption and lock GLDX", security: [{ bearerAuth: [] }], responses: { "201": { description: "Request locked" } } },
    },
    "/api/gold/redemptions": {
      get: { tags: ["Gold"], summary: "List the caller's redemption requests", security: [{ bearerAuth: [] }], responses: { "200": { description: "Redemptions" } } },
    },
    "/api/admin/redemptions": {
      get: { tags: ["Admin"], summary: "List redemption requests", security: [{ bearerAuth: [] }], responses: { "200": { description: "Redemptions" } } },
    },
    "/api/admin/redemptions/{id}/approve": {
      patch: { tags: ["Admin"], summary: "Approve a redemption, burn GLDX, and release reserve grams", description: "Optional reviewNote is stored on the request and in the audit log. Does not claim physical delivery. Customers receive 403.", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Fulfilled in the ledger" } } },
    },
    "/api/admin/redemptions/{id}/reject": {
      patch: { tags: ["Admin"], summary: "Reject a redemption and release the lock", description: "Requires reviewNote. The note is stored on the request and in the audit log.", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Rejected" } } },
    },
    "/api/wallet": {
      get: { tags: ["Wallet"], summary: "Wallet balances", security: [{ bearerAuth: [] }], responses: { "200": { description: "Wallet" } } },
    },
    "/api/wallet/balance": {
      get: { tags: ["Wallet"], summary: "Gold, locked gold, available gold, and simulated payment balance", security: [{ bearerAuth: [] }], responses: { "200": { description: "Balances" } } },
    },
    "/api/wallet/history": {
      get: { tags: ["Wallet"], summary: "Append-only ledger history", security: [{ bearerAuth: [] }], responses: { "200": { description: "Ledger entries" } } },
    },
    "/api/admin/dashboard": {
      get: { tags: ["Admin"], summary: "Operational counts and reserve totals", security: [{ bearerAuth: [] }], responses: { "200": { description: "Dashboard" } } },
    },
    "/api/admin/users": {
      get: { tags: ["Admin"], summary: "List users without password hashes", security: [{ bearerAuth: [] }], responses: { "200": { description: "Users" } } },
    },
    "/api/admin/transactions": {
      get: { tags: ["Admin"], summary: "List all transactions", security: [{ bearerAuth: [] }], responses: { "200": { description: "Transactions" } } },
    },
    "/api/admin/reserves": {
      get: { tags: ["Admin"], summary: "List gold reserves", security: [{ bearerAuth: [] }], responses: { "200": { description: "Reserves" } } },
      post: { tags: ["Admin"], summary: "Record a gold reserve", description: "Administrators only. Operators can read reserves but cannot register one. Only VERIFIED reserves can back a later purchase.", security: [{ bearerAuth: [] }], responses: { "201": { description: "Reserve created" }, "403": { description: "Not an administrator" } } },
    },
    "/api/admin/supply": {
      get: { tags: ["Admin"], summary: "GLDX supply and reserve position", security: [{ bearerAuth: [] }], responses: { "200": { description: "Supply" } } },
    },
    "/api/blockchain/status": {
      get: {
        tags: ["Blockchain"],
        summary: "Chain integration status",
        description: "Reports that broadcasting is disabled. A configured RPC URL is not called and is not returned. Internal ledger balances are not included.",
        responses: { "200": { description: "Disabled chain connection" } },
      },
    },
    "/api/blockchain/account": {
      get: {
        tags: ["Blockchain"],
        summary: "Declared external address for the caller",
        description: "onChainBalanceGrams is null until a chain adapter observes a contract. The association status UNVERIFIED means the address was typed, not that a wallet signed a proof.",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "network", in: "query", schema: { type: "string", enum: ["ETHEREUM", "POLYGON", "SEPOLIA", "AMOY"], default: "ETHEREUM" } }],
        responses: { "200": { description: "Association and an unobserved on-chain balance" } },
      },
      put: {
        tags: ["Blockchain"],
        summary: "Record an unverified external address",
        description: "Stores a 20-byte hex address for a later wallet link. Does not connect a wallet, verify a signature, or change the internal GLDX balance.",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Unverified association saved" }, "400": { description: "Not an Ethereum-style address" }, "409": { description: "Address already used" } },
      },
    },
    "/api/blockchain/connect/challenge": {
      post: {
        tags: ["Blockchain"],
        summary: "Start a browser wallet link",
        description: "Returns a one-time message and the chain id the wallet must select. Does not broadcast a transaction or change the internal GLDX balance. The address stays unverified until the signature is checked.",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Challenge created" }, "409": { description: "Address already used or a different verified wallet is still linked" } },
      },
    },
    "/api/blockchain/connect/verify": {
      post: {
        tags: ["Blockchain"],
        summary: "Verify a wallet signature and link the address",
        description: "Recovers the signer from the stored message. The link is VERIFIED only when the signer matches the requested address, the challenge is unused, and it has not expired. On-chain GLDX balance stays unobserved.",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Wallet linked" }, "400": { description: "Signature does not match" } },
      },
    },
    "/api/blockchain/connect/disconnect": {
      post: {
        tags: ["Blockchain"],
        summary: "Revoke a linked wallet",
        description: "Marks the GoldX link revoked. It does not change the internal gram balance and does not submit a chain transaction.",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Link revoked" }, "404": { description: "No active link" } },
      },
    },
    "/api/blockchain/operations": {
      get: {
        tags: ["Blockchain"],
        summary: "Chain operations for the caller",
        description: "Empty while integration is disabled. Internal purchases are not listed here.",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Chain operations" } },
      },
    },
    "/api/blockchain/reconciliation": {
      get: {
        tags: ["Blockchain"],
        summary: "Compare internal outstanding GLDX with on-chain supply",
        description: "Staff only. On-chain supply is null while no contract is read. NOT_OBSERVED is not a match, including when the ledger total is zero.",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Supply comparison" }, "403": { description: "Customer" } },
      },
    },
    "/api/admin/audit-logs": {
      get: { tags: ["Admin"], summary: "Administrative audit log", security: [{ bearerAuth: [] }], responses: { "200": { description: "Audit logs" } } },
    },
  },
} as const;
