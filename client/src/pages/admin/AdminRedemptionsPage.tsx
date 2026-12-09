import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api, isApiError } from "@/lib/api";
import { formatDate, formatGrams, formatUsd, titleCase } from "@/lib/format";
import type { RedemptionStatus } from "@/lib/types";
import { useAuth } from "@/components/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingBlock, Pagination } from "@/components/feedback/StatePanel";

const pageSize = 10;
const statuses: Array<RedemptionStatus | ""> = ["", "REQUESTED", "APPROVED", "REJECTED", "FULFILLED", "CANCELLED"];
const noteSchema = z.object({
  reviewNote: z.string().trim().min(3, "Enter a processing note of at least 3 characters").max(500),
});

export function AdminRedemptionsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RedemptionStatus | "">("");
  const [offset, setOffset] = useState(0);
  const [decision, setDecision] = useState<{ id: string; reference: string; mode: "approve" | "reject" } | null>(null);
  const list = useQuery({
    queryKey: ["admin-redemptions", status, offset],
    queryFn: () => api.adminRedemptions(status, pageSize, offset),
  });
  const form = useForm({ resolver: zodResolver(noteSchema), defaultValues: { reviewNote: "" } });
  const review = useMutation({
    mutationFn: (values: { reviewNote: string }) => {
      if (!decision) {
        throw new Error("Choose a request");
      }
      return decision.mode === "approve"
        ? api.approveRedemption(decision.id, values.reviewNote)
        : api.rejectRedemption(decision.id, values.reviewNote);
    },
    onSuccess: async () => {
      setDecision(null);
      form.reset();
      await queryClient.invalidateQueries({ queryKey: ["admin-redemptions"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-supply"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-transactions"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Operations</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Redemption requests</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Approval burns GLDX and releases the reserve allocation. Rejection unlocks the grams. Neither action delivers
          physical gold. The processing note is stored with the status change.
        </p>
      </div>
      <label className="block max-w-xs space-y-2 text-sm font-medium">
        Status
        <Select value={status} onChange={(event) => { setStatus(event.target.value as RedemptionStatus | ""); setOffset(0); }}>
          {statuses.map((option) => <option key={option || "all"} value={option}>{option ? titleCase(option) : "All statuses"}</option>)}
        </Select>
      </label>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">All requests</CardTitle>
          <CardDescription>Status changes are written to the audit log.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {list.isLoading ? <LoadingBlock label="Loading redemptions" /> : null}
          {list.error ? <p className="text-sm text-destructive">{isApiError(list.error) ? list.error.message : "Redemptions failed"}</p> : null}
          {list.data && list.data.redemptions.length === 0 ? <p className="text-sm text-muted-foreground">No requests match this filter.</p> : null}
          {list.data && list.data.redemptions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 font-medium">Customer</th>
                    <th className="py-3 font-medium">Quantity</th>
                    <th className="py-3 font-medium">Method</th>
                    <th className="py-3 font-medium">Status</th>
                    <th className="py-3 font-medium">Note</th>
                    <th className="py-3 font-medium">Review</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.redemptions.map((redemption) => {
                    const own = redemption.userId === user?.id;
                    return (
                      <tr key={redemption.id} className="border-b border-border/80">
                        <td className="py-3">
                          <span className="block font-medium">{redemption.user.firstName} {redemption.user.lastName}</span>
                          <span className="text-xs text-muted-foreground">{redemption.reference} · {formatDate(redemption.createdAt)}</span>
                        </td>
                        <td className="num py-3">{formatGrams(redemption.quantityGrams)} g</td>
                        <td className="py-3">{titleCase(redemption.redemptionMethod)}</td>
                        <td className="py-3">
                          <Badge tone={redemption.status}>{titleCase(redemption.status)}</Badge>
                          {redemption.reviewedAt ? <p className="mt-1 text-xs text-muted-foreground">{formatDate(redemption.reviewedAt)}</p> : null}
                        </td>
                        <td className="max-w-xs py-3 text-muted-foreground">{redemption.reviewNote ?? "—"}</td>
                        <td className="py-3">
                          {redemption.status === "REQUESTED" && !own ? (
                            <div className="flex gap-2">
                              <Button type="button" className="h-9" onClick={() => { form.reset(); setDecision({ id: redemption.id, reference: redemption.reference, mode: "approve" }); }}>Approve</Button>
                              <Button type="button" variant="outline" className="h-9" onClick={() => { form.reset(); setDecision({ id: redemption.id, reference: redemption.reference, mode: "reject" }); }}>Reject</Button>
                            </div>
                          ) : null}
                          {own && redemption.status === "REQUESTED" ? <p className="text-xs text-muted-foreground">You cannot review your own request.</p> : null}
                          <p className="mt-1 text-xs text-muted-foreground">Fee {formatUsd(redemption.fee)}</p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
          {list.data ? <Pagination offset={list.data.offset} limit={list.data.limit} total={list.data.total} onPage={setOffset} /> : null}
        </CardContent>
      </Card>
      <Dialog
        open={Boolean(decision)}
        title={decision?.mode === "reject" ? "Reject redemption" : "Approve redemption"}
        description={decision ? `${decision.reference}. The note is saved on the request and in the audit log. No physical gold is delivered.` : undefined}
        onClose={() => {
          if (!review.isPending) setDecision(null);
        }}
      >
        <form className="space-y-4" onSubmit={form.handleSubmit((values) => review.mutate(values))}>
          <Field label="Processing note" htmlFor="reviewNote" error={form.formState.errors.reviewNote?.message}>
            <Textarea id="reviewNote" rows={4} {...form.register("reviewNote")} />
          </Field>
          {review.error ? <p className="text-sm text-destructive">{isApiError(review.error) ? review.error.message : "The review was not saved"}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={review.isPending}>{review.isPending ? "Saving" : decision?.mode === "reject" ? "Reject request" : "Approve request"}</Button>
            <Button type="button" variant="outline" onClick={() => setDecision(null)}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
