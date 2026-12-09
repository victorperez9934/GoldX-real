import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LoadingBlock } from "@/components/feedback/StatePanel";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/input";
import { chainNetworks, networkNames, saveConnectedWallet, useChainAccounts, verifiedAccount } from "@/lib/chainLink";
import type { ChainNetwork } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ensureChain, requestWalletAccount, WalletConnectError } from "@/lib/wallet";
import { chainIds, discoverWallets, type DiscoveredWallet } from "@/lib/wallets";

export function ConnectWalletButton({
  onLinked,
  network: networkProp,
  onNetworkChange,
  className,
}: {
  onLinked?: () => void;
  network?: ChainNetwork;
  onNetworkChange?: (network: ChainNetwork) => void;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const linked = verifiedAccount(useChainAccounts());
  const [open, setOpen] = useState(false);
  const [internalNetwork, setInternalNetwork] = useState<ChainNetwork>(linked?.network ?? "ETHEREUM");
  const [wallets, setWallets] = useState<DiscoveredWallet[]>([]);
  const [looking, setLooking] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const network = networkProp ?? internalNetwork;
  const showNetwork = networkProp === undefined;

  useEffect(() => {
    if (networkProp === undefined && linked?.network) {
      setInternalNetwork(linked.network);
    }
  }, [linked?.network, networkProp]);

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;
    setLooking(true);
    setLinkError(null);

    void discoverWallets().then((found) => {
      if (!cancelled) {
        setWallets(found);
        setLooking(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open]);

  function chooseNetwork(next: ChainNetwork) {
    if (networkProp === undefined) {
      setInternalNetwork(next);
    }
    onNetworkChange?.(next);
  }

  async function refreshWallets() {
    setLooking(true);
    setLinkError(null);
    const found = await discoverWallets();
    setWallets(found);
    setLooking(false);
  }

  async function connectWallet(selected: DiscoveredWallet) {
    setLinkError(null);
    setLinkingId(selected.uuid);

    try {
      const { provider, address } = await requestWalletAccount(selected.provider);
      await ensureChain(provider, chainIds[network]);
      const saved = saveConnectedWallet(network, address);

      for (const item of chainNetworks) {
        queryClient.setQueryData(["chain-account", item], item === network ? saved : { ...saved, account: null });
      }
      setOpen(false);
      onLinked?.();
    } catch (error) {
      if (error instanceof WalletConnectError) {
        setLinkError(error.message);
      } else {
        setLinkError("The wallet could not be connected.");
      }
    } finally {
      setLinkingId(null);
    }
  }

  return (
    <>
      <button
        type="button"
        className={cn(
          "inline-flex h-10 shrink-0 items-center rounded-full bg-gold px-4 text-sm font-medium text-sidebar hover:bg-gold/90",
          className,
        )}
        onClick={() => {
          setLooking(true);
          setOpen(true);
        }}
      >
        Connect Wallet
      </button>
      <Dialog
        open={open}
        title="Connect a wallet"
        description={`Choose a wallet on ${networkNames[network]}. The address stays in this browser.`}
        onClose={() => {
          if (linkingId === null) {
            setOpen(false);
          }
        }}
      >
        <div className="space-y-4">
          {showNetwork ? (
            <Field label="Network" htmlFor="connect-wallet-network" hint="The wallet must switch to this network before it connects.">
              <Select
                id="connect-wallet-network"
                value={network}
                onChange={(event) => chooseNetwork(event.target.value as ChainNetwork)}
                disabled={linkingId !== null}
              >
                {chainNetworks.map((item) => (
                  <option key={item} value={item}>
                    {networkNames[item]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {looking ? <LoadingBlock label="Looking for wallets" /> : null}
          {!looking && wallets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-4 py-5 text-sm leading-6 text-muted-foreground">
              No browser wallet was found. Install a wallet that injects window.ethereum, then look again.
            </div>
          ) : null}
          {!looking && wallets.length > 0 ? (
            <div className="space-y-3">
              {wallets.map((choice) => (
                <button
                  key={choice.uuid}
                  type="button"
                  className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-3 text-left transition hover:bg-accent disabled:opacity-50"
                  onClick={() => void connectWallet(choice)}
                  disabled={linkingId !== null}
                >
                  {choice.icon ? (
                    <img src={choice.icon} alt="" className="h-10 w-10 rounded-md" />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-md bg-gold font-serif text-sidebar">
                      {choice.name.slice(0, 1)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{choice.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {linkingId === choice.uuid ? "Waiting for the wallet" : `Open on ${networkNames[network]}`}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          {linkError ? <p className="text-sm text-destructive">{linkError}</p> : null}
          <Button type="button" variant="outline" onClick={() => void refreshWallets()} disabled={looking || linkingId !== null}>
            Look again
          </Button>
        </div>
      </Dialog>
    </>
  );
}
