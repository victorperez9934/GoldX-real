import { useQueries } from "@tanstack/react-query";
import type { ChainAccountView, ChainNetwork } from "@/lib/types";

export const chainNetworks: ChainNetwork[] = ["ETHEREUM", "POLYGON", "SEPOLIA", "AMOY"];

export const networkNames: Record<ChainNetwork, string> = {
  ETHEREUM: "Ethereum",
  POLYGON: "Polygon",
  SEPOLIA: "Sepolia",
  AMOY: "Polygon Amoy",
};

const connectedWalletKey = "goldx.browserWallet";

function emptyAccount(): ChainAccountView {
  return {
    account: null,
    onChainBalanceGrams: null,
    onChainBalanceStatus: "NOT_OBSERVED",
    disclaimer: "The connected address stays in this browser.",
  };
}

export function readConnectedWallet(): ChainAccountView | null {
  try {
    const raw = localStorage.getItem(connectedWalletKey);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as ChainAccountView;
    const account = parsed.account;

    if (!account || account.status !== "VERIFIED" || !chainNetworks.includes(account.network)) {
      return null;
    }

    if (!/^0x[0-9a-fA-F]{40}$/.test(account.address)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function saveConnectedWallet(network: ChainNetwork, address: string): ChainAccountView {
  const now = new Date().toISOString();
  const saved: ChainAccountView = {
    account: {
      id: "browser",
      network,
      address,
      status: "VERIFIED",
      verifiedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    onChainBalanceGrams: null,
    onChainBalanceStatus: "NOT_OBSERVED",
    disclaimer: "The connected address stays in this browser.",
  };
  localStorage.setItem(connectedWalletKey, JSON.stringify(saved));
  return saved;
}

export function clearConnectedWallet() {
  localStorage.removeItem(connectedWalletKey);
}

export function accountForNetwork(network: ChainNetwork): ChainAccountView {
  const saved = readConnectedWallet();

  if (saved?.account?.network === network) {
    return saved;
  }

  return emptyAccount();
}

export function useChainAccounts() {
  return useQueries({
    queries: chainNetworks.map((network) => ({
      queryKey: ["chain-account", network],
      queryFn: () => Promise.resolve(accountForNetwork(network)),
      initialData: () => accountForNetwork(network),
    })),
  });
}

export function verifiedAccount(accounts: { data?: ChainAccountView }[]) {
  for (const account of accounts) {
    if (account.data?.account?.status === "VERIFIED") {
      return account.data.account;
    }
  }

  return null;
}
