import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/input";
import { chainNetworks, clearConnectedWallet, networkNames, useChainAccounts, verifiedAccount } from "@/lib/chainLink";
import type { ChainNetwork } from "@/lib/types";
import { ConnectWalletButton } from "@/components/wallet/WalletConnectButton";

export function WalletLinkPanel({ onLinked }: { onLinked?: () => void }) {
  const queryClient = useQueryClient();
  const accounts = useChainAccounts();
  const linked = verifiedAccount(accounts);
  const [network, setNetwork] = useState<ChainNetwork>(linked?.network ?? "ETHEREUM");
  function disconnect() {
    clearConnectedWallet();

    for (const item of chainNetworks) {
      queryClient.setQueryData(["chain-account", item], {
        account: null,
        onChainBalanceGrams: null,
        onChainBalanceStatus: "NOT_OBSERVED",
        disclaimer: "The connected address stays in this browser.",
      });
    }
  }

  useEffect(() => {
    if (linked?.network) {
      setNetwork(linked.network);
    }
  }, [linked?.network]);

  const current = accounts.find((item) => item.data?.account?.network === network)?.data?.account ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-2xl">External wallet</CardTitle>
        <CardDescription>
          Open Connect Wallet and choose a browser wallet. The address stays in this browser. The gold price does not use it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field label="Network" htmlFor="wallet-network" hint="The wallet must switch to this network before it connects.">
          <Select id="wallet-network" value={network} onChange={(event) => setNetwork(event.target.value as ChainNetwork)}>
            {chainNetworks.map((item) => (
              <option key={item} value={item}>
                {networkNames[item]}
              </option>
            ))}
          </Select>
        </Field>
        <ConnectWalletButton network={network} onNetworkChange={setNetwork} onLinked={onLinked} />
        {current && current.status !== "REVOKED" ? (
          <div className="space-y-2 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <Badge tone={current.status}>{current.status}</Badge>
              <span className="text-muted-foreground">{networkNames[current.network]}</span>
            </p>
            <p className="num break-all text-muted-foreground">{current.address}</p>
          </div>
        ) : null}
        {linked ? (
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/market">Open market</Link>
            </Button>
            <Button type="button" variant="outline" onClick={disconnect}>
              Disconnect wallet
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
