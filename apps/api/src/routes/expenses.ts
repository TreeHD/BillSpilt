import { Hono } from 'hono';
import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import { zValidator } from '@hono/zod-validator';
import {
  CreateExpenseRequestSchema,
  UpdateExpenseRequestSchema,
  convertMinor,
  splitEqually,
} from '@billspilt/shared';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import {
  currenciesInLedger,
  expenseShares,
  expenses,
  ledgerMembers,
  ledgers,
} from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { mutate, notifyRoom } from '../services/audit.js';
import { resolveRate, todayUtc } from '../services/fx.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { badRequest, jsonOk, notFound } from '../lib/http.js';

export const expensesRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

const PAGE_SIZE = 30;

expensesRoutes.get('/:id/expenses', async (c) => {
  const ledgerId = c.req.param('id');
  const cursor = c.req.query('cursor');
  const db = getDb(c);

  const baseConditions = [eq(expenses.ledgerId, ledgerId), isNull(expenses.deletedAt)];
  if (cursor) {
    const cursorTime = Number(cursor);
    if (Number.isFinite(cursorTime)) baseConditions.push(lt(expenses.spentAt, cursorTime));
  }

  const items = await db
    .select()
    .from(expenses)
    .where(and(...baseConditions))
    .orderBy(desc(expenses.spentAt), desc(expenses.id))
    .limit(PAGE_SIZE + 1)
    .all();

  const hasMore = items.length > PAGE_SIZE;
  const page = hasMore ? items.slice(0, PAGE_SIZE) : items;
  const nextCursor = hasMore ? String(page[page.length - 1]?.spentAt) : null;

  // Batch fetch shares for the page.
  const ids = page.map((e) => e.id);
  const shares = ids.length
    ? await db.select().from(expenseShares).where(inArray(expenseShares.expenseId, ids)).all()
    : [];

  const sharesByExpense = new Map<string, typeof shares>();
  for (const s of shares) {
    const arr = sharesByExpense.get(s.expenseId) ?? [];
    arr.push(s);
    sharesByExpense.set(s.expenseId, arr);
  }

  return jsonOk(c, {
    items: page.map((e) => ({
      id: e.id,
      ledgerId: e.ledgerId,
      paidBy: e.paidBy,
      amount: e.amount,
      currency: e.currency,
      amountInBook: e.amountInBook,
      rateUsed: e.rateUsed,
      rateSourceUsed: e.rateSourceUsed,
      rateDateUsed: e.rateDateUsed,
      category: e.category,
      note: e.note,
      spentAt: e.spentAt,
      splitMethod: e.splitMethod,
      shares: (sharesByExpense.get(e.id) ?? []).map((s) => ({
        memberId: s.memberId,
        shareAmount: s.shareAmount,
        shareWeight: s.shareWeight,
      })),
      createdBy: e.createdBy,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    })),
    nextCursor,
  });
});

expensesRoutes.post(
  '/:id/expenses',
  zValidator('json', CreateExpenseRequestSchema),
  async (c) => {
    const auth = c.get('auth')!;
    const ledgerId = c.req.param('id');
    const body = c.req.valid('json');
    const db = getDb(c);
    const now = Date.now();

    const ledger = await db.select().from(ledgers).where(eq(ledgers.id, ledgerId)).get();
    if (!ledger) throw notFound();

    // Verify all share members are active in the ledger.
    const memberRows = await db
      .select({ id: ledgerMembers.id })
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, ledgerId), isNull(ledgerMembers.removedAt)))
      .all();
    const validIds = new Set(memberRows.map((m) => m.id));
    if (!validIds.has(body.paidBy)) throw badRequest('paidBy is not a member');
    for (const s of body.shares) {
      if (!validIds.has(s.memberId)) throw badRequest('share member not found');
    }

    const fx = await resolveRate(db, {
      ledgerId,
      base: body.currency,
      quote: ledger.bookCurrency,
      date: todayUtc(),
      preferredSource: ledger.rateSource,
    });
    const amountInBookMinor = convertMinor(
      body.amount,
      body.currency,
      ledger.bookCurrency,
      fx.rate,
    );

    const sharesPayload = computeShares(body, amountInBookMinor);

    const expenseId = ulid();
    const row = {
      id: expenseId,
      ledgerId,
      paidBy: body.paidBy,
      amount: body.amount,
      currency: body.currency,
      amountInBook: amountInBookMinor,
      rateUsed: fx.rate,
      rateSourceUsed: fx.source,
      rateDateUsed: fx.rateDate,
      category: body.category ?? null,
      note: body.note ?? null,
      spentAt: body.spentAt ?? now,
      receiptUploadId: body.receiptUploadId ?? null,
      splitMethod: body.splitMethod,
      createdBy: auth.userId,
      createdAt: now,
      updatedAt: now,
    };
    const sharesRows = sharesPayload.map((s) => ({
      id: ulid(),
      expenseId,
      memberId: s.memberId,
      shareAmount: s.amount,
      shareWeight: s.weight,
    }));

    const result = await mutate(db, {
      ledgerId,
      actorUserId: auth.userId,
      actorChannel: auth.channel,
      entityType: 'expense',
      entityId: expenseId,
      action: 'create',
      before: null,
      after: { ...row, shares: sharesRows },
      build: () => [
        db.insert(expenses).values(row),
        db.insert(expenseShares).values(sharesRows),
        db
          .insert(currenciesInLedger)
          .values({ ledgerId, currency: body.currency, addedAt: now })
          .onConflictDoNothing(),
      ],
    });

    await notifyRoom(c.env.LEDGER_ROOM, ledgerId, {
      ledgerVersion: result.ledgerVersion,
      type: 'expense.created',
      data: { id: expenseId },
    });
    return jsonOk(c, { id: expenseId, ledgerVersion: result.ledgerVersion }, 201);
  },
);

