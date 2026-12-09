import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { compareDecimal } from "@/lib/decimal";
import { formatDate, formatGrams, formatLedgerAmount, formatUsd, titleCase } from "@/lib/format";
import { WalletLinkPanel } from "@/components/wallet/WalletLinkPanel";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingBlock, MetricCard, Pagination, StatePanel } from "@/components/feedback/StatePanel";

const pageSize = 8;

export function WalletPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") === "/token" ? "/token" : "/premium";
  const [offset, setOffset] = useState(0);
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => api.wallet() });
  const history = useQuery({
    queryKey: ["wallet-history", offset],
    queryFn: () => api.walletHistory(pageSize, offset),
  });
  const quantity = wallet.data && compareDecimal(wallet.data.goldBalance, "0") === 1 ? wallet.data.goldBalance : "";
  const valuation = useQuery({
    queryKey: ["calculate", quantity],
    queryFn: () => api.calculate(quantity),
    enabled: quantity.length > 0,
  });

  if (wallet.isLoading) {
    return <LoadingBlock label="Loading wallet" />;
  }

  if (wallet.error || !wallet.data) {
    return (
      <StatePanel
        title="Wallet unavailable"
        description={isApiError(wallet.error) ? wallet.error.message : "The wallet could not be loaded."}
      />
    );
  }

  const account = wallet.data;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Wallet</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">My wallet</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          GLDX and gold grams are the same holding. One token represents one gram. The address is an internal ledger
          reference, not a blockchain address.
        </p>
      </div>

      <WalletLinkPanel onLinked={() => navigate(next)} />

      <section className="grid gap-4 md:grid-cols-3">
        <MetricCard label="GLDX token balance" value={formatGrams(account.goldBalance)} detail="Credits minus debits on this wallet." />
        <MetricCard label="Gold quantity" value={`${formatGrams(account.goldBalance)} g`} detail={`${formatGrams(account.availableGold)} g available to redeem.`} />
        <MetricCard
          label="Estimated USD value"
          value={
            compareDecimal(account.goldBalance, "0") === 0
              ? formatUsd("0.00", account.currency)
              : valuation.data
                ? formatUsd(valuation.data.amount, valuation.data.currency)
                : "Calculating"
          }
          detail={valuation.data ? valuation.data.label : "Valued with the current gram price, before a purchase fee."}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Ledger address</CardTitle>
            <CardDescription>Placeholder for an internal account. No chain deposit address is issued.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="num break-all rounded-md bg-muted px-3 py-3">{account.address}</p>
            <p className="text-muted-foreground">Address type: {account.addressType}. This is an internal ledger id, not an Ethereum or Polygon address.</p>
            <p className="text-muted-foreground">The gram balance on this page is not an ERC-20 balance.</p>
            <p className="text-muted-foreground">
              Simulated payment balance {formatUsd(account.paymentBalance, account.currency)}. Updated {formatDate(account.updatedAt)}.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Token information</CardTitle>
            <CardDescription>Terms of the GLDX ledger. Balances above are loaded from your wallet.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted-foreground">Symbol</span> · GLDX</p>
            <p><span className="text-muted-foreground">Name</span> · GoldX Gold Token</p>
            <p><span className="text-muted-foreground">Decimals</span> · 18</p>
            <p><span className="text-muted-foreground">Backing</span> · 1 GLDX = 1 gram</p>
            <p className="text-muted-foreground">Locked gold {formatGrams(account.lockedGold)} g cannot be spent while a redemption is open.</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Transaction history</CardTitle>
          <CardDescription>Append-only ledger lines posted to this wallet.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {history.isLoading ? <LoadingBlock label="Loading history" /> : null}
          {history.error ? (
            <p className="text-sm text-destructive">{isApiError(history.error) ? history.error.message : "History failed"}</p>
          ) : null}
          {history.data && history.data.entries.length === 0 ? <p className="text-sm text-muted-foreground">No ledger lines yet.</p> : null}
          {history.data && history.data.entries.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 font-medium">Reference</th>
                    <th className="py-3 font-medium">Type</th>
                    <th className="py-3 font-medium">Asset</th>
                    <th className="py-3 font-medium">Debit</th>
                    <th className="py-3 font-medium">Credit</th>
                    <th className="py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {history.data.entries.map((entry) => (
                    <tr key={entry.id} className="border-b border-border/80">
                      <td className="py-3">
                        <span className="block font-medium">{entry.reference}</span>
                        <span className="text-xs text-muted-foreground">{entry.description}</span>
                      </td>
                      <td className="py-3">{titleCase(entry.transactionType)}</td>
                      <td className="py-3">
                        {entry.assetType}
                        <Badge tone={entry.transactionStatus} className="ml-2">
                          {titleCase(entry.transactionStatus)}
                        </Badge>
                      </td>
                      <td className="num py-3">{formatLedgerAmount(entry.assetType, entry.debitAmount)}</td>
                      <td className="num py-3">{formatLedgerAmount(entry.assetType, entry.creditAmount)}</td>
                      <td className="py-3 text-muted-foreground">{formatDate(entry.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {history.data ? (
            <Pagination offset={history.data.offset} limit={history.data.limit} total={history.data.total} onPage={setOffset} />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
