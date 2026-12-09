import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { networkNames, useChainAccounts, verifiedAccount } from "@/lib/chainLink";
import { compareDecimal, divideDecimal, isPurchaseQuantity, multiplyDecimal, trimDecimal } from "@/lib/decimal";
import { formatCoin, formatDate, formatGrams, formatRate, formatUnit, formatUsd } from "@/lib/format";
import { ChevronDown, ChevronUp } from "lucide-react";
import { LoadingBlock, StatePanel } from "@/components/feedback/StatePanel";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import type { PremiumAsset, Wallet } from "@/lib/types";

type SwapSide = "USD" | "GLDX" | "COIN";

const fallbackNetworks: { asset: PremiumAsset; symbol: string; networkName: string; rateUsd: string | null }[] = [
  { asset: "ETH", symbol: "ETH", networkName: "Ethereum", rateUsd: null },
  { asset: "SOL", symbol: "SOL", networkName: "Solana", rateUsd: null },
  { asset: "BTC", symbol: "BTC", networkName: "Bitcoin", rateUsd: null },
  { asset: "POL", symbol: "POL", networkName: "Polygon", rateUsd: null },
];

function shortAddress(value: string) {
  return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
}

function ConnectWalletNotice() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Token</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Please connect a wallet</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
          The GLDX page stays closed until a wallet is connected. Connecting proves the address. It does not send GLDX or create an on-chain balance.
        </p>
      </div>
      <Button asChild>
        <Link to="/wallet?next=/token">Connect wallet</Link>
      </Button>
    </div>
  );
}

function useDebounced(value: string, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function isMoneyInput(value: string) {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value.trim()) && compareDecimal(value, "0") === 1;
}

function isPositiveDecimal(value: string) {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(value.trim()) && compareDecimal(value, "0") === 1;
}

