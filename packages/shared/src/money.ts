import { CURRENCY_DECIMALS } from './constants/currencies.js';

export function decimalsFor(currency: string): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;
}

/** Convert a decimal-string user input ("123.45") into integer minor units. */
export function toMinor(amount: string | number, currency: string): number {
  const decimals = decimalsFor(currency);
  const factor = 10 ** decimals;
  const n = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(n)) throw new Error(`invalid amount: ${amount}`);
  return Math.round(n * factor);
}

/** Convert integer minor units back to a number for display. */
export function fromMinor(minor: number, currency: string): number {
  const decimals = decimalsFor(currency);
  return minor / 10 ** decimals;
}

export function formatMoney(minor: number, currency: string, locale = 'zh-TW'): string {
  const decimals = decimalsFor(currency);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(fromMinor(minor, currency));
}

/**
 * Convert minor units between currencies given a "1 base = rate quote" rate.
 * Rounds to the quote currency's minor unit.
 */
export function convertMinor(
  baseMinor: number,
  baseCurrency: string,
  quoteCurrency: string,
  rate: number,
): number {
  if (baseCurrency.toUpperCase() === quoteCurrency.toUpperCase()) return baseMinor;
  const baseDecimals = decimalsFor(baseCurrency);
  const quoteDecimals = decimalsFor(quoteCurrency);
  const baseValue = baseMinor / 10 ** baseDecimals;
  const quoteValue = baseValue * rate;
  return Math.round(quoteValue * 10 ** quoteDecimals);
}

/**
 * Distribute a total across N shares as evenly as possible without losing pennies.
 * Returns an array of integer minor units summing exactly to `totalMinor`.
 */
export function splitEqually(totalMinor: number, parts: number): number[] {
  if (parts <= 0) throw new Error('parts must be > 0');
  const base = Math.trunc(totalMinor / parts);
  const remainder = totalMinor - base * parts;
  const sign = totalMinor < 0 ? -1 : 1;
  const shares = Array.from({ length: parts }, () => base);
  // Distribute the rounding remainder one minor unit at a time across the first |remainder| shares.
  for (let i = 0; i < Math.abs(remainder); i++) {
    shares[i] = (shares[i] ?? 0) + sign;
  }
  return shares;
}
