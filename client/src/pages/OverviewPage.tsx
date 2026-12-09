import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { ArrowLeftRight, Coins } from "lucide-react";
import { api, isApiError } from "@/lib/api";
import { compareDecimal, divideDecimal, isPurchaseQuantity, multiplyDecimal, subtractDecimal, trimDecimal } from "@/lib/decimal";
import { formatDate, formatGrams, formatUnit, formatUsd } from "@/lib/format";
import { useAuth } from "@/components/auth/AuthProvider";
import { PriceChart, type PricePoint } from "@/components/gold/PriceChart";
import { LoadingBlock, StatePanel } from "@/components/feedback/StatePanel";
import { Button } from "@/components/ui/button";
import type { PriceQuote, Transaction, TransactionStatus } from "@/lib/types";

function isMoneyInput(value: string) {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value.trim()) && compareDecimal(value, "0") === 1;
}

function pricePoints(quotes: PriceQuote[]): PricePoint[] {
  return [...quotes]
    .sort((left, right) => Date.parse(left.quotedAt) - Date.parse(right.quotedAt))
    .flatMap((quote) => {
      const price = Number(quote.pricePerGram);
      const at = new Date(quote.quotedAt);

      if (!Number.isFinite(price) || Number.isNaN(at.getTime())) {
        return [];
      }

      return [
        {
          label: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(at),
          price,
        },
      ];
    });
}

function quoteMove(quotes: PriceQuote[]) {
  const sorted = [...quotes].sort((left, right) => Date.parse(left.quotedAt) - Date.parse(right.quotedAt));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  if (!first || !last || first === last) {
    return null;
  }

  const delta = subtractDecimal(last.pricePerGram, first.pricePerGram);
  const percent = delta ? divideDecimal(multiplyDecimal(delta, "100", 8) ?? "", first.pricePerGram, 2) : null;

  if (!delta || !percent) {
    return null;
  }

  return { delta, percent, from: first.quotedAt, to: last.quotedAt };
}

function chartNumber(value: string) {
  const numeric = Number(trimDecimal(value));
  return Number.isFinite(numeric) ? numeric : 0;
}

function statusClass(status: TransactionStatus) {
  if (status === "COMPLETED") {
    return "bg-emerald-400/15 text-emerald-300";
  }

  if (status === "PENDING" || status === "PROCESSING") {
    return "bg-amber-300/15 text-amber-200";
  }

  if (status === "FAILED" || status === "REJECTED" || status === "CANCELLED") {
    return "bg-rose-400/15 text-rose-200";
  }

  return "bg-white/10 text-foreground";
}

