import { compareDecimal, divideDecimal, trimDecimal } from "@/lib/decimal";

export function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatUsd(value: string, currency = "USD") {
  const numeric = Number(trimDecimal(value));
  if (!Number.isFinite(numeric)) {
    return value;
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatCoin(value: string) {
  const scale = compareDecimal(value, "1");
  const places = scale !== null && scale >= 0 ? 2 : 6;
  const rounded = divideDecimal(value, "1", places);
  const trimmed = trimDecimal(rounded ?? value);
  const numeric = Number(trimmed);

  if (!Number.isFinite(numeric)) {
    return trimmed;
  }

  return new Intl.NumberFormat("en-US", { maximumFractionDigits: places }).format(numeric);
}

export function formatRate(value: string) {
  const scale = compareDecimal(value, "1");

  if (scale !== null && scale >= 0) {
    return formatUsd(value);
  }

  const rounded = divideDecimal(value, "1", 5);
  return `$${trimDecimal(rounded ?? value)}`;
}

export function formatUnit(value: string) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return value;
  }

  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  }).format(numeric);
}

export function formatGrams(value: string) {
  const trimmed = trimDecimal(value);
  const [whole, fraction = ""] = trimmed.split(".");
  const wholeNumber = Number(whole);
  const wholeText = Number.isSafeInteger(wholeNumber)
    ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(wholeNumber)
    : whole;
  const shown = fraction.slice(0, /[1-9]/.test(fraction.slice(4)) ? 8 : 4).replace(/0+$/, "");
  return shown ? `${wholeText}.${shown}` : wholeText;
}

export function formatLedgerAmount(asset: string, value: string) {
  if (compareDecimal(value, "0") === 0) {
    return "—";
  }

  if (asset === "USD") {
    return formatUsd(value);
  }

  const unit = asset === "GLDX" ? "GLDX" : "g";
  return `${formatGrams(value)} ${unit}`;
}

export function titleCase(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function shortId(value: string) {
  if (value.length <= 14) {
    return value;
  }

  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}
