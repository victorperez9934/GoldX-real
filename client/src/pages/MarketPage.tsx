import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/AuthProvider";
import { HoldingsChart } from "@/components/gold/HoldingsChart";
import { PriceChart, type PricePoint } from "@/components/gold/PriceChart";
import { LoadingBlock, MetricCard } from "@/components/feedback/StatePanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, isApiError } from "@/lib/api";
import { networkNames, useChainAccounts, verifiedAccount } from "@/lib/chainLink";
import { compareDecimal, multiplyDecimal } from "@/lib/decimal";
import { formatDate, formatGrams, formatUnit, formatUsd } from "@/lib/format";
import { holdingsSeries } from "@/lib/holdings";
import type { ChainNetwork, PriceQuote } from "@/lib/types";

const gramsPerTroyOunce = "31.1034768";

const weightRows = [
  { label: "1 gram", grams: "1" },
  { label: "10 grams", grams: "10" },
  { label: "100 grams", grams: "100" },
  { label: "1 kilogram", grams: "1000" },
] as const;

function pricePoints(quotes: { quotedAt: string; pricePerGram: string }[]): PricePoint[] {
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
          label: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric" }).format(at),
          price,
        },
      ];
    });
}

function extreme(quotes: PriceQuote[], pick: "min" | "max") {
  return quotes.reduce<PriceQuote | null>((best, quote) => {
    if (!best) {
      return quote;
    }

    const order = compareDecimal(quote.pricePerGram, best.pricePerGram);
    if (order === null) {
      return best;
    }

    return pick === "min" ? (order < 0 ? quote : best) : order > 0 ? quote : best;
  }, null);
}

function usdForGrams(pricePerGram: string, grams: string) {
  return multiplyDecimal(pricePerGram, grams, 2);
}

export function MarketPage() {
  const linked = verifiedAccount(useChainAccounts());
  return <MarketView linked={linked} />;
}