expensesRoutes.patch(
  '/:id/expenses/:eid',
  zValidator('json', UpdateExpenseRequestSchema),
  async (c) => {
    const auth = c.get('auth')!;
    const ledgerId = c.req.param('id');
    const expenseId = c.req.param('eid');
    const patch = c.req.valid('json');
    const db = getDb(c);
    const now = Date.now();

    const before = await db.select().from(expenses).where(eq(expenses.id, expenseId)).get();
    if (!before || before.ledgerId !== ledgerId || before.deletedAt) throw notFound();

    const after = { ...before, ...patch, updatedAt: now };
    await mutate(db, {
      ledgerId,
      actorUserId: auth.userId,
      actorChannel: auth.channel,
      entityType: 'expense',
      entityId: expenseId,
      action: 'update',
      before,
      after,
      build: () => [
        db
          .update(expenses)
          .set({
            ...(patch.amount !== undefined && { amount: patch.amount }),
            ...(patch.currency !== undefined && { currency: patch.currency }),
            ...(patch.category !== undefined && { category: patch.category }),
            ...(patch.note !== undefined && { note: patch.note }),
            ...(patch.spentAt !== undefined && { spentAt: patch.spentAt }),
            updatedAt: now,
          })
          .where(eq(expenses.id, expenseId)),
      ],
    });
    return jsonOk(c, { ok: true });
  },
);

expensesRoutes.delete('/:id/expenses/:eid', async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const expenseId = c.req.param('eid');
  const db = getDb(c);
  const now = Date.now();

  const before = await db.select().from(expenses).where(eq(expenses.id, expenseId)).get();
  if (!before || before.ledgerId !== ledgerId || before.deletedAt) throw notFound();

  const result = await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'expense',
    entityId: expenseId,
    action: 'delete',
    before,
    after: null,
    build: () => [
      db.update(expenses).set({ deletedAt: now, updatedAt: now }).where(eq(expenses.id, expenseId)),
    ],
  });
  await notifyRoom(c.env.LEDGER_ROOM, ledgerId, {
    ledgerVersion: result.ledgerVersion,
    type: 'expense.deleted',
    data: { id: expenseId },
  });
  return jsonOk(c, { ok: true });
});

function computeShares(
  body: typeof CreateExpenseRequestSchema._type,
  amountInBookMinor: number,
): Array<{ memberId: string; amount: number; weight: number | null }> {
  switch (body.splitMethod) {
    case 'equal': {
      const memberIds = body.shares.map((s) => s.memberId);
      const split = splitEqually(amountInBookMinor, memberIds.length);
      return memberIds.map((id, i) => ({
        memberId: id,
        amount: split[i] ?? 0,
        weight: null,
      }));
    }
    case 'exact': {
      const total = body.shares.reduce((acc, s) => acc + (s.amount ?? 0), 0);
      if (total !== amountInBookMinor) {
        throw badRequest('exact split must sum to expense amount in book currency', {
          expected: amountInBookMinor,
          got: total,
        });
      }
      return body.shares.map((s) => ({
        memberId: s.memberId,
        amount: s.amount ?? 0,
        weight: null,
      }));
    }
    case 'percent':
    case 'shares': {
      const totalWeight = body.shares.reduce((acc, s) => acc + (s.weight ?? 0), 0);
      if (totalWeight <= 0) throw badRequest('weights must sum to > 0');
      // Distribute proportionally with last-share remainder absorbing rounding.
      const out: Array<{ memberId: string; amount: number; weight: number | null }> = [];
      let consumed = 0;
      body.shares.forEach((s, i) => {
        const isLast = i === body.shares.length - 1;
        const amount = isLast
          ? amountInBookMinor - consumed
          : Math.round(((s.weight ?? 0) / totalWeight) * amountInBookMinor);
        consumed += amount;
        out.push({ memberId: s.memberId, amount, weight: s.weight ?? null });
      });
      return out;
    }
  }
}
