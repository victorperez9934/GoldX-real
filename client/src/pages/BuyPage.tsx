import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { api, isApiError } from "@/lib/api";
import { compareDecimal, divideDecimal, isPurchaseQuantity, trimDecimal } from "@/lib/decimal";
import { formatDate, formatGrams, formatUnit, formatUsd } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingBlock } from "@/components/feedback/StatePanel";
import type { PurchaseResult } from "@/lib/types";

const buySchema = z.object({
  quantityGrams: z.string(),
  amountUsd: z.string(),
});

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

export function BuyPage() {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const preset = params.get("amount")?.trim() ?? "";
  const presetUsd = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(preset) && compareDecimal(preset, "0") === 1 ? preset : "";
  const [edited, setEdited] = useState<"grams" | "usd">(presetUsd ? "usd" : "grams");
  const [open, setOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [result, setResult] = useState<PurchaseResult | null>(null);
  const price = useQuery({ queryKey: ["price"], queryFn: () => api.price() });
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
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => api.wallet() });
  const kyc = useQuery({ queryKey: ["kyc"], queryFn: () => api.kyc() });
  const form = useForm({
    resolver: zodResolver(buySchema),
    defaultValues: { quantityGrams: "", amountUsd: presetUsd },
  });
  const grams = form.watch("quantityGrams");
  const usd = form.watch("amountUsd");

  const normalized =
    edited === "usd"
      ? price.data && isMoneyInput(usd)
        ? trimDecimal(divideDecimal(usd, price.data.pricePerGram, 8) ?? "")
        : ""
      : grams.trim();
  const debounced = useDebounced(isPurchaseQuantity(normalized) ? normalized : "", 350);
  const quote = useQuery({
    queryKey: ["calculate", debounced],
    queryFn: () => api.calculate(debounced),
    enabled: debounced.length > 0,
  });

  useEffect(() => {
    if (edited === "usd" && isPurchaseQuantity(normalized) && form.getValues("quantityGrams") !== normalized) {
      form.setValue("quantityGrams", normalized);
    }
  }, [edited, form, normalized]);

  useEffect(() => {
    if (
      edited === "grams" &&
      quote.data &&
      quote.data.quantityGrams === debounced &&
      form.getValues("amountUsd") !== quote.data.amount
    ) {
      form.setValue("amountUsd", quote.data.amount);
    }
  }, [debounced, edited, form, quote.data]);

  const purchase = useMutation({
    mutationFn: () => api.purchase(debounced, idempotencyKey),
    onSuccess: async (purchaseResult) => {
      setResult(purchaseResult);
      await queryClient.invalidateQueries({ queryKey: ["wallet"] });
      await queryClient.invalidateQueries({ queryKey: ["transactions"] });
      await queryClient.invalidateQueries({ queryKey: ["wallet-history"] });
    },
  });

  const quoteReady = Boolean(quote.data && debounced && quote.data.quantityGrams === debounced && normalized === debounced);
  const kycApproved = kyc.data?.status === "APPROVED";

  function closeDialog() {
    if (purchase.isPending) {
      return;
    }
    setOpen(false);
    setResult(null);
    purchase.reset();
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Buy gold</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Purchase GLDX</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Enter grams or US dollars. The fee, total, and token quantity shown here come from the pricing API. Confirming
          sends only the gram quantity. The ledger prices the purchase again.
        </p>
      </div>

      {kyc.data && !kycApproved ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Simulated KYC is not approved</CardTitle>
            <CardDescription>
              Status: {kyc.data.status.replaceAll("_", " ").toLowerCase()}. A purchase stays closed until review is
              approved. {kyc.data.disclaimer}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link to="/profile">Review profile</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Order</CardTitle>
            <CardDescription>
              {price.data
                ? `${formatUnit(price.data.pricePerGram)} ${price.data.currency} per gram · ${formatUnit(price.data.pricePerTroyOunce)} per troy ounce · ${price.data.source}`
                : "Loading the ledger gold price"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {price.isLoading ? <LoadingBlock label="Loading the gold price" /> : null}
            {price.error ? (
              <p className="text-sm text-destructive">{isApiError(price.error) ? price.error.message : "Price unavailable"}</p>
            ) : null}
            {price.data ? (
              <form
                className="space-y-5"
                onSubmit={form.handleSubmit(() => {
                  if (!quoteReady || !kycApproved) {
                    return;
                  }
                  setResult(null);
                  purchase.reset();
                  setIdempotencyKey(`gldx-${crypto.randomUUID()}`);
                  setOpen(true);
                })}
              >
                <p className="text-sm text-muted-foreground">{price.data.label}</p>
                <p className="text-sm text-muted-foreground">
                  {online.data
                    ? `Online spot ${formatUsd(online.data.pricePerTroyOunce, online.data.currency)} per troy ounce · ${formatUnit(online.data.pricePerGram)} ${online.data.currency}/g · ${formatDate(online.data.quotedAt)}`
                    : online.isLoading
                      ? "Loading the online spot price"
                      : "Online spot price unavailable"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {premium.data
                    ? `Premium to spot ${premium.data.premiumPercent}% · ${formatUsd(premium.data.premiumPerTroyOunce, premium.data.currency)} per troy ounce. ${premium.data.label}`
                    : premium.isLoading
                      ? "Loading the premium"
                      : "Premium unavailable"}
                </p>
                <p className="text-xs text-muted-foreground">Quoted {formatDate(price.data.quotedAt)}</p>
                <Field
                  label="Quantity in grams"
                  htmlFor="quantityGrams"
                  error={form.formState.errors.quantityGrams?.message}
                  hint="1 GLDX is issued for each gram the API accepts."
                >
                  <Input
                    id="quantityGrams"
                    inputMode="decimal"
                    autoComplete="off"
                    {...form.register("quantityGrams", { onChange: () => setEdited("grams") })}
                  />
                </Field>
                <Field label="Amount in USD" htmlFor="amountUsd" hint="Converted with the current gram price, then repriced by the API.">
                  <Input
                    id="amountUsd"
                    inputMode="decimal"
                    autoComplete="off"
                    {...form.register("amountUsd", { onChange: () => setEdited("usd") })}
                  />
                </Field>
                {quote.isFetching ? <LoadingBlock label="Calculating with the pricing API" /> : null}
                {quote.error ? (
                  <p className="text-sm text-destructive">
                    {isApiError(quote.error) ? quote.error.message : "The quote could not be calculated"}
                  </p>
                ) : null}
                <Button type="submit" disabled={!quoteReady || !kycApproved || kyc.isLoading}>
                  Review purchase
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">API quote</CardTitle>
            <CardDescription>These figures are the latest calculation for the gram quantity.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <QuoteRow label="Estimated GLDX" value={quoteReady && quote.data ? formatGrams(quote.data.quantityGrams) : "—"} />
            <QuoteRow label="Gold amount" value={quoteReady && quote.data ? formatUsd(quote.data.amount, quote.data.currency) : "—"} />
            <QuoteRow label="Transaction fee" value={quoteReady && quote.data ? formatUsd(quote.data.fee, quote.data.currency) : "—"} />
            <QuoteRow label="Total" value={quoteReady && quote.data ? formatUsd(quote.data.total, quote.data.currency) : "—"} />
            <QuoteRow
              label="Simulated payment balance"
              value={wallet.data ? formatUsd(wallet.data.paymentBalance, wallet.data.currency) : "—"}
            />
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={open}
        title={result ? "Purchase recorded" : "Confirm purchase"}
        description={
          result
            ? result.disclaimer
            : "Confirming posts this gram quantity. The API calculates the fee and total inside the purchase."
        }
        onClose={closeDialog}
      >
        {result ? (
          <div className="space-y-4 text-sm">
            <QuoteRow label="Reference" value={result.transaction.reference} />
            <QuoteRow label="Quantity" value={`${formatGrams(result.transaction.quantityGrams)} g`} />
            <QuoteRow label="Total" value={formatUsd(result.pricing.total, result.pricing.currency)} />
            <QuoteRow label="Wallet gold" value={`${formatGrams(result.wallet.goldBalance)} g`} />
            <QuoteRow label="Payment balance" value={formatUsd(result.wallet.paymentBalance, result.wallet.currency)} />
            <Button type="button" onClick={closeDialog}>
              Close
            </Button>
          </div>
        ) : quote.data ? (
          <div className="space-y-4 text-sm">
            <QuoteRow label="GLDX to request" value={formatGrams(quote.data.quantityGrams)} />
            <QuoteRow label="Gold amount" value={formatUsd(quote.data.amount, quote.data.currency)} />
            <QuoteRow label="Transaction fee" value={formatUsd(quote.data.fee, quote.data.currency)} />
            <QuoteRow label="Total" value={formatUsd(quote.data.total, quote.data.currency)} />
            <QuoteRow label="Price" value={`${formatUnit(quote.data.pricePerGram)} ${quote.data.currency}/g · ${quote.data.source}`} />
            <p className="leading-6 text-muted-foreground">{quote.data.label}</p>
            {purchase.error ? (
              <p className="text-destructive">{isApiError(purchase.error) ? purchase.error.message : "Purchase failed"}</p>
            ) : null}
            <div className="flex gap-2">
              <Button type="button" disabled={purchase.isPending} onClick={() => purchase.mutate()}>
                {purchase.isPending ? "Posting purchase" : "Confirm purchase"}
              </Button>
              <Button type="button" variant="outline" disabled={purchase.isPending} onClick={closeDialog}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function QuoteRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/80 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="num text-right font-medium">{value}</span>
    </div>
  );
}
