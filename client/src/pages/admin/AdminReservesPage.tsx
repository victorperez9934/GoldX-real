import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api, isApiError } from "@/lib/api";
import { compareDecimal } from "@/lib/decimal";
import { formatDate, formatGrams, titleCase } from "@/lib/format";
import { useAuth } from "@/components/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingBlock } from "@/components/feedback/StatePanel";

const reserveSchema = z.object({
  custodianName: z.string().trim().min(2, "Enter the custodian name").max(120),
  vaultReference: z.string().trim().min(2, "Enter the vault reference").max(80),
  totalGoldGrams: z
    .string()
    .trim()
    .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/, "Enter grams as a decimal")
    .refine((value) => compareDecimal(value, "0") === 1, "Quantity must be greater than zero"),
  verificationStatus: z.enum(["UNVERIFIED", "PENDING", "VERIFIED", "DISCREPANCY"]),
});

export function AdminReservesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const reserves = useQuery({ queryKey: ["admin-reserves"], queryFn: () => api.adminReserves() });
  const form = useForm({
    resolver: zodResolver(reserveSchema),
    defaultValues: {
      custodianName: "",
      vaultReference: "",
      totalGoldGrams: "",
      verificationStatus: "UNVERIFIED" as const,
    },
  });
  const create = useMutation({
    mutationFn: (values: z.infer<typeof reserveSchema>) => api.createReserve(values),
    onSuccess: async () => {
      form.reset({ custodianName: "", vaultReference: "", totalGoldGrams: "", verificationStatus: "UNVERIFIED" });
      await queryClient.invalidateQueries({ queryKey: ["admin-reserves"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-supply"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Custody records</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Gold reserves</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          A new record starts with its full quantity available and nothing allocated. Only a verified reserve can support
          token issuance. This list is the reserve history.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Register a reserve</CardTitle>
            <CardDescription>
              {user?.role === "ADMIN"
                ? "Administrators can add a vault record. The API rejects this action for other roles."
                : "Your operator role can review reserves. Registration is limited to administrator accounts."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {user?.role === "ADMIN" ? (
              <form className="space-y-4" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
                <Field label="Custodian name" htmlFor="custodianName" error={form.formState.errors.custodianName?.message}>
                  <Input id="custodianName" {...form.register("custodianName")} />
                </Field>
                <Field label="Vault reference" htmlFor="vaultReference" error={form.formState.errors.vaultReference?.message}>
                  <Input id="vaultReference" {...form.register("vaultReference")} />
                </Field>
                <Field label="Total gold quantity (grams)" htmlFor="totalGoldGrams" error={form.formState.errors.totalGoldGrams?.message}>
                  <Input id="totalGoldGrams" inputMode="decimal" {...form.register("totalGoldGrams")} />
                </Field>
                <Field label="Verification status" htmlFor="verificationStatus">
                  <Select id="verificationStatus" {...form.register("verificationStatus")}>
                    <option value="UNVERIFIED">Unverified</option>
                    <option value="PENDING">Pending</option>
                    <option value="VERIFIED">Verified</option>
                    <option value="DISCREPANCY">Discrepancy</option>
                  </Select>
                </Field>
                {create.error ? <p className="text-sm text-destructive">{isApiError(create.error) ? create.error.message : "The reserve was not saved"}</p> : null}
                <Button type="submit" disabled={create.isPending}>{create.isPending ? "Saving" : "Register reserve"}</Button>
              </form>
            ) : (
              <p className="text-sm leading-6 text-muted-foreground">The register action is enforced on the server, not only hidden here.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Reserve history</CardTitle>
            <CardDescription>Newest registration first.</CardDescription>
          </CardHeader>
          <CardContent>
            {reserves.isLoading ? <LoadingBlock label="Loading reserves" /> : null}
            {reserves.error ? <p className="text-sm text-destructive">{isApiError(reserves.error) ? reserves.error.message : "Reserves failed"}</p> : null}
            {reserves.data && reserves.data.length === 0 ? <p className="text-sm text-muted-foreground">No reserves have been registered.</p> : null}
            {reserves.data && reserves.data.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                    <tr className="border-b border-border">
                      <th className="py-3 font-medium">Custodian</th>
                      <th className="py-3 font-medium">Vault</th>
                      <th className="py-3 font-medium">Total</th>
                      <th className="py-3 font-medium">Allocated</th>
                      <th className="py-3 font-medium">Available</th>
                      <th className="py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reserves.data.map((reserve) => (
                      <tr key={reserve.id} className="border-b border-border/80">
                        <td className="py-3">
                          <span className="block font-medium">{reserve.custodianName}</span>
                          <span className="text-xs text-muted-foreground">{formatDate(reserve.createdAt)}</span>
                        </td>
                        <td className="py-3">{reserve.vaultReference}</td>
                        <td className="num py-3">{formatGrams(reserve.totalGoldGrams)} g</td>
                        <td className="num py-3">{formatGrams(reserve.allocatedGoldGrams)} g</td>
                        <td className="num py-3">{formatGrams(reserve.availableGoldGrams)} g</td>
                        <td className="py-3">
                          <Badge tone={reserve.verificationStatus}>{titleCase(reserve.verificationStatus)}</Badge>
                          {reserve.lastVerifiedAt ? <p className="mt-1 text-xs text-muted-foreground">Verified {formatDate(reserve.lastVerifiedAt)}</p> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
