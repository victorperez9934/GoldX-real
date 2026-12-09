export class WalletConnectError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "WalletConnectError";
    this.code = code;
  }
}

type Eip1193 = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
};

const knownChains: Record<number, { chainName: string; rpcUrls: string[]; nativeCurrency: { name: string; symbol: string; decimals: number } }> = {
  1: {
    chainName: "Ethereum",
    rpcUrls: ["https://cloudflare-eth.com"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  137: {
    chainName: "Polygon",
    rpcUrls: ["https://polygon-rpc.com"],
    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
  },
  11155111: {
    chainName: "Sepolia",
    rpcUrls: ["https://rpc.sepolia.org"],
    nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
  },
  80002: {
    chainName: "Polygon Amoy",
    rpcUrls: ["https://rpc-amoy.polygon.technology"],
    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
  },
};

export function injectedProvider(): Eip1193 | null {
  const candidate = (window as Window & { ethereum?: Eip1193 }).ethereum;

  if (!candidate || typeof candidate.request !== "function") {
    return null;
  }

  return candidate;
}

export async function requestWalletAccount(existing?: Eip1193) {
  const provider = existing ?? injectedProvider();

  if (!provider) {
    throw new WalletConnectError("NO_WALLET", "No browser wallet was found. Install a wallet that injects window.ethereum.");
  }

  let accounts: unknown;

  try {
    accounts = await provider.request({ method: "eth_requestAccounts" });
  } catch (error) {
    throw mapWalletError(error);
  }

  const address = Array.isArray(accounts) ? String(accounts[0] ?? "") : "";

  if (!/^0x[0-9a-fA-F]{40}$/i.test(address)) {
    throw new WalletConnectError("NO_ACCOUNT", "The wallet did not return an account.");
  }

  return { provider, address };
}

export async function ensureChain(provider: Eip1193, chainId: number) {
  const current = String(await provider.request({ method: "eth_chainId" }));

  if (Number(current) === chainId) {
    return;
  }

  const target = `0x${chainId.toString(16)}`;

  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: target }] });
  } catch (error) {
    const known = knownChains[chainId];

    if (walletErrorCode(error) === 4902 && known) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: target, chainName: known.chainName, rpcUrls: known.rpcUrls, nativeCurrency: known.nativeCurrency }],
      });
    } else {
      throw mapWalletError(error);
    }
  }

  const after = String(await provider.request({ method: "eth_chainId" }));

  if (Number(after) !== chainId) {
    throw new WalletConnectError("WRONG_NETWORK", "The wallet is on a different network from the one selected in GoldX.");
  }
}

export async function sendNativePayment(provider: Eip1193, from: string, to: string, valueWei: string) {
  const value = `0x${BigInt(valueWei).toString(16)}`;

  try {
    const hash = await provider.request({
      method: "eth_sendTransaction",
      params: [{ from, to, value }],
    });

    if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) {
      throw new WalletConnectError("INVALID_TRANSACTION", "The wallet did not return a transaction hash.");
    }

    return hash;
  } catch (error) {
    if (error instanceof WalletConnectError) {
      throw error;
    }

    throw mapWalletError(error);
  }
}

export async function signLinkMessage(provider: Eip1193, address: string, message: string) {
  try {
    const signature = await provider.request({ method: "personal_sign", params: [message, address] });

    if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
      throw new WalletConnectError("INVALID_SIGNATURE", "The wallet did not return a signature.");
    }

    return signature;
  } catch (error) {
    if (error instanceof WalletConnectError) {
      throw error;
    }

    throw mapWalletError(error);
  }
}

function walletErrorCode(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error ? Number(error.code) : undefined;
}

function mapWalletError(error: unknown) {
  if (error instanceof WalletConnectError) {
    return error;
  }

  if (walletErrorCode(error) === 4001) {
    return new WalletConnectError("REJECTED", "The wallet request was rejected.");
  }

  const message = error instanceof Error ? error.message : "The wallet request failed.";
  return new WalletConnectError("WALLET_ERROR", message);
}
