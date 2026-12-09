import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { formatGrams, formatUsd } from "@/lib/format";
import { LoadingBlock, MetricCard, StatePanel } from "@/components/feedback/StatePanel";

export function AdminOverviewPage() {
  const dashboard = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => api.adminDashboard() });

  if (dashboard.isLoading) {
    return <LoadingBlock label="Loading the administration desk" />;
  }

  if (dashboard.error || !dashboard.data) {
    return (
      <StatePanel
        title="Administration data is unavailable"
        description={isApiError(dashboard.error) ? dashboard.error.message : "The dashboard could not be loaded."}
      />
    );
  }

  const data = dashboard.data;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Administration</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Desk overview</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Counts and gram totals come from the ledger. Verified reserves are the only grams that can back a purchase.
        </p>
      </div>
      <section className="grid gap-4 md:grid-cols-3">
        <MetricCard label="Registered users" value={String(data.users)} detail={`${data.customers} customer accounts`} />
        <MetricCard label="Approved KYC" value={String(data.approvedKyc)} />
        <MetricCard label="Pending KYC" value={String(data.pendingKyc)} />
        <MetricCard label="Verified gold reserves" value={`${formatGrams(data.verifiedReserves.totalGoldGrams)} g`} />
        <MetricCard label="Allocated gold reserves" value={`${formatGrams(data.verifiedReserves.allocatedGoldGrams)} g`} detail="Allocated inside verified reserves." />
        <MetricCard label="Available gold reserves" value={`${formatGrams(data.verifiedReserves.availableGoldGrams)} g`} detail="Verified grams still available for issuance." />
        <MetricCard label="GLDX supply" value={`${formatGrams(data.customerGoldGrams)} g`} detail="Customer holdings. One GLDX is one gram." />
        <MetricCard
          label="Purchase volume"
          value={formatUsd(data.purchaseVolume.amount, data.purchaseVolume.currency)}
          detail={`${data.purchaseVolume.count} completed purchases · ${formatGrams(data.purchaseVolume.quantityGrams)} g`}
        />
        <MetricCard label="Pending redemptions" value={String(data.pendingRedemptions)} />
      </section>
    </div>
  );
}
