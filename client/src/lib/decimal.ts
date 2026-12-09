type Parsed = { int: bigint; scale: number };

function parse(input: string): Parsed | null {
  const match = /^(-?)((?:0|[1-9]\d*)(?:\.(\d+))?)$/.exec(input.trim());
  if (!match || !match[2]) {
    return null;
  }

  const fraction = match[3] ?? "";
  const digits = match[2].split(".")[0] + fraction;
  if (digits.length > 48) {
    return null;
  }

  const sign = match[1] === "-" ? -1n : 1n;
  return { int: sign * BigInt(digits || "0"), scale: fraction.length };
}

function formatFixed(int: bigint, scale: number): string {
  const negative = int < 0n;
  const digits = (negative ? -int : int).toString().padStart(scale + 1, "0");
  if (scale === 0) {
    return `${negative ? "-" : ""}${digits}`;
  }

  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

function align(left: Parsed, right: Parsed) {
  const scale = Math.max(left.scale, right.scale);
  return {
    left: left.int * 10n ** BigInt(scale - left.scale),
    right: right.int * 10n ** BigInt(scale - right.scale),
    scale,
  };
}

function roundDiv(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const quotient = absolute / denominator;
  const remainder = absolute % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export function trimDecimal(value: string): string {
  const parsed = parse(value);
  if (!parsed) {
    return value;
  }

  if (parsed.int === 0n) {
    return "0";
  }

  return formatFixed(parsed.int, parsed.scale).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

export function compareDecimal(left: string, right: string): number | null {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) {
    return null;
  }

  const aligned = align(a, b);
  if (aligned.left === aligned.right) {
    return 0;
  }

  return aligned.left > aligned.right ? 1 : -1;
}

export function addDecimal(left: string, right: string): string | null {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) {
    return null;
  }

  const aligned = align(a, b);
  return trimDecimal(formatFixed(aligned.left + aligned.right, aligned.scale));
}

export function subtractDecimal(left: string, right: string): string | null {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) {
    return null;
  }

  const aligned = align(a, b);
  return trimDecimal(formatFixed(aligned.left - aligned.right, aligned.scale));
}

export function multiplyDecimal(left: string, right: string, resultScale: number): string | null {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b || resultScale < 0) {
    return null;
  }

  const product = a.int * b.int;
  const productScale = a.scale + b.scale;
  if (productScale <= resultScale) {
    return formatFixed(product * 10n ** BigInt(resultScale - productScale), resultScale);
  }

  const factor = 10n ** BigInt(productScale - resultScale);
  return formatFixed(roundDiv(product, factor), resultScale);
}

export function divideDecimal(left: string, right: string, resultScale: number): string | null {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b || b.int === 0n || resultScale < 0) {
    return null;
  }

  const numerator = a.int * 10n ** BigInt(b.scale + resultScale);
  const denominator = b.int * 10n ** BigInt(a.scale);
  return formatFixed(roundDiv(numerator, denominator), resultScale);
}

export function isPurchaseQuantity(value: string): boolean {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(value.trim())) {
    return false;
  }

  const aboveZero = compareDecimal(value, "0");
  const withinCap = compareDecimal(value, "10000");
  return aboveZero === 1 && withinCap !== null && withinCap <= 0;
}
