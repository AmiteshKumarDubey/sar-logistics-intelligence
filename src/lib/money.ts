/**
 * Exact scaled-integer arithmetic using BigInt to avoid IEEE-754 floating-point
 * drift during multi-currency consolidation.
 *
 * Representation:
 * - Native monetary amounts scaled by 10^2 (cents / paise)
 * - FX rates scaled by 10^4 (supports rates like 84.1234)
 * - Product (amount * fxRate) stored in exact 10^6 INR units
 * - Rounding occurs ONCE for display using ROUND_HALF_UP (away from zero).
 */

const AMOUNT_DECIMALS = 2;
const RATE_DECIMALS = 4;
const PRODUCT_DECIMALS = AMOUNT_DECIMALS + RATE_DECIMALS; // 6

export const AMOUNT_SCALE = 10n ** BigInt(AMOUNT_DECIMALS); // 100n
export const RATE_SCALE = 10n ** BigInt(RATE_DECIMALS); // 10_000n
export const PRODUCT_SCALE = 10n ** BigInt(PRODUCT_DECIMALS); // 1_000_000n

/**
 * Parse a decimal number or string into a BigInt scaled by 10^decimals,
 * rounding half-up away from zero if extra fractional digits exist.
 */
export function toScaled(value: number | string, decimals: number): bigint {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`Invalid numeric value: ${value}`);
  }
  const str = typeof value === 'number' ? value.toFixed(decimals + 2) : value.trim();
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) {
    throw new Error(`Cannot parse decimal value: "${str}"`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2];
  const fracRaw = match[3] ?? '';
  const scale = 10n ** BigInt(decimals);

  if (fracRaw.length <= decimals) {
    const padded = fracRaw.padEnd(decimals, '0');
    return sign * (BigInt(intPart) * scale + BigInt(padded || '0'));
  }

  const kept = fracRaw.slice(0, decimals);
  const nextDigit = Number(fracRaw[decimals]);
  let scaled = BigInt(intPart) * scale + BigInt(kept || '0');
  if (nextDigit >= 5) {
    scaled += 1n;
  }
  return sign * scaled;
}

/** Integer division rounded half-up (symmetric away from zero). */
export function roundDivHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new Error('Division by zero');
  }
  const negative = (numerator < 0n) !== (denominator < 0n);
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const q = absNum / absDen;
  const r = absNum % absDen;
  const rounded = r * 2n >= absDen ? q + 1n : q;
  return negative ? -rounded : rounded;
}

/** Multiply native amount (number) by FX rate (number) into exact 10^6 INR BigInt. */
export function multiplyAmountByRate(amount: number, rate: number): bigint {
  const amtScaled = toScaled(amount, AMOUNT_DECIMALS);
  const rateScaled = toScaled(rate, RATE_DECIMALS);
  return amtScaled * rateScaled;
}

/** Convert exact 10^6 INR BigInt to a display JS number rounded to 2 decimal places. */
export function productScaledToNumber2(value: bigint): number {
  const paise = roundDivHalfUp(value, PRODUCT_SCALE / AMOUNT_SCALE); // / 10_000n
  return Number(paise) / 100;
}

/** Compute percentage (gp / rev * 100) rounded to 2 decimal places; null when rev === 0. */
export function computeWeightedGpPct(gpScaled: bigint, revScaled: bigint): number | null {
  if (revScaled === 0n) {
    return null;
  }
  // Multiply by 10_000 (100 * 100) to get basis-points-hundredths (2 decimal percent)
  const pctScaled = roundDivHalfUp(gpScaled * 10_000n, revScaled);
  return Number(pctScaled) / 100;
}