function statusLabel(status: string) {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function BuyRail({ pricePerGram }: { pricePerGram: string }) {
  const [usd, setUsd] = useState("");
  const grams = isMoneyInput(usd) ? trimDecimal(divideDecimal(usd.trim(), pricePerGram, 8) ?? "") : "";
  const quote = useQuery({
    queryKey: ["calculate", grams],
    queryFn: () => api.calculate(grams),
    enabled: isPurchaseQuantity(grams),
  });
  const ready = Boolean(quote.data && quote.data.quantityGrams === grams);

  return (
    <aside className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <Button asChild className="h-11 w-full bg-orange-500 text-white hover:bg-orange-500/90">
        <Link to="/redeem">
          <ArrowLeftRight className="h-4 w-4" />
          Redeem gold
        </Link>
      </Button>
      <div className="rounded-xl border border-border bg-background/40 p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Coins className="h-4 w-4 text-gold" />
          Buy gold
        </p>
        <p className="mt-1 text-xs text-muted-foreground">1 GLDX = 1 gram. The ledger prices the purchase again.</p>
        <label className="mt-4 block text-xs text-muted-foreground" htmlFor="desk-usd">
          Purchase in USD
        </label>
        <input
          id="desk-usd"
          inputMode="decimal"
          autoComplete="off"
          value={usd}
          onChange={(event) => setUsd(event.target.value)}
          placeholder="0.00"
          className="num mt-2 h-12 w-full rounded-lg border border-border bg-card px-3 text-right text-lg outline-none focus:border-gold"
        />
        <p className="py-2 text-center text-muted-foreground">=</p>
        <div className="num flex h-12 items-center justify-end rounded-lg border border-border bg-card px-3 text-lg">
          {ready && quote.data ? formatGrams(quote.data.quantityGrams) : grams ? formatGrams(grams) : "0.00"}
          <span className="ml-2 text-sm text-muted-foreground">Gram gold</span>
        </div>
        <Button asChild className="mt-4 h-11 w-full">
          <Link to={ready ? `/buy?amount=${encodeURIComponent(usd.trim())}` : "/buy"}>Buy now</Link>
        </Button>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {ready && quote.data
            ? `Fee ${formatUsd(quote.data.fee, quote.data.currency)}. Total ${formatUsd(quote.data.total, quote.data.currency)}. This does not deliver physical gold.`
            : "Enter a dollar amount to see the gram quote and fee."}
        </p>
        {quote.error ? (
          <p className="mt-2 text-xs text-destructive">{isApiError(quote.error) ? quote.error.message : "The quote could not be calculated."}</p>
        ) : null}
      </div>
    </aside>
  );
}

export function OverviewPage() {
  const { user } = useAuth();
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => api.wallet() });
  const price = useQuery({ queryKey: ["price"], queryFn: () => api.price() });
  const history = useQuery({ queryKey: ["price-history"], queryFn: () => api.priceHistory(100) });
  const purchases = useQuery({
    queryKey: ["transactions", { limit: 5, offset: 0, type: "PURCHASE", status: "" }],
    queryFn: () => api.transactions({ limit: 5, offset: 0, type: "PURCHASE" }),
  });
  const redemptions = useQuery({
    queryKey: ["transactions", { limit: 5, offset: 0, type: "REDEMPTION", status: "" }],
    queryFn: () => api.transactions({ limit: 5, offset: 0, type: "REDEMPTION" }),
  });
  const valuationQuantity = wallet.data && compareDecimal(wallet.data.goldBalance, "0") === 1 ? wallet.data.goldBalance : "";
  const valuation = useQuery({
    queryKey: ["calculate", valuationQuantity],
    queryFn: () => api.calculate(valuationQuantity),
    enabled: valuationQuantity.length > 0,
  });

  if (wallet.isLoading || price.isLoading) {
    return <LoadingBlock label="Loading the ledger" />;
  }

  if (wallet.error || price.error || !wallet.data || !price.data) {
    const error = wallet.error ?? price.error;
    return (
      <StatePanel
        title="The desk cannot reach the ledger"
        description={isApiError(error) ? error.message : "The wallet or gold price could not be loaded."}
      />
    );
  }

  const assetValue =
    compareDecimal(wallet.data.goldBalance, "0") === 0
      ? formatUsd("0.00", wallet.data.currency)
      : valuation.data
        ? formatUsd(valuation.data.amount, valuation.data.currency)
        : valuation.isError
          ? "Unavailable"
          : "Calculating";
  const move = history.data ? quoteMove(history.data) : null;
  const points = pricePoints(history.data ?? []);
  const slices = [
    { name: "Available", grams: chartNumber(wallet.data.availableGold), fill: "#e2b340" },
    { name: "Locked", grams: chartNumber(wallet.data.lockedGold), fill: "#3dce7a" },
  ].filter((slice) => slice.grams > 0);
  const moveDown = move ? compareDecimal(move.delta, "0") === -1 : false;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-4xl tracking-tight">Welcome back, {user?.firstName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your dashboard overview</p>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <section className="rounded-2xl border border-border bg-card p-5">
                <p className="text-sm text-muted-foreground">My balance</p>
                <p className="num mt-3 font-serif text-3xl">{formatUsd(wallet.data.paymentBalance, wallet.data.currency)}</p>
                <p className="mt-2 text-xs text-muted-foreground">Simulated payment balance. It is not a bank balance.</p>
              </section>
              <section className="rounded-2xl border border-border bg-card p-5">
                <p className="text-sm text-muted-foreground">My total asset</p>
                <p className="num mt-3 font-serif text-3xl">{assetValue}</p>
                <p className="mt-2 text-xs text-muted-foreground">Ledger grams at the ledger quote, before a purchase fee.</p>
              </section>
            </div>
            <section className="rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/25 via-card to-card p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">Total gold holdings</p>
                <span className="rounded-full border border-gold/40 px-3 py-1 text-xs text-gold">1 GLDX = 1 gram</span>
              </div>
              <p className="num mt-6 font-serif text-4xl">
                {formatGrams(wallet.data.goldBalance)} <span className="text-2xl">Gram gold</span>
              </p>
              <p className="num mt-2 text-lg">{assetValue}</p>
              {move ? (
                <p className={`mt-3 text-sm ${moveDown ? "text-rose-300" : "text-emerald-300"}`}>
                  {moveDown ? "▼" : "▲"} {formatUsd(move.delta.replace("-", ""), price.data.currency)} per gram · {move.percent}%
                  <span className="text-muted-foreground"> stored quotes, {formatDate(move.from)} to {formatDate(move.to)}</span>
                </p>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  {formatGrams(wallet.data.availableGold)} g available · {formatGrams(wallet.data.lockedGold)} g locked
                </p>
              )}
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Portfolio overview">
              {slices.length === 0 ? (
                <p className="text-sm text-muted-foreground">No gold on the ledger yet. Available and locked grams will appear here.</p>
              ) : (
                <div className="grid items-center gap-4 sm:grid-cols-[180px_1fr]">
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={slices} dataKey="grams" nameKey="name" innerRadius={52} outerRadius={74} paddingAngle={3} stroke="none">
                          {slices.map((slice) => (
                            <Cell key={slice.name} fill={slice.fill} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="space-y-3 text-sm">
                    <li className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#e2b340]" /> Available</span>
                      <span className="num">{formatGrams(wallet.data.availableGold)} g</span>
                    </li>
                    <li className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#3dce7a]" /> Locked</span>
                      <span className="num">{formatGrams(wallet.data.lockedGold)} g</span>
                    </li>
                  </ul>
                </div>
              )}
            </Panel>
            <Panel title="Gold price">
              <p className="mb-3 text-xs text-muted-foreground">Stored ledger quotes in USD per gram. This is not a live spot chart.</p>
              {history.isLoading ? <LoadingBlock label="Loading the gold chart" /> : null}
              {history.error ? (
                <p className="text-sm text-destructive">{isApiError(history.error) ? history.error.message : "The gold chart could not be loaded."}</p>
              ) : null}
              {!history.isLoading && !history.error && points.length < 2 ? (
                <p className="text-sm text-muted-foreground">The chart appears after two stored ledger quotes. The current quote is {formatUnit(price.data.pricePerGram)} {price.data.currency}/g.</p>
              ) : null}
              {points.length >= 2 ? <PriceChart points={points} height={220} /> : null}
            </Panel>
          </div>
        </div>
        <BuyRail pricePerGram={price.data.pricePerGram} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ActivityList
          title="Recent redemptions"
          empty="No redemptions yet."
          rows={redemptions.data?.transactions ?? []}
          loading={redemptions.isLoading}
          error={redemptions.error}
          mode="redemption"
        />
        <ActivityList
          title="Recent purchases"
          empty="No purchases yet."
          rows={purchases.data?.transactions ?? []}
          loading={purchases.isLoading}
          error={purchases.error}
          mode="purchase"
        />
      </div>
    </div>
  );
}

function ActivityList({
  title,
  empty,
  rows,
  loading,
  error,
  mode,
}: {
  title: string;
  empty: string;
  rows: Transaction[];
  loading: boolean;
  error: unknown;
  mode: "purchase" | "redemption";
}) {
  return (
    <Panel
      title={title}
      action={
        <Button asChild size="sm">
          <Link to="/transactions">View all</Link>
        </Button>
      }
    >
      {loading ? <LoadingBlock label="Loading activity" /> : null}
      {error ? <p className="text-sm text-destructive">{isApiError(error) ? error.message : "Activity could not be loaded."}</p> : null}
      {!loading && !error && rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3 border-b border-border/70 pb-3 last:border-0">
            <div>
              <p className="text-sm font-medium">{mode === "purchase" ? "Buy" : "Redeem gold"}</p>
              <p className="text-xs text-muted-foreground">{formatDate(row.createdAt)}</p>
            </div>
            <p className="num text-sm">{formatGrams(row.quantityGrams)} g</p>
            {mode === "purchase" ? <p className="num text-sm">{formatUsd(row.amount, row.currency)}</p> : null}
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusClass(row.status)}`}>{statusLabel(row.status)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
