import { Hono } from 'hono';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { zValidator } from '@hono/zod-validator';
import { CreateSettlementRequestSchema, convertMinor } from '@billspilt/shared';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { ledgerMembers, ledgers, settlements } from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { mutate, notifyRoom } from '../services/audit.js';
import { resolveRate, todayUtc } from '../services/fx.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { badRequest, jsonOk, notFound } from '../lib/http.js';

export const settlementsRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

settlementsRoutes.get('/:id/settlements', async (c) => {
  const ledgerId = c.req.param('id');
  const db = getDb(c);
  const items = await db
    .select()
    .from(settlements)
    .where(and(eq(settlements.ledgerId, ledgerId), isNull(settlements.deletedAt)))
    .orderBy(desc(settlements.settledAt))
    .all();
  return jsonOk(c, { items });
});

settlementsRoutes.post(
  '/:id/settlements',
  zValidator('json', CreateSettlementRequestSchema),
  async (c) => {
    const auth = c.get('auth')!;
    const ledgerId = c.req.param('id');
    const body = c.req.valid('json');
    const db = getDb(c);
    const now = Date.now();

    if (body.fromMember === body.toMember) throw badRequest('from and to must differ');

    const ledger = await db.select().from(ledgers).where(eq(ledgers.id, ledgerId)).get();
    if (!ledger) throw notFound();

    const memberRows = await db
      .select({ id: ledgerMembers.id })
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, ledgerId), isNull(ledgerMembers.removedAt)))
      .all();
    const valid = new Set(memberRows.map((m) => m.id));
    if (!valid.has(body.fromMember) || !valid.has(body.toMember)) {
      throw badRequest('member not found in ledger');
    }

    const fx = await resolveRate(db, {
      ledgerId,
      base: body.currency,
      quote: ledger.bookCurrency,
      date: todayUtc(),
      preferredSource: ledger.rateSource,
    });
    const amountInBookMinor = convertMinor(body.amount, body.currency, ledger.bookCurrency, fx.rate);

    const id = ulid();
    const row = {
      id,
      ledgerId,
      fromMember: body.fromMember,
      toMember: body.toMember,
      amount: body.amount,
      currency: body.currency,
      amountInBook: amountInBookMinor,
      rateUsed: fx.rate,
      note: body.note ?? null,
      settledAt: body.settledAt ?? now,
      createdBy: auth.userId,
      createdAt: now,
      deletedAt: null as number | null,
    };

    const result = await mutate(db, {
      ledgerId,
      actorUserId: auth.userId,
      actorChannel: auth.channel,
      entityType: 'settlement',
      entityId: id,
      action: 'create',
      before: null,
      after: row,
      build: () => [db.insert(settlements).values(row)],
    });
    await notifyRoom(c.env.LEDGER_ROOM, ledgerId, {
      ledgerVersion: result.ledgerVersion,
      type: 'settlement.created',
      data: { id },
    });
    return jsonOk(c, { id, ledgerVersion: result.ledgerVersion }, 201);
  },
);

settlementsRoutes.delete('/:id/settlements/:sid', async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const sid = c.req.param('sid');
  const db = getDb(c);
  const now = Date.now();

  const before = await db.select().from(settlements).where(eq(settlements.id, sid)).get();
  if (!before || before.ledgerId !== ledgerId || before.deletedAt) throw notFound();

  const result = await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'settlement',
    entityId: sid,
    action: 'delete',
    before,
    after: null,
    build: () => [
      db.update(settlements).set({ deletedAt: now }).where(eq(settlements.id, sid)),
    ],
  });
  await notifyRoom(c.env.LEDGER_ROOM, ledgerId, {
    ledgerVersion: result.ledgerVersion,
    type: 'settlement.deleted',
    data: { id: sid },
  });
  return jsonOk(c, { ok: true });
});
