import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { formatGrams } from "@/lib/format";
import { LoadingBlock, MetricCard, StatePanel } from "@/components/feedback/StatePanel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AdminSupplyPage() {
  const supply = useQuery({ queryKey: ["admin-supply"], queryFn: () => api.adminSupply() });

  if (supply.isLoading) {
    return <LoadingBlock label="Loading token supply" />;
  }

  if (supply.error || !supply.data) {
    return (
      <StatePanel
        title="Supply is unavailable"
        description={isApiError(supply.error) ? supply.error.message : "The supply position could not be loaded."}
      />
    );
  }

  const data = supply.data;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Issuance</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Token supply</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          GLDX changes only when a purchase completes or an approved redemption burns tokens. This desk cannot mint or
          adjust supply by hand.
        </p>
      </div>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Total token supply" value={`${formatGrams(data.customerHoldingsGrams)} GLDX`} detail={data.token ? `${data.token.name} · ${data.token.decimals} decimals` : "Token definition is not loaded."} />
        <MetricCard label="Verified gold reserves" value={`${formatGrams(data.verifiedTotalGrams)} g`} />
        <MetricCard label="Allocated gold" value={`${formatGrams(data.verifiedAllocatedGrams)} g`} />
        <MetricCard label="Available gold" value={`${formatGrams(data.verifiedAvailableGrams)} g`} detail="Verified grams that can still back a purchase." />
        <MetricCard
          label="Reserve coverage ratio"
          value={data.reserveCoverageRatio ? `${data.reserveCoverageRatio}×` : "—"}
          detail={data.reserveCoverageRatio ? "Verified grams for each outstanding GLDX." : "No GLDX is outstanding, so the ratio is not calculated."}
        />
      </section>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">No manual supply change</CardTitle>
          <CardDescription>{data.token?.definition ?? "One GLDX represents one gram."}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm leading-6 text-muted-foreground">
          There is no endpoint here to set the outstanding balance. Purchases issue GLDX only against verified available
          grams, and redemption approval burns the requested quantity.
        </CardContent>
      </Card>
    </div>
  );
}
