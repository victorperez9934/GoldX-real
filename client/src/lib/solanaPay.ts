import { WalletConnectError } from "@/lib/wallet";

type SolanaProvider = {
  connect(): Promise<{ publicKey: { toBase58(): string } }>;
  publicKey?: { toBase58(): string };
  signAndSendTransaction(transaction: object): Promise<{ signature: string }>;
};

export function solanaProvider() {
  const provider = (window as Window & { solana?: SolanaProvider }).solana;
  return provider?.signAndSendTransaction ? provider : null;
}

export async function sendSolPayment(to: string, lamports: string) {
  const provider = solanaProvider();

  if (!provider) {
    throw new WalletConnectError("NO_WALLET", "No Solana wallet was found. Send the exact amount, then paste the signature.");
  }

  const units = BigInt(lamports);

  if (units > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new WalletConnectError("INVALID_AMOUNT", "The Solana amount is too large to send from this browser.");
  }

  const { Connection, PublicKey, SystemProgram, Transaction } = await import("@solana/web3.js");
  const connected = await provider.connect();
  const from = new PublicKey((provider.publicKey ?? connected.publicKey).toBase58());
  const transaction = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: from,
      toPubkey: new PublicKey(to),
      lamports: Number(units),
    }),
  );
  transaction.feePayer = from;
  const connection = new Connection("https://api.mainnet-beta.solana.com", "confirmed");
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  const result = await provider.signAndSendTransaction(transaction);

  if (!result.signature) {
    throw new WalletConnectError("INVALID_TRANSACTION", "The Solana wallet did not return a signature.");
  }

  return result.signature;
}