function MarketView({ linked }: { linked: { network: ChainNetwork; address: string } | null }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const disconnect = useMutation({
    mutationFn: () => api.chainDisconnect(linked?.network ?? "ETHEREUM"),
    onSuccess: (saved) => {
      const network = saved.account?.network ?? linked?.network;
      if (network) {
        queryClient.setQueryData(["chain-account", network], saved);
      }
    },
  });
  const online = useQuery({
    queryKey: ["online-price"],
    queryFn: () => api.onlinePrice(),
    refetchInterval: 60_000,
  });
  const premium = useQuery({
    queryKey: ["premium"],
    queryFn: () => api.premium(),
    refetchInterval: 60_000,
  });
  const ledger = useQuery({ queryKey: ["price"], queryFn: () => api.price() });
  const history = useQuery({ queryKey: ["price-history"], queryFn: () => api.priceHistory(100) });
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => api.wallet() });
  const movements = useQuery({
    queryKey: ["transactions", { limit: 100, offset: 0, type: "", status: "" }],
    queryFn: () => api.transactions({ limit: 100, offset: 0 }),
  });
  const quotes = [...(history.data ?? [])].sort((left, right) => Date.parse(right.quotedAt) - Date.parse(left.quotedAt));
  const points = pricePoints(history.data ?? []);
  const low = extreme(quotes, "min");
  const high = extreme(quotes, "max");
  const spot = online.data;
  const book = ledger.data;
  const spread = premium.data;
  const holdingGrams = wallet.data?.goldBalance;
  const onlineHolding = spot && holdingGrams ? usdForGrams(spot.pricePerGram, holdingGrams) : null;
  const ledgerHolding = book && holdingGrams ? usdForGrams(book.pricePerGram, holdingGrams) : null;
  const series =
    wallet.data && movements.data
      ? holdingsSeries({
          balance: wallet.data.goldBalance,
          transactions: movements.data.transactions,
          total: movements.data.total,
          openedAt: user?.createdAt,
        })
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-primary uppercase">Market</p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight">Gold market</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            XAU is quoted here in US dollars per troy ounce, then converted at 31.1034768 grams per troy ounce. The
            online spot refreshes about once a minute. Buy and redeem orders still use the ledger price.
          </p>
        </div>
        {linked ? (
          <Button type="button" variant="outline" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
            {disconnect.isPending ? "Disconnecting" : "Disconnect wallet"}
          </Button>
        ) : null}
      </div>
      {disconnect.isError ? (
        <p className="text-sm text-destructive">
          {isApiError(disconnect.error) ? disconnect.error.message : "The wallet could not be disconnected."}
        </p>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Online spot"
          value={spot ? formatUsd(spot.pricePerTroyOunce, spot.currency) : online.isLoading ? "Loading" : "Unavailable"}
          detail={spot ? `${formatUnit(spot.pricePerGram)} ${spot.currency} per gram` : "USD per troy ounce"}
        />
        <MetricCard
          label="Ledger quote"
          value={book ? formatUsd(book.pricePerTroyOunce, book.currency) : ledger.isLoading ? "Loading" : "Unavailable"}
          detail={book ? `${book.source} · ${formatUnit(book.pricePerGram)} ${book.currency}/g` : "Used for purchases and redemptions"}
        />
        <MetricCard
          label="Premium to spot"
          value={spread ? `${spread.premiumPercent}%` : premium.isLoading ? "Loading" : "Unavailable"}
          detail={
            spread
              ? `${formatUsd(spread.premiumPerTroyOunce, spread.currency)} per troy ounce · ${formatUsd(spread.premiumPerGram, spread.currency)} per gram`
              : "Ledger quote minus the online spot"
          }
        />
        <MetricCard
          label="Holding at spot"
          value={onlineHolding ? formatUsd(onlineHolding, spot?.currency) : wallet.isLoading || online.isLoading ? "Loading" : "Unavailable"}
          detail={
            wallet.data
              ? `${formatGrams(wallet.data.goldBalance)} g on the ledger${ledgerHolding ? ` · ${formatUsd(ledgerHolding, book?.currency)} at the ledger quote` : ""}`
              : "Valued with the online gram price"
          }
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Spot quote</CardTitle>
            <CardDescription>
              {spot
                ? `${spot.label} Quoted ${formatDate(spot.quotedAt)} from ${spot.source}.`
                : "The current online ounce price, converted into grams."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {online.isLoading ? <LoadingBlock label="Loading the online spot" /> : null}
            {online.error ? (
              <p className="text-sm text-destructive">
                {isApiError(online.error) ? online.error.message : "The online spot price could not be loaded."}
              </p>
            ) : null}
            {spot ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                <Fact term="Metal" detail="Gold" />
                <Fact term="Symbol" detail="XAU" />
                <Fact term="Currency" detail={spot.currency} />
                <Fact term="Source" detail={spot.source} />
                <Fact term="Quoted" detail={formatDate(spot.quotedAt)} />
                <Fact term="Refresh" detail="About once a minute" />
                <Fact term="Per troy ounce" detail={formatUsd(spot.pricePerTroyOunce, spot.currency)} />
                <Fact term="Per gram" detail={`${formatUnit(spot.pricePerGram)} ${spot.currency}`} />
                <Fact term="Troy ounce" detail={`${gramsPerTroyOunce} grams`} />
                <Fact term="Ledger token" detail="1 GLDX = 1 gram" />
                <Fact term="Premium" detail={spread ? `${spread.premiumPercent}% · ${spread.direction.toLowerCase()}` : "Loading"} />
              </dl>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Weight prices</CardTitle>
            <CardDescription>The same online gram price applied to standard weights. These are not purchase quotes.</CardDescription>
          </CardHeader>
          <CardContent>
            {spot ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                    <tr className="border-b border-border">
                      <th className="py-3 font-medium">Weight</th>
                      <th className="py-3 font-medium">Grams</th>
                      <th className="py-3 text-right font-medium">USD</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-border/80">
                      <td className="py-3">1 troy ounce</td>
                      <td className="num py-3">{gramsPerTroyOunce}</td>
                      <td className="num py-3 text-right">{formatUsd(spot.pricePerTroyOunce, spot.currency)}</td>
                    </tr>
                    {weightRows.map((row) => {
                      const amount = usdForGrams(spot.pricePerGram, row.grams);
                      return (
                        <tr key={row.label} className="border-b border-border/80">
                          <td className="py-3">{row.label}</td>
                          <td className="num py-3">{formatGrams(row.grams)}</td>
                          <td className="num py-3 text-right">{amount ? formatUsd(amount, spot.currency) : "Unavailable"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Weight prices appear when the online spot is loaded.</p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <MetricCard
          label="Stored low"
          value={low ? `${formatUnit(low.pricePerGram)} ${low.currency}/g` : history.isLoading ? "Loading" : "No quotes"}
          detail={low ? `${low.source} · ${formatDate(low.quotedAt)}` : "Lowest gram price in the stored history"}
        />
        <MetricCard
          label="Stored high"
          value={high ? `${formatUnit(high.pricePerGram)} ${high.currency}/g` : history.isLoading ? "Loading" : "No quotes"}
          detail={high ? `${high.source} · ${formatDate(high.quotedAt)}` : "Highest gram price in the stored history"}
        />
        <MetricCard
          label="Stored quotes"
          value={history.data ? String(history.data.length) : history.isLoading ? "Loading" : "0"}
          detail="Up to the latest 100 rows. This range is not a 24-hour market range."
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Stored gram prices</CardTitle>
          <CardDescription>
            Ledger price history in USD per gram. The line is these rows, not the live spot ticks.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {history.isLoading ? <LoadingBlock label="Loading the gold chart" /> : null}
          {history.error ? (
            <p className="text-sm text-destructive">
              {isApiError(history.error) ? history.error.message : "The gold chart could not be loaded."}
            </p>
          ) : null}
          {!history.isLoading && !history.error && points.length < 2 ? (
            <p className="text-sm leading-6 text-muted-foreground">
              {points.length === 1 ? "One stored quote is on record. The line appears after a second quote." : "No stored gold quotes yet."}
            </p>
          ) : null}
          {points.length >= 2 ? <PriceChart points={points} /> : null}
          {quotes.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 font-medium">Quoted</th>
                    <th className="py-3 font-medium">Source</th>
                    <th className="py-3 text-right font-medium">USD / g</th>
                    <th className="py-3 text-right font-medium">USD / troy oz</th>
                  </tr>
                </thead>
                <tbody>
                  {quotes.slice(0, 12).map((quote) => (
                    <tr key={`${quote.source}-${quote.quotedAt}`} className="border-b border-border/80">
                      <td className="py-3 text-muted-foreground">{formatDate(quote.quotedAt)}</td>
                      <td className="py-3">{quote.source}</td>
                      <td className="num py-3 text-right">{formatUnit(quote.pricePerGram)}</td>
                      <td className="num py-3 text-right">{formatUsd(quote.pricePerTroyOunce, quote.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {quotes.length > 12 ? (
            <p className="text-xs text-muted-foreground">The table shows the 12 latest stored quotes. The chart uses the loaded series.</p>
          ) : null}
        </CardContent>
      </Card>

      <section className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">This holding</CardTitle>
            <CardDescription>Ledger grams valued at the online gram price and at the ledger quote.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {wallet.isLoading ? <LoadingBlock label="Loading the holding" /> : null}
            {wallet.data ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                <Fact term="Gold" detail={`${formatGrams(wallet.data.goldBalance)} g`} />
                <Fact term="Available" detail={`${formatGrams(wallet.data.availableGold)} g`} />
                <Fact term="Locked" detail={`${formatGrams(wallet.data.lockedGold)} g`} />
                <Fact term="At online spot" detail={onlineHolding ? formatUsd(onlineHolding, spot?.currency) : "Unavailable"} />
                <Fact term="At ledger quote" detail={ledgerHolding ? formatUsd(ledgerHolding, book?.currency) : "Unavailable"} />
                <Fact term="Payment balance" detail={formatUsd(wallet.data.paymentBalance, wallet.data.currency)} />
              </dl>
            ) : null}
            <p className="leading-6 text-muted-foreground">
              Locked grams are reserved by an open redemption. The payment balance is simulated.
              {linked
                ? ` The on-chain balance of ${linked.address} on ${networkNames[linked.network]} is not observed.`
                : " No external wallet is linked, and the spot price does not use one."}
            </p>
            {linked ? <Badge tone="VERIFIED">VERIFIED</Badge> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Gold portfolio</CardTitle>
            <CardDescription>Completed purchases and redemptions, measured in grams on the ledger.</CardDescription>
          </CardHeader>
          <CardContent>
            {movements.isLoading || wallet.isLoading ? <LoadingBlock label="Loading holdings history" /> : null}
            {movements.error || wallet.error ? <p className="text-sm text-destructive">The holdings chart could not be loaded.</p> : null}
            {series?.unreliable ? (
              <p className="text-sm leading-6 text-muted-foreground">
                A transfer is in this history, so the gram path is not reconstructed here. The balance above is still the wallet balance.
              </p>
            ) : null}
            {series && !series.unreliable && series.points.length < 2 ? (
              <p className="text-sm leading-6 text-muted-foreground">
                {wallet.data && compareDecimal(wallet.data.goldBalance, "0") === 1
                  ? "One balance is on the ledger. The chart appears after a completed purchase or redemption."
                  : "No completed gold movements yet."}
              </p>
            ) : null}
            {series && !series.unreliable && series.points.length >= 2 ? <HoldingsChart points={series.points} /> : null}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function Fact({ term, detail }: { term: string; detail: string }) {
  return (
    <div>
      <dt className="text-xs tracking-wide text-muted-foreground uppercase">{term}</dt>
      <dd className="mt-1 break-all">{detail}</dd>
    </div>
  );
}
