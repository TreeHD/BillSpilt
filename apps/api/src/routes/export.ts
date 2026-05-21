import { Hono } from 'hono';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { expenseShares, expenses, ledgerMembers, ledgers, settlements } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { notFound } from '../lib/http.js';

export const exportRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

/**
 * CSV export of a ledger: one row per expense share + one row per settlement.
 * Encoded UTF-8 with BOM so Excel opens it cleanly.
 */
exportRoutes.get('/:id/export.csv', async (c) => {
  const ledgerId = c.req.param('id');
  const db = getDb(c);

  const ledger = await db.select().from(ledgers).where(eq(ledgers.id, ledgerId)).get();
  if (!ledger) throw notFound();

  const members = await db
    .select({ id: ledgerMembers.id, name: ledgerMembers.displayName })
    .from(ledgerMembers)
    .where(eq(ledgerMembers.ledgerId, ledgerId))
    .all();
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  const expenseRows = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.ledgerId, ledgerId), isNull(expenses.deletedAt)))
    .orderBy(desc(expenses.spentAt))
    .all();
  const shareRows = await db
    .select()
    .from(expenseShares)
    .all();
  const sharesByExpense = new Map<string, typeof shareRows>();
  for (const s of shareRows) {
    const arr = sharesByExpense.get(s.expenseId) ?? [];
    arr.push(s);
    sharesByExpense.set(s.expenseId, arr);
  }

  const settlementRows = await db
    .select()
    .from(settlements)
    .where(and(eq(settlements.ledgerId, ledgerId), isNull(settlements.deletedAt)))
    .orderBy(desc(settlements.settledAt))
    .all();

  const lines: string[] = [];
  lines.push(
    [
      'type',
      'date',
      'note',
      'currency',
      'amount',
      'book_currency',
      'amount_in_book',
      'rate',
      'rate_source',
      'payer_or_from',
      'member_or_to',
      'share_in_book',
    ]
      .map(csv)
      .join(','),
  );

  for (const e of expenseRows) {
    const shares = sharesByExpense.get(e.id) ?? [];
    const date = new Date(e.spentAt).toISOString().slice(0, 10);
    if (shares.length === 0) {
      lines.push(
        [
          'expense',
          date,
          e.note ?? '',
          e.currency,
          formatAmount(e.amount, e.currency),
          ledger.bookCurrency,
          formatAmount(e.amountInBook, ledger.bookCurrency),
          e.rateUsed,
          e.rateSourceUsed,
          memberName.get(e.paidBy) ?? '',
          '',
          '',
        ]
          .map(csv)
          .join(','),
      );
      continue;
    }
    for (const s of shares) {
      lines.push(
        [
          'expense',
          date,
          e.note ?? '',
          e.currency,
          formatAmount(e.amount, e.currency),
          ledger.bookCurrency,
          formatAmount(e.amountInBook, ledger.bookCurrency),
          e.rateUsed,
          e.rateSourceUsed,
          memberName.get(e.paidBy) ?? '',
          memberName.get(s.memberId) ?? '',
          formatAmount(s.shareAmount, ledger.bookCurrency),
        ]
          .map(csv)
          .join(','),
      );
    }
  }

  for (const s of settlementRows) {
    const date = new Date(s.settledAt).toISOString().slice(0, 10);
    lines.push(
      [
        'settlement',
        date,
        s.note ?? '',
        s.currency,
        formatAmount(s.amount, s.currency),
        ledger.bookCurrency,
        formatAmount(s.amountInBook, ledger.bookCurrency),
        s.rateUsed,
        '',
        memberName.get(s.fromMember) ?? '',
        memberName.get(s.toMember) ?? '',
        formatAmount(s.amountInBook, ledger.bookCurrency),
      ]
        .map(csv)
        .join(','),
    );
  }

  const body = '﻿' + lines.join('\n');
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="billspilt-${ledger.name.replace(/[^a-z0-9-]/gi, '_')}.csv"`,
    },
  });
});

function csv(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function formatAmount(minor: number, currency: string): string {
  const decimals: Record<string, number> = { JPY: 0, KRW: 0, TWD: 0, VND: 0, IDR: 0 };
  const d = decimals[currency.toUpperCase()] ?? 2;
  return (minor / 10 ** d).toFixed(d);
}
