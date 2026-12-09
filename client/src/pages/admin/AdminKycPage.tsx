import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api, isApiError } from "@/lib/api";
import { formatDate, titleCase } from "@/lib/format";
import type { KycStatus } from "@/lib/types";
import { useAuth } from "@/components/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingBlock, Pagination } from "@/components/feedback/StatePanel";

const pageSize = 10;
const statuses: Array<KycStatus | ""> = ["", "NOT_SUBMITTED", "PENDING", "APPROVED", "REJECTED"];
const rejectSchema = z.object({
  rejectionReason: z.string().trim().min(3, "Enter a reason of at least 3 characters").max(500),
});

export function AdminKycPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<KycStatus | "">("PENDING");
  const [offset, setOffset] = useState(0);
  const [rejecting, setRejecting] = useState<{ id: string; name: string } | null>(null);
  const list = useQuery({
    queryKey: ["admin-kyc", status, offset],
    queryFn: () => api.adminKyc(status, pageSize, offset),
  });
  const form = useForm({ resolver: zodResolver(rejectSchema), defaultValues: { rejectionReason: "" } });
  const review = useMutation({
    mutationFn: (input: { id: string; rejectionReason?: string }) =>
      input.rejectionReason ? api.rejectKyc(input.id, input.rejectionReason) : api.approveKyc(input.id),
    onSuccess: async () => {
      setRejecting(null);
      form.reset();
      await queryClient.invalidateQueries({ queryKey: ["admin-kyc"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Verification</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">KYC review</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          This queue is simulated. Approval and rejection are recorded in the audit log. No identity document is stored.
        </p>
      </div>
      <label className="block max-w-xs space-y-2 text-sm font-medium">
        Status
        <Select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as KycStatus | "");
            setOffset(0);
          }}
        >
          {statuses.map((option) => (
            <option key={option || "all"} value={option}>{option ? titleCase(option) : "All statuses"}</option>
          ))}
        </Select>
      </label>
      <Card>
        <CardContent className="space-y-4 pt-6">
          {list.isLoading ? <LoadingBlock label="Loading KYC records" /> : null}
          {list.error ? <p className="text-sm text-destructive">{isApiError(list.error) ? list.error.message : "KYC list failed"}</p> : null}
          {list.data && list.data.records.length === 0 ? <p className="text-sm text-muted-foreground">No records match this filter.</p> : null}
          {list.data && list.data.records.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th className="py-3 font-medium">User</th>
                    <th className="py-3 font-medium">Email</th>
                    <th className="py-3 font-medium">Submitted</th>
                    <th className="py-3 font-medium">Status</th>
                    <th className="py-3 font-medium">Review</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.records.map((record) => {
                    const own = record.userId === user?.id;
                    return (
                      <tr key={record.id} className="border-b border-border/80">
                        <td className="py-3 font-medium">{record.user.firstName} {record.user.lastName}</td>
                        <td className="py-3">{record.user.email}</td>
                        <td className="py-3 text-muted-foreground">{record.submittedAt ? formatDate(record.submittedAt) : "Not submitted"}</td>
                        <td className="py-3">
                          <Badge tone={record.status}>{titleCase(record.status)}</Badge>
                          {record.rejectionReason ? <p className="mt-1 text-xs text-muted-foreground">{record.rejectionReason}</p> : null}
                        </td>
                        <td className="py-3">
                          {record.status === "PENDING" && !own ? (
                            <div className="flex gap-2">
                              <Button type="button" className="h-9" disabled={review.isPending} onClick={() => review.mutate({ id: record.id })}>
                                Approve
                              </Button>
                              <Button type="button" variant="outline" className="h-9" onClick={() => setRejecting({ id: record.id, name: record.user.email })}>
                                Reject
                              </Button>
                            </div>
                          ) : null}
                          {own && record.status === "PENDING" ? <p className="text-xs text-muted-foreground">You cannot review your own record.</p> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
          {review.error ? <p className="text-sm text-destructive">{isApiError(review.error) ? review.error.message : "Review failed"}</p> : null}
          {list.data ? <Pagination offset={list.data.offset} limit={list.data.limit} total={list.data.total} onPage={setOffset} /> : null}
        </CardContent>
      </Card>
      <Dialog
        open={Boolean(rejecting)}
        title="Reject simulated KYC"
        description={rejecting ? `A reason is required for ${rejecting.name}. It is stored on the record and in the audit log.` : undefined}
        onClose={() => {
          if (!review.isPending) {
            setRejecting(null);
          }
        }}
      >
        <form
          className="space-y-4"
          onSubmit={form.handleSubmit((values) => {
            if (rejecting) {
              review.mutate({ id: rejecting.id, rejectionReason: values.rejectionReason });
            }
          })}
        >
          <Field label="Rejection reason" htmlFor="rejectionReason" error={form.formState.errors.rejectionReason?.message}>
            <Textarea id="rejectionReason" rows={4} {...form.register("rejectionReason")} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={review.isPending}>{review.isPending ? "Saving" : "Reject"}</Button>
            <Button type="button" variant="outline" onClick={() => setRejecting(null)}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
