import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoadingBlock, StatePanel } from "@/components/feedback/StatePanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { api, isApiError } from "@/lib/api";
import { useChainAccounts, verifiedAccount } from "@/lib/chainLink";
import { formatCoin, formatDate, formatRate, formatUsd } from "@/lib/format";
import { sendSolPayment, solanaProvider } from "@/lib/solanaPay";
import type { PremiumAsset, PremiumPlan, PremiumQuote } from "@/lib/types";
import { ensureChain, requestWalletAccount, sendNativePayment, WalletConnectError } from "@/lib/wallet";
import { discoverWallets } from "@/lib/wallets";

function shortAddress(value: string) {
  return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
}

function formatUsdLabel(value: string | undefined) {
  return value ? formatUsd(value) : "—";
}

function ConnectWalletNotice() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Premium</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Please connect a wallet</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
          Premium stays closed until a wallet is connected. Connecting proves the address. It does not send cryptocurrency.
        </p>
      </div>
      <Button asChild>
        <Link to="/wallet">Connect wallet</Link>
      </Button>
    </div>
  );
}

export function PremiumPage() {
  const queryClient = useQueryClient();
  const access = useQuery({ queryKey: ["premium-access"], queryFn: () => api.premiumAccess() });
  const accounts = useChainAccounts();
  const linked = verifiedAccount(accounts);
  const [plan, setPlan] = useState<PremiumPlan>("MONTHLY");
  const [asset, setAsset] = useState<PremiumAsset>("ETH");
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<PremiumQuote | null>(null);
  const [reference, setReference] = useState("");

  const accountsPending = accounts.some((query) => query.isPending);

  if (accountsPending) {
    return <LoadingBlock label="Loading premium access" />;
  }

  if (!linked) {
    return <ConnectWalletNotice />;
  }

  if (access.isLoading) {
    return <LoadingBlock label="Loading premium access" />;
  }

  if (access.error || !access.data) {
    return (
      <StatePanel
        title="Premium unavailable"
        description={isApiError(access.error) ? access.error.message : "Premium access could not be loaded."}
      />
    );
  }

  const offer = access.data;
  const selectedPlan = offer.plans.find((item) => item.plan === plan) ?? offer.plans[0];
  const selectedAsset = offer.assets.find((item) => item.asset === asset) ?? offer.assets[0];
  const selectedAmount = selectedAsset?.amounts.find((item) => item.plan === selectedPlan?.plan) ?? null;
  const needsReference = selectedAsset?.asset === "BTC" || (selectedAsset?.asset === "SOL" && !solanaProvider());
  const coinText = selectedAmount && selectedAsset ? `${formatCoin(selectedAmount.displayAmount)} ${selectedAsset.symbol}` : null;
  const canPay =
    Boolean(selectedAsset?.payable && selectedAmount) &&
    !((selectedAsset?.asset === "ETH" || selectedAsset?.asset === "POL") && !linked);

  async function confirm(quote: PremiumQuote, txHash: string) {
    setMessage("Waiting for the network to confirm the transfer.");

    for (let attempt = 0; attempt < 12; attempt += 1) {
      try {
        await api.confirmPremiumPayment({ quoteId: quote.quoteId, txHash });
        await queryClient.invalidateQueries({ queryKey: ["premium-access"] });
        setInvoice(null);
        setReference("");
        setMessage(null);
        return;
      } catch (error) {
        if (isApiError(error) && error.code === "PAYMENT_PENDING" && attempt < 11) {
          await new Promise((resolve) => setTimeout(resolve, 5000));
          continue;
        }

        throw error;
      }
    }
  }

  async function pay() {
    if (!selectedPlan || !selectedAsset) {
      return;
    }

    setPaying(true);
    setMessage(null);

    try {
      const quote = invoice?.plan === selectedPlan.plan && invoice.asset === selectedAsset.asset
        ? invoice
        : await api.createPremiumQuote({ plan: selectedPlan.plan, asset: selectedAsset.asset });
      setInvoice(quote);

      if (!quote.treasury || (quote.chainId === null && selectedAsset.asset !== "SOL")) {
        setMessage("Send the exact amount to the receiving address, then submit the transaction id.");
        return;
      }

      if (selectedAsset.asset === "ETH" || selectedAsset.asset === "POL") {
        if (!linked || quote.chainId === null || !quote.treasury) {
          throw new WalletConnectError("WALLET_REQUIRED", "Verify an Ethereum wallet before paying in ETH or POL.");
        }

        const wallets = await discoverWallets();

        if (wallets.length === 0) {
          throw new WalletConnectError("NO_WALLET", "No browser wallet was found.");
        }

        let opened: { provider: (typeof wallets)[number]["provider"]; address: string } | null = null;

        for (const wallet of wallets) {
          const found = await wallet.provider.request({ method: "eth_accounts" });
          const match = Array.isArray(found)
            ? found.find((account) => String(account).toLowerCase() === linked.address.toLowerCase())
            : undefined;

          if (typeof match === "string") {
            opened = { provider: wallet.provider, address: match };
            break;
          }
        }

        if (!opened) {
          const requested = await requestWalletAccount(wallets[0].provider);

          if (requested.address.toLowerCase() !== linked.address.toLowerCase()) {
            throw new WalletConnectError("WRONG_ACCOUNT", "Switch the wallet to the verified address before paying.");
          }

          opened = requested;
        }

        await ensureChain(opened.provider, quote.chainId);
        const txHash = await sendNativePayment(opened.provider, opened.address, quote.treasury, quote.minorUnits);
        await confirm(quote, txHash);
        return;
      }

      if (selectedAsset.asset === "SOL" && quote.treasury && solanaProvider()) {
        const signature = await sendSolPayment(quote.treasury, quote.minorUnits);
        await confirm(quote, signature);
        return;
      }

      setMessage("Send the exact amount to the receiving address, then submit the transaction id.");
    } catch (error) {
      if (error instanceof WalletConnectError || isApiError(error)) {
        setMessage(error.message);
      } else {
        setMessage("The premium payment could not be confirmed.");
      }
    } finally {
      setPaying(false);
    }
  }

  async function submitReference() {
    if (!invoice || reference.trim().length === 0) {
      return;
    }

    setPaying(true);
    setMessage(null);

    try {
      await confirm(invoice, reference.trim());
    } catch (error) {
      setMessage(isApiError(error) ? error.message : "The premium payment could not be confirmed.");
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Premium</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Premium access</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Monthly, 6 monthly, and yearly access have one price in US dollars. Choose the network, then pay that same price in its coin.
          The crypto amount is locked for 10 minutes from the current spot rate. GoldX does not sign the transfer, and the gold ledger does not change.
        </p>
      </div>

      {offer.active && offer.payment ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Premium is active</CardTitle>
            <CardDescription>
              {offer.plans.find((item) => item.plan === offer.payment?.plan)?.label ?? "Premium"} access lasts until {formatDate(offer.payment.expiresAt)}. Paid {formatCoin(offer.payment.displayAmount)} {offer.payment.symbol}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/">Open the desk</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">{selectedPlan?.label ?? "Premium"}</CardTitle>
          <CardDescription>
            {coinText && selectedAmount
              ? `${formatUsdLabel(selectedPlan?.usdAmount)} is about ${coinText} on ${selectedAsset?.networkName ?? "the selected network"} at ${formatRate(selectedAmount.rateUsd)} each. The wallet still sends the exact amount. Network fees are extra.`
              : "The dollar price for this coin could not be loaded."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 text-sm">
          <div>
            <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Period</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              {offer.plans.map((item) => (
                <button
                  key={item.plan}
                  type="button"
                  onClick={() => {
                    setPlan(item.plan);
                    setInvoice(null);
                  }}
                  className={`rounded-md border px-4 py-3 text-left ${item.plan === selectedPlan?.plan ? "border-primary bg-accent" : "border-border hover:bg-muted"}`}
                >
                  <span className="block text-sm text-muted-foreground">{item.label}</span>
                  <span className="num mt-1 block font-serif text-2xl">{formatUsdLabel(item.usdAmount)}</span>
                </button>
              ))}
            </div>
          </div>
          <Field
            label="Network"
            htmlFor="premium-network"
            hint="Ethereum pays in ETH, Polygon in POL, Solana in SOL, and Bitcoin in BTC. The transfer is checked only on the network you choose."
          >
            <Select
              id="premium-network"
              value={selectedAsset?.asset ?? "ETH"}
              onChange={(event) => {
                setAsset(event.target.value as PremiumAsset);
                setInvoice(null);
              }}
            >
              {offer.assets.map((item) => (
                <option key={item.asset} value={item.asset}>
                  {item.networkName} · {item.symbol}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Pay with</p>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {offer.assets.map((item) => {
                const amount = item.amounts.find((entry) => entry.plan === selectedPlan?.plan);
                return (
                  <button
                    key={item.asset}
                    type="button"
                    onClick={() => {
                      setAsset(item.asset);
                      setInvoice(null);
                    }}
                    className={`rounded-md border px-4 py-3 text-left ${item.asset === selectedAsset?.asset ? "border-primary bg-accent" : "border-border hover:bg-muted"}`}
                  >
                    <span className="block text-sm">{item.name}</span>
                    <span className="num mt-1 block truncate font-serif text-lg">
                      {amount ? formatCoin(amount.displayAmount) : "—"}
                    </span>
                    <span className="text-xs text-muted-foreground">{item.symbol}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="num font-serif text-4xl">{formatUsdLabel(selectedPlan?.usdAmount)}</p>
              <p className="mt-1 text-muted-foreground">
                {coinText ? `About ${coinText} on ${selectedAsset?.networkName}` : "Price unavailable"}
              </p>
            </div>
            <Button type="button" size="lg" disabled={paying || !canPay} onClick={() => void pay()}>
              {paying ? "Waiting for payment" : canPay ? `Pay ${formatUsdLabel(selectedPlan?.usdAmount)}` : "Not available"}
            </Button>
          </div>
          {!selectedAsset?.payable ? (
            <p className="text-muted-foreground">{selectedAsset?.name} is not open for payment yet.</p>
          ) : null}
          {selectedAsset?.payable && (selectedAsset.asset === "ETH" || selectedAsset.asset === "POL") ? (
            linked ? (
              <p className="text-muted-foreground">
                Pays from <span className="num">{shortAddress(linked.address)}</span> on {selectedAsset.networkName}. The wallet switches to that network.
              </p>
            ) : (
              <Button asChild variant="outline">
                <Link to="/wallet">Verify a wallet</Link>
              </Button>
            )
          ) : selectedAsset?.payable ? (
            <p className="text-muted-foreground">
              Send the exact {selectedAsset.symbol} amount from your wallet.
              {selectedAsset.asset === "BTC" ? " Bitcoin needs one confirmation." : " A Solana wallet in the browser can send it directly."}
            </p>
          ) : null}
          {invoice && invoice.asset === selectedAsset?.asset && invoice.plan === selectedPlan?.plan ? (
            <div className="space-y-3 rounded-md border border-border bg-muted/40 p-4">
              <p>
                Send <span className="num">{formatCoin(invoice.displayAmount)} {invoice.symbol}</span> ({formatUsdLabel(invoice.usdAmount)}) before {formatDate(invoice.expiresAt)}.
              </p>
              <p className="num break-all text-xs text-muted-foreground">{invoice.displayAmount} {invoice.symbol}</p>
              {invoice.treasury ? <p className="num break-all text-xs text-muted-foreground">{invoice.treasury}</p> : null}
              {needsReference || invoice.asset === "BTC" || invoice.asset === "SOL" ? (
                <Field label="Transaction id" htmlFor="premium-reference" hint="Paste the Bitcoin transaction id or the Solana signature after you send it.">
                  <Input id="premium-reference" value={reference} onChange={(event) => setReference(event.target.value)} autoComplete="off" spellCheck={false} />
                </Field>
              ) : null}
              {needsReference || invoice.asset === "BTC" || invoice.asset === "SOL" ? (
                <Button type="button" variant="outline" disabled={paying || reference.trim().length < 64} onClick={() => void submitReference()}>
                  Confirm transfer
                </Button>
              ) : null}
            </div>
          ) : null}
          {message ? <p className="text-muted-foreground">{message}</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
