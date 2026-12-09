import { addDecimal, compareDecimal, subtractDecimal } from "@/lib/decimal";
import type { Transaction } from "@/lib/types";

const credits = new Set<Transaction["type"]>(["PURCHASE", "MINT"]);
const debits = new Set<Transaction["type"]>(["REDEMPTION", "BURN"]);

export type HoldingPoint = {
  at: string;
  label: string;
  grams: number;
};

function signedGrams(value: string) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

export function holdingsSeries(input: {
  balance: string;
  transactions: Transaction[];
  total: number;
  openedAt?: string;
}) {
  if (input.transactions.some((transaction) => transaction.status === "COMPLETED" && transaction.type === "TRANSFER")) {
    return { points: [] as HoldingPoint[], truncated: input.total > input.transactions.length, unreliable: true };
  }

  const relevant = input.transactions
    .filter((transaction) => transaction.status === "COMPLETED" && (credits.has(transaction.type) || debits.has(transaction.type)))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));

  if (relevant.length === 0) {
    if (compareDecimal(input.balance, "0") === 1) {
      return {
        points: [toPoint(new Date().toISOString(), input.balance)],
        truncated: false,
        unreliable: false,
      };
    }
    return { points: [] as HoldingPoint[], truncated: false, unreliable: false };
  }

  let beforeOldest = input.balance;
  const afterEach = relevant.map((transaction) => {
    const after = beforeOldest;
    const next = credits.has(transaction.type)
      ? subtractDecimal(beforeOldest, transaction.quantityGrams)
      : addDecimal(beforeOldest, transaction.quantityGrams);
    if (!next) {
      return null;
    }
    beforeOldest = next;
    return { at: transaction.createdAt, grams: after };
  });

  if (afterEach.some((step) => step === null)) {
    return { points: [] as HoldingPoint[], truncated: input.total > input.transactions.length, unreliable: true };
  }

  const chronological = afterEach.filter((step): step is { at: string; grams: string } => step !== null).reverse();
  const truncated = input.total > input.transactions.length;
  const points = chronological.map((step) => toPoint(step.at, step.grams));
  const oldest = points[0];

  if (!truncated && input.openedAt && oldest && Date.parse(input.openedAt) < Date.parse(oldest.at)) {
    points.unshift(toPoint(input.openedAt, beforeOldest));
  }

  const latest = points.at(-1);
  if (latest && Date.parse(latest.at) < Date.now() - 1000) {
    points.push(toPoint(new Date().toISOString(), input.balance));
  }

  return { points, truncated, unreliable: false };
}

function toPoint(at: string, grams: string): HoldingPoint {
  const date = new Date(at);
  return {
    at,
    grams: signedGrams(grams),
    label: Number.isNaN(date.getTime())
      ? at
      : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date),
  };
}
