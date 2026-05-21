import { Hono } from 'hono';
import { and, eq, isNull } from 'drizzle-orm';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import {
  debtEdges,
  expenseShares,
  expenses,
  ledgers,
  settlements,
} from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { computeBalances } from '../services/balance.js';
import { rawDebtsFromExpenseShares, simplifyDebts } from '../services/simplify.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { jsonOk, notFound } from '../lib/http.js';

export const debtGraphRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

/**
 * Compute simplified + raw debt edges. The simplified result is cached in
 * `debt_edges` and refreshed lazily when the ledger version advances.
 */
debtGraphRoutes.get('/:id/debt-graph', async (c) => {
  const ledgerId = c.req.param('id');
  const db = getDb(c);

  const ledger = await db
    .select({ version: ledgers.version })
    .from(ledgers)
    .where(eq(ledgers.id, ledgerId))
    .get();
  if (!ledger) throw notFound();

  // Compute fresh; D1 is fast enough for the small sizes we expect.
  const balances = await computeBalances(db, ledgerId);
  const simplified = simplifyDebts(balances);

  // Replace cached edges atomically.
  const now = Date.now();
  await db.batch([
    db.delete(debtEdges).where(eq(debtEdges.ledgerId, ledgerId)),
    ...(simplified.length === 0
      ? []
      : [
          db.insert(debtEdges).values(
            simplified.map((e) => ({
              id: ulid(),
              ledgerId,
              fromMember: e.fromMember,
              toMember: e.toMember,
              amountInBook: e.amountInBookMinor,
              computedAt: now,
              ledgerVersion: ledger.version,
            })),
          ),
        ]),
  ] as never);

  // Build raw edges from the actual share + settlement flows.
  const sharePairs = await db
    .select({
      payerId: expenses.paidBy,
      memberId: expenseShares.memberId,
      amountInBook: expenseShares.shareAmount,
    })
    .from(expenseShares)
    .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
    .where(and(eq(expenses.ledgerId, ledgerId), isNull(expenses.deletedAt)))
    .all();

  const settlementRows = await db
    .select({
      fromMember: settlements.fromMember,
      toMember: settlements.toMember,
      amountInBook: settlements.amountInBook,
    })
    .from(settlements)
    .where(and(eq(settlements.ledgerId, ledgerId), isNull(settlements.deletedAt)))
    .all();

  const raw = rawDebtsFromExpenseShares(
    sharePairs.map((s) => ({
      payerId: s.payerId,
      memberId: s.memberId,
      amountInBookMinor: s.amountInBook,
    })),
    settlementRows.map((s) => ({
      fromMember: s.fromMember,
      toMember: s.toMember,
      amountInBookMinor: s.amountInBook,
    })),
  );

  return jsonOk(c, {
    ledgerVersion: ledger.version,
    raw,
    simplified: simplified.map((e) => ({
      fromMember: e.fromMember,
      toMember: e.toMember,
      amountInBookMinor: e.amountInBookMinor,
    })),
  });
});