function TokenSwap({ holding }: { holding: Wallet }) {
  const queryClient = useQueryClient();
  const [networkAsset, setNetworkAsset] = useState<PremiumAsset>("ETH");
  const [payAsset, setPayAsset] = useState<SwapSide>("USD");
  const [receiveAsset, setReceiveAsset] = useState<SwapSide>("GLDX");
  const [amount, setAmount] = useState("");
  const [open, setOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const access = useQuery({ queryKey: ["premium-access"], queryFn: () => api.premiumAccess() });
  const networks =
    access.data?.assets.map((asset) => ({
      asset: asset.asset,
      symbol: asset.symbol,
      networkName: asset.networkName,
      rateUsd: asset.amounts.find((entry) => entry.plan === "MONTHLY")?.rateUsd ?? null,
    })) ?? fallbackNetworks;
  const network = networks.find((item) => item.asset === networkAsset) ?? networks[0];
  const payingUsd = payAsset === "USD" && receiveAsset === "GLDX";
  const price = useQuery({ queryKey: ["price"], queryFn: () => api.price() });
  const kyc = useQuery({ queryKey: ["kyc"], queryFn: () => api.kyc() });
  const grams = payingUsd
    ? price.data && isMoneyInput(amount)
      ? trimDecimal(divideDecimal(amount.trim(), price.data.pricePerGram, 8) ?? "")
      : ""
    : payAsset === "GLDX" && isPurchaseQuantity(amount.trim())
      ? amount.trim()
      : "";
  const debounced = useDebounced(isPurchaseQuantity(grams) ? grams : "", 350);
  const quote = useQuery({
    queryKey: ["calculate", debounced],
    queryFn: () => api.calculate(debounced),
    enabled: debounced.length > 0,
  });
  const purchase = useMutation({
    mutationFn: () => api.purchase(debounced, idempotencyKey),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["wallet"] });
      await queryClient.invalidateQueries({ queryKey: ["transactions"] });
      await queryClient.invalidateQueries({ queryKey: ["wallet-history"] });
    },
  });
  const ready = Boolean(quote.data && quote.data.quantityGrams === debounced && grams === debounced);
  const affordable = ready && quote.data ? compareDecimal(holding.paymentBalance, quote.data.total) !== -1 : false;
  const kycApproved = kyc.data?.status === "APPROVED";

  function label(side: SwapSide) {
    if (side === "COIN") {
      return network?.symbol ?? "Coin";
    }
    return side;
  }

  function balance(side: SwapSide) {
    if (side === "USD") {
      return formatUsd(holding.paymentBalance, holding.currency);
    }
    if (side === "GLDX") {
      return formatGrams(holding.goldBalance);
    }
    return "not on the ledger";
  }

  function choosePay(next: SwapSide) {
    setPayAsset(next);
    if (next === receiveAsset) {
      setReceiveAsset(next === "GLDX" ? "USD" : "GLDX");
    }
    setAmount("");
  }

  function chooseReceive(next: SwapSide) {
    setReceiveAsset(next);
    if (next === payAsset) {
      setPayAsset(next === "GLDX" ? "USD" : "GLDX");
    }
    setAmount("");
  }

  function step(direction: 1 | -1) {
    const order: SwapSide[] = ["USD", "COIN", "GLDX"];
    const next = order[(order.indexOf(payAsset) + direction + order.length) % order.length];
    choosePay(next);
  }

  const coinAmount = network?.rateUsd && isPositiveDecimal(amount) ? trimDecimal(multiplyDecimal(amount.trim(), network.rateUsd, 8) ?? "") : "";
  const coinGrams = coinAmount && price.data ? trimDecimal(divideDecimal(coinAmount, price.data.pricePerGram, 8) ?? "") : "";
  const coinFromUsd = network?.rateUsd && isMoneyInput(amount) ? trimDecimal(divideDecimal(amount.trim(), network.rateUsd, 8) ?? "") : "";
  const quotedCoin =
    payAsset === "GLDX" && receiveAsset === "COIN" && ready && quote.data && network?.rateUsd
      ? trimDecimal(divideDecimal(quote.data.amount, network.rateUsd, 8) ?? "")
      : "";

  function closeDialog() {
    if (purchase.isPending) {
      return;
    }
    setOpen(false);
    if (purchase.isSuccess) {
      setAmount("");
    }
    purchase.reset();
  }

  function review() {
    if (!payingUsd || !ready || !kycApproved || !affordable) {
      return;
    }
    purchase.reset();
    setIdempotencyKey(`gldx-${crypto.randomUUID()}`);
    setOpen(true);
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="font-medium">Swap</h2>
      <p className="mt-1 text-sm text-muted-foreground">Choose a network. Paying dollars credits GLDX on the ledger. The other networks are quotes only.</p>
      <label className="mt-5 block text-xs text-muted-foreground" htmlFor="swap-network">
        Network
      </label>
      <Select
        id="swap-network"
        className="mt-2"
        value={network?.asset ?? "ETH"}
        onChange={(event) => {
          setNetworkAsset(event.target.value as PremiumAsset);
          setAmount("");
        }}
      >
        {networks.map((item) => (
          <option key={item.asset} value={item.asset}>
            {item.networkName} · {item.symbol}
          </option>
        ))}
      </Select>
      <label className="mt-5 block text-xs text-muted-foreground" htmlFor="swap-amount">
        You pay
      </label>
      <div className="mt-2 rounded-xl border border-border bg-background/40 p-3">
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <Select id="swap-pay-asset" aria-label="Asset you pay" value={payAsset} onChange={(event) => choosePay(event.target.value as SwapSide)} className="h-9 w-28">
            <option value="USD">USD</option>
            <option value="COIN">{label("COIN")}</option>
            <option value="GLDX">GLDX</option>
          </Select>
          <span className="num">Balance {balance(payAsset)}</span>
        </div>
        <input
          id="swap-amount"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="0.00"
          className="num mt-2 h-12 w-full bg-transparent text-right text-2xl outline-none"
        />
      </div>
      <div className="flex justify-center gap-2 py-2">
        <button
          type="button"
          aria-label="Move the lower asset up"
          onClick={() => step(-1)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-accent disabled:opacity-40"
        >
          <ChevronUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Move the upper asset down"
          onClick={() => step(1)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-accent disabled:opacity-40"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>
      <div className="rounded-xl border border-gold/40 bg-gold/10 p-3">
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <Select
            id="swap-receive-asset"
            aria-label="Asset you receive"
            value={receiveAsset}
            onChange={(event) => chooseReceive(event.target.value as SwapSide)}
            className="h-9 w-28"
          >
            <option value="USD">USD</option>
            <option value="COIN">{label("COIN")}</option>
            <option value="GLDX">GLDX</option>
          </Select>
          <span className="num">Balance {balance(receiveAsset)}</span>
        </div>
        <p className="num mt-2 text-right text-2xl">
          {payingUsd && ready && quote.data
            ? formatGrams(quote.data.quantityGrams)
            : payAsset === "COIN" && receiveAsset === "GLDX" && coinGrams
              ? formatGrams(coinGrams)
              : payAsset === "COIN" && receiveAsset === "USD" && coinAmount
                ? formatUsd(coinAmount)
                : payAsset === "USD" && receiveAsset === "COIN" && coinFromUsd
                  ? formatCoin(coinFromUsd)
                  : payAsset === "GLDX" && receiveAsset === "USD" && ready && quote.data
                    ? formatUsd(quote.data.amount, quote.data.currency)
                    : payAsset === "GLDX" && receiveAsset === "COIN" && quotedCoin
                      ? formatCoin(quotedCoin)
                      : "0"}
        </p>
      </div>
      <div className="mt-4 space-y-2 text-sm text-muted-foreground">
        <p>{price.data ? `Ledger quote ${formatUnit(price.data.pricePerGram)} ${price.data.currency} per gram` : "Loading the ledger quote"}</p>
        {ready && quote.data ? (
          <p>
            Fee {formatUsd(quote.data.fee, quote.data.currency)}. Total {formatUsd(quote.data.total, quote.data.currency)}.
          </p>
        ) : null}
        {quote.isFetching ? <LoadingBlock label="Quoting the swap" /> : null}
        {quote.error ? <p className="text-destructive">{isApiError(quote.error) ? quote.error.message : "The quote could not be calculated."}</p> : null}
        {payingUsd && kyc.data && !kycApproved ? <p>Simulated KYC must be approved before this swap.</p> : null}
        {payingUsd && ready && !affordable ? <p>The simulated payment balance is too low for this total.</p> : null}
        {network?.rateUsd ? <p>{label("COIN")} on {network.networkName} is about {formatRate(network.rateUsd)} each.</p> : <p>The {network?.networkName ?? "network"} price is unavailable.</p>}
        {!payingUsd ? <p>Only a dollar payment is posted as GLDX. This network quote is not a transfer.</p> : null}
      </div>
      <Button type="button" className="mt-4 h-11 w-full" disabled={!payingUsd || !ready || !kycApproved || !affordable} onClick={review}>
        Swap
      </Button>
      <Dialog
        open={open}
        title={purchase.isSuccess ? "Swap recorded" : "Confirm swap"}
        description={
          purchase.data
            ? purchase.data.disclaimer
            : "Confirming posts this gram quantity. The ledger debits the simulated payment balance and credits GLDX."
        }
        onClose={closeDialog}
      >
        {quote.data ? (
          <div className="space-y-3 text-sm">
            <p>You pay {formatUsd(quote.data.total, quote.data.currency)}</p>
            <p>You receive {formatGrams(quote.data.quantityGrams)} GLDX</p>
            <p className="text-muted-foreground">Fee {formatUsd(quote.data.fee, quote.data.currency)}. This is not an on-chain swap.</p>
            {purchase.error ? <p className="text-destructive">{isApiError(purchase.error) ? purchase.error.message : "The swap could not be posted."}</p> : null}
            {purchase.isSuccess ? (
              <Button type="button" onClick={closeDialog}>Close</Button>
            ) : (
              <div className="flex gap-2">
                <Button type="button" disabled={purchase.isPending} onClick={() => purchase.mutate()}>
                  {purchase.isPending ? "Posting swap" : "Confirm swap"}
                </Button>
                <Button type="button" variant="outline" disabled={purchase.isPending} onClick={closeDialog}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-background/40 px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="num mt-1 text-sm">{value}</p>
    </div>
  );
}

export function TokenPage() {
  const accounts = useChainAccounts();
  const linked = verifiedAccount(accounts);
  const accountsPending = accounts.some((query) => query.isPending);
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => api.wallet(), enabled: Boolean(linked) });
  const chain = useQuery({ queryKey: ["chain-status"], queryFn: () => api.chainStatus(), enabled: Boolean(linked) });

  if (accountsPending) {
    return <LoadingBlock label="Checking the wallet" />;
  }

  if (!linked) {
    return <ConnectWalletNotice />;
  }

  if (wallet.isLoading) {
    return <LoadingBlock label="Loading GLDX" />;
  }

  if (wallet.error || !wallet.data) {
    return (
      <StatePanel
        title="Token unavailable"
        description={isApiError(wallet.error) ? wallet.error.message : "The GLDX balance could not be loaded."}
      />
    );
  }

  const holding = wallet.data;
  const contract = chain.data?.tokenAddress ?? null;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Token</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">GLDX</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          GoldX Gold Token. One GLDX is one gram on the ledger. This page opens because {shortAddress(linked.address)} is connected on {networkNames[linked.network]}.
        </p>
      </div>

      <section className="rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/25 via-card to-card p-5">
        <p className="text-sm text-muted-foreground">Your GLDX</p>
        <p className="num mt-3 font-serif text-4xl">{formatGrams(holding.goldBalance)} GLDX</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {formatGrams(holding.availableGold)} available · {formatGrams(holding.lockedGold)} locked. This is the ledger balance, not an on-chain balance.
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="Symbol" value="GLDX" />
        <Fact label="Name" value="GoldX Gold Token" />
        <Fact label="Backing" value="1 GLDX = 1 gram" />
        <Fact label="Decimals" value={chain.data ? String(chain.data.decimals) : "18"} />
        <Fact label="Standard" value={chain.data?.standard ?? "ERC-20"} />
        <Fact label="Contract" value={contract ?? "Not issued"} />
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 text-sm leading-6">
        <h2 className="font-medium">Connected wallet</h2>
        <p className="num mt-3 break-all text-muted-foreground">{linked.address}</p>
        <p className="mt-2 text-muted-foreground">
          {networkNames[linked.network]}
          {linked.verifiedAt ? ` · verified ${formatDate(linked.verifiedAt)}` : ""}. The signature proved this address. It did not transfer GLDX.
        </p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 text-sm leading-6 text-muted-foreground">
        <h2 className="font-medium text-foreground">Launch</h2>
        <p className="mt-3">
          {chain.isLoading
            ? "Checking whether a contract is published."
            : chain.data?.disclaimer ?? "Chain status could not be loaded."}
        </p>
        {chain.error ? (
          <p className="mt-2 text-destructive">{isApiError(chain.error) ? chain.error.message : "Chain status could not be loaded."}</p>
        ) : null}
        <p className="mt-3">A purchase credits GLDX on the ledger. A redemption locks or burns it there. The connected wallet does not hold that balance on a chain.</p>
      </section>
      </div>
      <TokenSwap holding={holding} />
    </div>
  );
}
