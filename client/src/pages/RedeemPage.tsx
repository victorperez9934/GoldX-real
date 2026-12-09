import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, isApiError } from "@/lib/api";
import { compareDecimal, isPurchaseQuantity } from "@/lib/decimal";
import { formatDate, formatGrams, formatUsd, titleCase } from "@/lib/format";
import { redeemSchema } from "@/lib/schemas";
import type { Redemption } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingBlock, Pagination } from "@/components/feedback/StatePanel";

const pageSize = 8;

export function RedeemPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Redemption | null>(null);
  const [offset, setOffset] = useState(0);
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => api.wallet() });
  const kyc = useQuery({ queryKey: ["kyc"], queryFn: () => api.kyc() });
  const list = useQuery({
    queryKey: ["redemptions", offset],
    queryFn: () => api.redemptions(pageSize, offset),
  });
  const form = useForm({
    resolver: zodResolver(redeemSchema),
    defaultValues: { quantityGrams: "", redemptionMethod: undefined },
  });
  const quantity = form.watch("quantityGrams");
  const method = form.watch("redemptionMethod");
  const quoteQuantity = isPurchaseQuantity(quantity) ? quantity.trim() : "";
  const quote = useQuery({
    queryKey: ["calculate", quoteQuantity],
    queryFn: () => api.calculate(quoteQuantity),
    enabled: quoteQuantity.length > 0,
  });
  const redeem = useMutation({
    mutationFn: () => api.redeem({ quantityGrams: quantity.trim(), redemptionMethod: method }),
    onSuccess: async (redemption) => {
      setCreated(redemption);
      await queryClient.invalidateQueries({ queryKey: ["redemptions"] });
      await queryClient.invalidateQueries({ queryKey: ["wallet"] });
    },
  });

  const available = wallet.data?.availableGold ?? "0";
  const covered = quoteQuantity ? compareDecimal(quoteQuantity, available) !== 1 : false;
  const kycApproved = kyc.data?.status === "APPROVED";
  const quoteReady = Boolean(quote.data && quote.data.quantityGrams === quoteQuantity);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Redemption</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Redeem gold</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          A request locks grams against further spending. An operator later approves or rejects it. Approval burns GLDX
          in the ledger. No physical gold is delivered.
        </p>
      </div>

      {kyc.data && !kycApproved ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Simulated KYC is required</CardTitle>
            <CardDescription>{kyc.data.disclaimer}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link to="/profile">Open profile</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Request</CardTitle>
            <CardDescription>
              Available to redeem: {wallet.data ? `${formatGrams(wallet.data.availableGold)} g` : "Loading"}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-5"
              onSubmit={form.handleSubmit(() => {
                setCreated(null);
                redeem.reset();
                setOpen(true);
              })}
            >
              <Field label="Quantity in grams" htmlFor="redeem-quantity" error={form.formState.errors.quantityGrams?.message}>
                <Input id="redeem-quantity" inputMode="decimal" {...form.register("quantityGrams")} />
              </Field>
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">Simulated redemption method</legend>
                <MethodOption
                  id="vault"
                  value="VAULT_PICKUP"
                  title="Vault pickup"
                  detail="Simulated method. No vault appointment is booked."
                  register={form.register("redemptionMethod")}
                />
                <MethodOption
                  id="delivery"
                  value="INSURED_DELIVERY"
                  title="Insured delivery"
                  detail="Simulated method. No shipment is created."
                  register={form.register("redemptionMethod")}
                />
                {form.formState.errors.redemptionMethod ? (
                  <p className="text-sm text-destructive">{form.formState.errors.redemptionMethod.message}</p>
                ) : null}
              </fieldset>
              {quoteQuantity && !covered ? (
                <p className="text-sm text-destructive">Available GLDX does not cover this quantity.</p>
              ) : null}
              <Button type="submit" disabled={!kycApproved || !quoteReady || !covered}>
                Review request
              </Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Estimate and conditions</CardTitle>
            <CardDescription>The value uses the pricing API. The request itself sends quantity and method only.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
            <p className="text-foreground">
              Estimated value{" "}
              <span className="num font-medium">
                {quoteReady && quote.data ? formatUsd(quote.data.amount, quote.data.currency) : "—"}
              </span>
            </p>
            <p>The purchase fee in that calculator is not submitted with a redemption. The recorded fee appears on the request after the API accepts it.</p>
            <ul className="list-disc space-y-2 pl-4">
              <li>Requested and approved quantities stay locked.</li>
              <li>Rejection unlocks the grams.</li>
              <li>Approval burns the GLDX and releases the reserve allocation.</li>
              <li>This workflow does not deliver metal.</li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Redemption status</CardTitle>
          <CardDescription>Requests for this account, newest first.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {list.isLoading ? <LoadingBlock label="Loading redemptions" /> : null}
          {list.error ? <p className="text-sm text-destructive">{isApiError(list.error) ? list.error.message : "Redemptions failed"}</p> : null}
          {list.data && list.data.redemptions.length === 0 ? <p className="text-sm text-muted-foreground">No redemption requests yet.</p> : null}
          {list.data && list.data.redemptions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 font-medium">Reference</th>
                    <th className="py-3 font-medium">Quantity</th>
                    <th className="py-3 font-medium">Method</th>
                    <th className="py-3 font-medium">Fee</th>
                    <th className="py-3 font-medium">Status</th>
                    <th className="py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.redemptions.map((redemption) => (
                    <tr key={redemption.id} className="border-b border-border/80">
                      <td className="py-3">
                        <span className="block font-medium">{redemption.reference}</span>
                        <span className="text-xs text-muted-foreground">{redemption.disclaimer}</span>
                      </td>
                      <td className="num py-3">{formatGrams(redemption.quantityGrams)} g</td>
                      <td className="py-3">{titleCase(redemption.redemptionMethod)}</td>
                      <td className="num py-3">{formatUsd(redemption.fee)}</td>
                      <td className="py-3">
                        <Badge tone={redemption.status}>{titleCase(redemption.status)}</Badge>
                      </td>
                      <td className="py-3 text-muted-foreground">{formatDate(redemption.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {list.data ? <Pagination offset={list.data.offset} limit={list.data.limit} total={list.data.total} onPage={setOffset} /> : null}
        </CardContent>
      </Card>

      <Dialog
        open={open}
        title={created ? "Request submitted" : "Confirm redemption"}
        description={created?.disclaimer ?? "Submitting locks this quantity until an operator approves or rejects it."}
        onClose={() => {
          if (!redeem.isPending) {
            setOpen(false);
          }
        }}
      >
        {created ? (
          <div className="space-y-3 text-sm">
            <p>Reference {created.reference}</p>
            <p>Status {titleCase(created.status)}</p>
            <p>Recorded fee {formatUsd(created.fee)}</p>
            <Button type="button" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <p>{formatGrams(quantity)} g · {method ? titleCase(method) : ""}</p>
            <p>Estimated value {quote.data ? formatUsd(quote.data.amount, quote.data.currency) : "—"}</p>
            {redeem.error ? <p className="text-destructive">{isApiError(redeem.error) ? redeem.error.message : "Request failed"}</p> : null}
            <div className="flex gap-2">
              <Button type="button" disabled={redeem.isPending || !method} onClick={() => redeem.mutate()}>
                {redeem.isPending ? "Submitting" : "Submit request"}
              </Button>
              <Button type="button" variant="outline" disabled={redeem.isPending} onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function MethodOption({
  id,
  value,
  title,
  detail,
  register,
}: {
  id: string;
  value: "VAULT_PICKUP" | "INSURED_DELIVERY";
  title: string;
  detail: string;
  register: ReturnType<ReturnType<typeof useForm>["register"]>;
}) {
  return (
    <label htmlFor={id} className="flex gap-3 rounded-lg border border-border p-4">
      <input id={id} type="radio" value={value} className="mt-1" {...register} />
      <span>
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block text-sm text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}
