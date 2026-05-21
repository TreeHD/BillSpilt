import { Hono } from 'hono';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { convertMinor } from '@billspilt/shared';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import {
  exchangeRates,
  expenseShares,
  expenses,
  ledgers,
  settlements,
} from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { mutate, notifyRoom } from '../services/audit.js';
import { resolveRate } from '../services/fx.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { jsonOk, notFound } from '../lib/http.js';

export const ratesRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

ratesRoutes.get('/:id/rates', async (c) => {
  const ledgerId = c.req.param('id');
  const db = getDb(c);
  const rows = await db
    .select()
    .from(exchangeRates)
    .where(eq(exchangeRates.ledgerId, ledgerId))
    .orderBy(desc(exchangeRates.rateDate))
    .all();
  return jsonOk(c, { items: rows });
});

const UpsertRateBody = z.object({
  baseCurrency: z.string().length(3).toUpperCase(),
  quoteCurrency: z.string().length(3).toUpperCase(),
  rate: z.number().positive(),
  rateDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

ratesRoutes.post('/:id/rates', zValidator('json', UpsertRateBody), async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb(c);
  const now = Date.now();
  const id = ulid();

  const row = {
    id,
    ledgerId,
    source: 'manual' as const,
    baseCurrency: body.baseCurrency,
    quoteCurrency: body.quoteCurrency,
    rate: body.rate,
    rateDate: body.rateDate,
    fetchedAt: now,
  };

  await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'rate',
    entityId: id,
    action: 'create',
    before: null,
    after: row,
    build: () => [
      db
        .insert(exchangeRates)
        .values(row)
        .onConflictDoUpdate({
          target: [
            exchangeRates.ledgerId,
            exchangeRates.source,
            exchangeRates.baseCurrency,
            exchangeRates.quoteCurrency,
            exchangeRates.rateDate,
          ],
          set: { rate: body.rate, fetchedAt: now },
        }),
    ],
  });
  return jsonOk(c, { id }, 201);
});

/**
 * Recompute every expense + settlement's `amount_in_book` against the current
 * rate-resolution. Uses the ledger's `book_currency` and the ROW's recorded
 * `rate_date_used` to keep historical dates stable.
 */
ratesRoutes.post('/:id/recompute-rates', async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const db = getDb(c);
  const ledger = await db.select().from(ledgers).where(eq(ledgers.id, ledgerId)).get();
  if (!ledger) throw notFound();

  const expenseRows = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.ledgerId, ledgerId), isNull(expenses.deletedAt)))
    .all();

  const settlementRows = await db
    .select()
    .from(settlements)
    .where(and(eq(settlements.ledgerId, ledgerId), isNull(settlements.deletedAt)))
    .all();

  let touched = 0;
  for (const e of expenseRows) {
    const fx = await resolveRate(db, {
      ledgerId,
      base: e.currency,
      quote: ledger.bookCurrency,
      date: e.rateDateUsed,
      preferredSource: ledger.rateSource,
    });
    const newBookAmount = convertMinor(e.amount, e.currency, ledger.bookCurrency, fx.rate);
    if (newBookAmount === e.amountInBook && fx.rate === e.rateUsed) continue;
    touched++;
    await db
      .update(expenses)
      .set({
        amountInBook: newBookAmount,
        rateUsed: fx.rate,
        rateSourceUsed: fx.source,
        rateDateUsed: fx.rateDate,
        updatedAt: Date.now(),
      })
      .where(eq(expenses.id, e.id));
    // Re-balance shares proportionally for `equal` splits; preserve ratios for others.
    await rebalanceShares(db, e.id, newBookAmount, e.amountInBook);
  }

  for (const s of settlementRows) {
    const fx = await resolveRate(db, {
      ledgerId,
      base: s.currency,
      quote: ledger.bookCurrency,
      date: new Date(s.settledAt).toISOString().slice(0, 10),
      preferredSource: ledger.rateSource,
    });
    const newBookAmount = convertMinor(s.amount, s.currency, ledger.bookCurrency, fx.rate);
    if (newBookAmount === s.amountInBook && fx.rate === s.rateUsed) continue;
    touched++;
    await db
      .update(settlements)
      .set({ amountInBook: newBookAmount, rateUsed: fx.rate })
      .where(eq(settlements.id, s.id));
  }

  await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'ledger',
    entityId: ledgerId,
    action: 'update',
    before: null,
    after: { recomputed: touched },
    build: () => [
      db.update(ledgers).set({ updatedAt: Date.now() }).where(eq(ledgers.id, ledgerId)),
    ],
  });
  await notifyRoom(c.env.LEDGER_ROOM, ledgerId, {
    ledgerVersion: ledger.version + 1,
    type: 'rates.recomputed',
    data: { touched },
  });
  return jsonOk(c, { touched });
});

async function rebalanceShares(
  db: ReturnType<typeof getDb>,
  expenseId: string,
  newTotal: number,
  oldTotal: number,
): Promise<void> {
  if (oldTotal === 0) return;
  const rows = await db
    .select()
    .from(expenseShares)
    .where(eq(expenseShares.expenseId, expenseId))
    .all();
  if (rows.length === 0) return;

  // Scale proportionally; absorb rounding into the last row.
  let consumed = 0;
  rows.forEach((r, i) => {
    const isLast = i === rows.length - 1;
    const next = isLast ? newTotal - consumed : Math.round((r.shareAmount / oldTotal) * newTotal);
    consumed += next;
    void db
      .update(expenseShares)
      .set({ shareAmount: next })
      .where(eq(expenseShares.id, r.id))
      .run();
  });
}
