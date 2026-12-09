import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/AuthProvider";
import { api, isApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { chainAccountSchema } from "@/lib/schemas";
import type { ChainNetwork } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";

const networks: ChainNetwork[] = ["ETHEREUM", "POLYGON", "SEPOLIA", "AMOY"];

export function SettingsPage() {
  const { user, session, logout } = useAuth();
  const queryClient = useQueryClient();
  const chain = useQuery({ queryKey: ["chain-status"], queryFn: () => api.chainStatus() });
  const form = useForm({
    resolver: zodResolver(chainAccountSchema),
    defaultValues: { network: "ETHEREUM" as ChainNetwork, address: "" },
  });
  const network = form.watch("network");
  const account = useQuery({
    queryKey: ["chain-account", network],
    queryFn: () => api.chainAccount(network),
  });
  const save = useMutation({
    mutationFn: (values: { network: ChainNetwork; address: string }) => api.saveChainAccount(values),
    onSuccess: async (saved) => {
      queryClient.setQueryData(["chain-account", saved.account?.network ?? network], saved);
    },
  });
  useEffect(() => {
    if (!account.isSuccess) {
      return;
    }

    form.setValue("address", account.data.account?.address ?? "");
  }, [account.data, account.isSuccess, form]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Settings</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Account settings</h1>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Session</CardTitle>
          <CardDescription>This browser stores the access token until it expires or you sign out.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>{user?.email}</p>
          <p className="text-muted-foreground">Role {user?.role.toLowerCase()}</p>
          <p className="text-muted-foreground">
            Access expires {session ? formatDate(session.expiresAt) : "when the session ends"}
          </p>
          <Button type="button" variant="outline" onClick={() => void logout()}>
            Sign out
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Password</CardTitle>
          <CardDescription>
            Password changes and email recovery are not part of this MVP. GoldX does not send a reset message.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link to="/recover">Review recovery</Link>
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Wallet connection</CardTitle>
          <CardDescription>
            {chain.data?.disclaimer ?? "Connecting a wallet proves you control an address. It does not move GLDX or read an on-chain token balance."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Connect a wallet on My Wallet when you want to prove control of an address. The gold market does not require that link. Saving an address below does not prove control.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/wallet">Connect a wallet</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/market">Open market</Link>
            </Button>
          </div>
          <form className="space-y-4" onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate>
            <Field label="Network" htmlFor="chain-network" hint="The choice is stored for a later link. No network is queried.">
              <Select id="chain-network" {...form.register("network")}>
                {networks.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Address"
              htmlFor="chain-address"
              error={form.formState.errors.address?.message}
              hint="Saving an address here does not prove control. Connect wallet to verify it."
            >
              <Input id="chain-address" autoComplete="off" spellCheck={false} {...form.register("address")} />
            </Field>
            {save.isError ? (
              <p className="text-sm text-destructive">{isApiError(save.error) ? save.error.message : "The address could not be saved."}</p>
            ) : null}
            <Button type="submit" variant="outline" disabled={save.isPending}>
              {save.isPending ? "Saving address" : "Save unverified address"}
            </Button>
          </form>
          <div className="mt-5 space-y-2 text-sm text-muted-foreground">
            <p>Association status: {account.data?.account?.status ?? "Not recorded"}</p>
            <p>On-chain balance: not observed</p>
            <p>{account.data?.disclaimer}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
