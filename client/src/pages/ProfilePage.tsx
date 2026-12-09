import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, isApiError } from "@/lib/api";
import { formatDate, titleCase } from "@/lib/format";
import { profileSchema } from "@/lib/schemas";
import { useAuth } from "@/components/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingBlock, StatePanel } from "@/components/feedback/StatePanel";

export function ProfilePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api.profile() });
  const kyc = useQuery({ queryKey: ["kyc"], queryFn: () => api.kyc() });
  const form = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { firstName: user?.firstName ?? "", lastName: user?.lastName ?? "" },
  });
  const hydrated = useRef(false);

  useEffect(() => {
    if (!profile.data || hydrated.current) {
      return;
    }
    hydrated.current = true;
    form.reset({ firstName: profile.data.firstName, lastName: profile.data.lastName });
  }, [form, profile.data]);

  const save = useMutation({
    mutationFn: (values: { firstName: string; lastName: string }) => api.updateProfile(values),
    onSuccess: async (updated) => {
      setSaved(true);
      queryClient.setQueryData(["profile"], updated);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const submitKyc = useMutation({
    mutationFn: () => api.submitKyc(),
    onSuccess: async (record) => {
      queryClient.setQueryData(["kyc"], record);
    },
  });

  if (profile.isLoading || kyc.isLoading) {
    return <LoadingBlock label="Loading profile" />;
  }

  if (profile.error || !profile.data) {
    return (
      <StatePanel
        title="Profile unavailable"
        description={isApiError(profile.error) ? profile.error.message : "The profile could not be loaded."}
      />
    );
  }

  const account = profile.data;
  const canSubmitKyc = kyc.data?.status === "NOT_SUBMITTED" || kyc.data?.status === "REJECTED";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Profile</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">
          {account.firstName} {account.lastName}
        </h1>
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Personal information</CardTitle>
            <CardDescription>Name changes are saved to your GoldX profile. Email stays fixed.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
              <Field label="First name" htmlFor="firstName" error={form.formState.errors.firstName?.message}>
                <Input id="firstName" {...form.register("firstName")} />
              </Field>
              <Field label="Last name" htmlFor="lastName" error={form.formState.errors.lastName?.message}>
                <Input id="lastName" {...form.register("lastName")} />
              </Field>
              <Field label="Email" htmlFor="email">
                <Input id="email" value={account.email} readOnly />
              </Field>
              <div className="flex items-center gap-3 text-sm">
                <span className="text-muted-foreground">Account status</span>
                <Badge tone={account.status}>{titleCase(account.status)}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">Opened {formatDate(account.createdAt)}</p>
              {save.error ? <p className="text-sm text-destructive">{isApiError(save.error) ? save.error.message : "Save failed"}</p> : null}
              {saved && !save.isPending ? <p className="text-sm text-success">Name saved.</p> : null}
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Saving" : "Save profile"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-2xl">KYC status</CardTitle>
            <CardDescription>{kyc.data?.disclaimer ?? "Simulated review. No identity document is collected."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {kyc.error ? <p className="text-destructive">{isApiError(kyc.error) ? kyc.error.message : "KYC status failed"}</p> : null}
            {kyc.data ? (
              <>
                <Badge tone={kyc.data.status}>{titleCase(kyc.data.status)}</Badge>
                <p className="text-muted-foreground">Method {titleCase(kyc.data.verificationMethod)}</p>
                {kyc.data.rejectionReason ? <p>Rejection note: {kyc.data.rejectionReason}</p> : null}
                {kyc.data.reviewedAt ? <p className="text-muted-foreground">Reviewed {formatDate(kyc.data.reviewedAt)}</p> : null}
                {canSubmitKyc ? (
                  <Button type="button" disabled={submitKyc.isPending} onClick={() => submitKyc.mutate()}>
                    {submitKyc.isPending ? "Submitting" : "Submit simulated KYC"}
                  </Button>
                ) : null}
                {kyc.data.status === "PENDING" ? <p>Waiting for an operator to approve or reject this review.</p> : null}
                {submitKyc.error ? (
                  <p className="text-destructive">{isApiError(submitKyc.error) ? submitKyc.error.message : "Submission failed"}</p>
                ) : null}
              </>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
