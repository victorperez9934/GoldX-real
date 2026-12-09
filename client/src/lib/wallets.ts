import type { ChainNetwork } from "@/lib/types";

export const chainIds: Record<ChainNetwork, number> = {
  ETHEREUM: 1,
  POLYGON: 137,
  SEPOLIA: 11155111,
  AMOY: 80002,
};

export type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
};

export type DiscoveredWallet = {
  uuid: string;
  name: string;
  icon: string;
  provider: Eip1193Provider;
};

type AnnounceEvent = CustomEvent<{
  info: { uuid: string; name: string; icon: string };
  provider: Eip1193Provider;
}>;

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

export function discoverWallets(timeoutMs = 400) {
  return new Promise<DiscoveredWallet[]>((resolve) => {
    const found = new Map<string, DiscoveredWallet>();

    const onAnnounce = (event: Event) => {
      const detail = (event as AnnounceEvent).detail;
      if (!detail?.info?.uuid || !detail.provider) {
        return;
      }

      found.set(detail.info.uuid, {
        uuid: detail.info.uuid,
        name: detail.info.name,
        icon: detail.info.icon,
        provider: detail.provider,
      });
    };

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    window.setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);

      if (found.size === 0 && window.ethereum?.request) {
        found.set("injected", {
          uuid: "injected",
          name: window.ethereum.isMetaMask ? "MetaMask" : "Browser wallet",
          icon: "",
          provider: window.ethereum,
        });
      }

      resolve([...found.values()]);
    }, timeoutMs);
  });
}

export async function requestWalletAccounts(provider: Eip1193Provider, network: ChainNetwork) {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  const selected = accounts.filter((account) => /^0x[0-9a-fA-F]{40}$/.test(account));

  if (selected.length === 0) {
    throw new Error("The wallet did not return an address");
  }

  await ensureChain(provider, network);
  return selected;
}

export async function signWalletMessage(provider: Eip1193Provider, address: string, message: string) {
  const signature = await provider.request({ method: "personal_sign", params: [message, address] });

  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    throw new Error("The wallet did not return a signature");
  }

  return signature;
}

async function ensureChain(provider: Eip1193Provider, network: ChainNetwork) {
  const expected = chainIds[network];
  const current = Number.parseInt(String(await provider.request({ method: "eth_chainId" })), 16);

  if (current === expected) {
    return;
  }

  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: `0x${expected.toString(16)}` }],
    });
  } catch {
    throw new Error(`Switch this wallet to ${network} before linking it`);
  }

  const switched = Number.parseInt(String(await provider.request({ method: "eth_chainId" })), 16);

  if (switched !== expected) {
    throw new Error(`Switch this wallet to ${network} before linking it`);
  }
}
