import { and, eq, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { exchangeRates } from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { unprocessable } from '../lib/http.js';
import type { RateSource } from '@billspilt/shared';

export type ResolvedRate = {
  rate: number;
  source: RateSource;
  rateDate: string; // YYYY-MM-DD
};

const FRANKFURTER_BASE = 'https://api.frankfurter.dev/v1';

/**
 * Resolve `1 base = ? quote` for a given date with the priority:
 *   1. Manual rate set on this ledger
 *   2. Configured card-network source for this ledger (placeholder → null)
 *   3. Global ECB cache
 *   4. Live ECB fetch (frankfurter.dev) → write into global cache
 *   5. Throw 422 with actionable message
 */
export async function resolveRate(
  db: DB,
  args: {
    ledgerId: string;
    base: string;
    quote: string;
    date: string; // YYYY-MM-DD
    preferredSource: RateSource;
  },
): Promise<ResolvedRate> {
  const { ledgerId, date } = args;
  const base = args.base.toUpperCase();
  const quote = args.quote.toUpperCase();

  if (base === quote) return { rate: 1, source: 'manual', rateDate: date };

  // 1. Manual override on this ledger.
  const manual = await db
    .select({ rate: exchangeRates.rate })
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.ledgerId, ledgerId),
        eq(exchangeRates.source, 'manual'),
        eq(exchangeRates.baseCurrency, base),
        eq(exchangeRates.quoteCurrency, quote),
        eq(exchangeRates.rateDate, date),
      ),
    )
    .get();
  if (manual) return { rate: manual.rate, source: 'manual', rateDate: date };

  // 2. Card-network source (V2 — providers return null in MVP).
  if (
    args.preferredSource === 'visa' ||
    args.preferredSource === 'mastercard' ||
    args.preferredSource === 'jcb'
  ) {
    const cardRate = await fetchCardNetworkRate(args.preferredSource, base, quote, date);
    if (cardRate != null) {
      await persistRate(db, {
        ledgerId: null,
        source: args.preferredSource,
        base,
        quote,
        date,
        rate: cardRate,
      });
      return { rate: cardRate, source: args.preferredSource, rateDate: date };
    }
  }

  // 3. Global ECB cache.
  const cached = await db
    .select({ rate: exchangeRates.rate })
    .from(exchangeRates)
    .where(
      and(
        sql`${exchangeRates.ledgerId} IS NULL`,
        eq(exchangeRates.source, 'ecb'),
        eq(exchangeRates.baseCurrency, base),
        eq(exchangeRates.quoteCurrency, quote),
        eq(exchangeRates.rateDate, date),
      ),
    )
    .get();
  if (cached) return { rate: cached.rate, source: 'ecb', rateDate: date };

  // 4. Live ECB fetch.
  const live = await fetchEcbRate(base, quote, date);
  if (live != null) {
    await persistRate(db, {
      ledgerId: null,
      source: 'ecb',
      base,
      quote,
      date: live.rateDate,
      rate: live.rate,
    });
    return { rate: live.rate, source: 'ecb', rateDate: live.rateDate };
  }

  throw unprocessable(`exchange rate unavailable for ${base}→${quote} on ${date}`, {
    hint: '請至帳本設定手動匯率',
  });
}

async function fetchEcbRate(
  base: string,
  quote: string,
  date: string,
): Promise<{ rate: number; rateDate: string } | null> {
  const url = `${FRANKFURTER_BASE}/${date}?from=${base}&to=${quote}`;
  try {
    const res = await fetch(url, { cf: { cacheTtl: 21600 } });
    if (!res.ok) return null;
    const json = (await res.json()) as { rates?: Record<string, number>; date?: string };
    const r = json.rates?.[quote];
    if (typeof r !== 'number' || !json.date) return null;
    return { rate: r, rateDate: json.date };
  } catch {
    return null;
  }
}

/** Placeholder for VISA/JCB/Mastercard rate sources. Returns null in MVP. */
async function fetchCardNetworkRate(
  _source: 'visa' | 'mastercard' | 'jcb',
  _base: string,
  _quote: string,
  _date: string,
): Promise<number | null> {
  return null;
}

async function persistRate(
  db: DB,
  r: {
    ledgerId: string | null;
    source: RateSource;
    base: string;
    quote: string;
    date: string;
    rate: number;
  },
): Promise<void> {
  try {
    await db
      .insert(exchangeRates)
      .values({
        id: ulid(),
        ledgerId: r.ledgerId,
        source: r.source,
        baseCurrency: r.base,
        quoteCurrency: r.quote,
        rate: r.rate,
        rateDate: r.date,
        fetchedAt: Date.now(),
      })
      .onConflictDoNothing();
  } catch (err) {
    // Concurrent writes can lose the race; the unique index ensures correctness.
    console.warn('persistRate conflict', err);
  }
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
