import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/AuthProvider";
import { api } from "@/lib/api";
import { formatDate, formatGrams, titleCase } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AdminSettingsPage() {
  const { user, session, logout } = useAuth();
  const reconciliation = useQuery({ queryKey: ["chain-reconciliation"], queryFn: () => api.chainReconciliation() });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Settings</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Administration settings</h1>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Signed-in role</CardTitle>
          <CardDescription>
            Access is checked from the account role on every administration request. Hiding a control in this desk does
            not grant access.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>{user?.email}</p>
          <p className="text-muted-foreground">{user ? titleCase(user.role) : "Unknown role"}</p>
          <p className="text-muted-foreground">Access expires {session ? formatDate(session.expiresAt) : "when the session ends"}</p>
          <p className="leading-6 text-muted-foreground">
            Administrators can register reserves. Administrators and operators can review KYC and redemptions. Customers
            cannot call these routes.
          </p>
          <Button type="button" variant="outline" onClick={() => void logout()}>Sign out</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Chain supply</CardTitle>
          <CardDescription>
            {reconciliation.data?.disclaimer ?? "On-chain supply is not read while integration is disabled."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Mode {reconciliation.data?.mode ?? "disabled"}</p>
          <p className="text-muted-foreground">
            Internal outstanding {reconciliation.data ? `${formatGrams(reconciliation.data.ledgerOutstandingGrams)} g` : "Loading"}
          </p>
          <p className="text-muted-foreground">On-chain supply not observed</p>
          <p className="text-muted-foreground">Comparison {reconciliation.data?.onChainSupplyStatus ?? "NOT_OBSERVED"}</p>
        </CardContent>
      </Card>
    </div>
  );
}
