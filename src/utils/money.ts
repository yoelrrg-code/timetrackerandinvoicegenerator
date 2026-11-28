/**
 * Money helpers. All arithmetic happens in integer minor units (cents) so
 * that floating point errors never leak into invoice totals. Decimals are
 * only used at the edges: parsing user input, talking to the API and
 * formatting for display.
 */

/** A non-negative decimal stored as an integer: value = units / 10^scale. */
export interface ScaledDecimal {
  units: number;
  scale: number;
}

const MINOR_UNIT_SCALE = 2;
const DECIMAL_PATTERN = /^(\d+)(?:[.,](\d*))?$|^[.,](\d+)$/;

/**
 * Parses a user-entered, non-negative decimal string ("12", "12.5", "12,50",
 * ".5") into an exact scaled integer. Accepts "," or "." as the decimal
 * separator. Returns null for empty, negative, malformed input, input with
 * more than `maxFractionDigits` decimals, or values outside the safe integer
 * range.
 */
export function parseDecimal(input: string, maxFractionDigits: number): ScaledDecimal | null {
  const match = DECIMAL_PATTERN.exec(input.trim());
  if (!match) return null;

  const intPart = match[1] ?? '0';
  const fracPart = match[2] ?? match[3] ?? '';
  if (fracPart.length > maxFractionDigits) return null;

  const units = Number(intPart + fracPart);
  if (!Number.isSafeInteger(units)) return null;
  return { units, scale: fracPart.length };
}

/**
 * Parses a user-entered money amount into cents. Returns null when the input
 * is invalid or has more than two decimals.
 */
export function parseMoneyToCents(input: string): number | null {
  const parsed = parseDecimal(input, MINOR_UNIT_SCALE);
  if (!parsed) return null;
  const cents = parsed.units * 10 ** (MINOR_UNIT_SCALE - parsed.scale);
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Integer division of non-negative numbers, rounding half up. */
function divideRoundHalfUp(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

/**
 * Computes a line amount in cents from a quantity of hours and a rate in
 * cents. Rounds half up exactly once, at the line level. Returns null if the
 * result would exceed the safe integer range.
 */
export function computeLineAmountCents(hours: ScaledDecimal, rateCents: number): number | null {
  const product = hours.units * rateCents;
  if (!Number.isSafeInteger(product * 2)) return null;
  return divideRoundHalfUp(product, 10 ** hours.scale);
}

const MS_PER_HOUR = 3_600_000;

/**
 * Computes the amount in cents for a tracked duration (in milliseconds) at an
 * hourly rate in cents. Rounds half up exactly once. Negative or non-finite
 * durations yield 0; returns null if the result would exceed the safe
 * integer range.
 */
export function computeTimeAmountCents(durationMs: number, rateCents: number): number | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0 || rateCents <= 0) return 0;
  const product = Math.floor(durationMs) * rateCents;
  if (!Number.isSafeInteger(product * 2)) return null;
  return divideRoundHalfUp(product, MS_PER_HOUR);
}

/** Sums amounts expressed in cents. */
export function sumCents(amounts: readonly number[]): number {
  return amounts.reduce((acc, cents) => acc + cents, 0);
}

/** Converts cents to a decimal number for the API wire format. */
export function centsToDecimal(cents: number): number {
  return cents / 100;
}

/** Converts a ScaledDecimal to a plain number (for non-money wire fields). */
export function scaledToNumber(value: ScaledDecimal): number {
  return value.units / 10 ** value.scale;
}

/**
 * Converts a decimal amount received from the API (number or numeric string)
 * into cents, rounding half up (away from zero for negatives). Uses the
 * shortest string representation so values like 1.005 round to 101 rather
 * than 100. Non-finite input yields 0.
 */
export function decimalToCents(value: number | string | null | undefined): number {
  const num = typeof value === 'string' ? Number(value.trim()) : Number(value ?? 0);
  if (!Number.isFinite(num)) return 0;

  const sign = num < 0 ? -1 : 1;
  const text = String(Math.abs(num));
  if (text.includes('e')) {
    return sign * Math.round(Math.abs(num) * 100);
  }

  const [intPart, fracPart = ''] = text.split('.');
  const kept = Number(intPart + fracPart.slice(0, MINOR_UNIT_SCALE).padEnd(MINOR_UNIT_SCALE, '0'));
  const roundUp = fracPart.length > MINOR_UNIT_SCALE && Number(fracPart[MINOR_UNIT_SCALE]) >= 5;
  return sign * (kept + (roundUp ? 1 : 0));
}

/**
 * Formats cents as a localized currency string using the given ISO 4217
 * currency code (e.g. 1234 + "EUR" -> "€12.34"). Falls back to
 * "<CODE> 12.34" if Intl does not support the currency.
 */
export function formatCents(cents: number, currency: string, locale?: string): string {
  const amount = centsToDecimal(cents);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/**
 * Sums amounts grouped by currency. Amounts in different currencies must
 * never be added together.
 */
export function sumCentsByCurrency<T>(
  items: readonly T[],
  getCurrency: (item: T) => string,
  getCents: (item: T) => number
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const item of items) {
    const currency = getCurrency(item);
    totals.set(currency, (totals.get(currency) ?? 0) + getCents(item));
  }
  return totals;
}

/**
 * Formats per-currency totals as a single string ("$1,200.00 · €300.00").
 * Shows a zero amount in `fallbackCurrency` when there are no totals.
 */
export function formatCurrencyTotals(totals: Map<string, number>, fallbackCurrency: string): string {
  if (totals.size === 0) return formatCents(0, fallbackCurrency);
  return Array.from(totals, ([currency, cents]) => formatCents(cents, currency)).join(' · ');
}
