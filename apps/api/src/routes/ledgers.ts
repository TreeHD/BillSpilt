import { Hono } from 'hono';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { zValidator } from '@hono/zod-validator';
import {
  CreateLedgerRequestSchema,
  UpdateLedgerRequestSchema,
} from '@billspilt/shared';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { currenciesInLedger, ledgerMembers, ledgers } from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { computeBalances } from '../services/balance.js';
import { mutate } from '../services/audit.js';
import { jsonOk, notFound } from '../lib/http.js';

export const ledgersRoutes = new Hono<AppEnv>().use(requireAuth);

ledgersRoutes.get('/', async (c) => {
  const auth = c.get('auth')!;
  const db = getDb(c);
  const rows = await db
    .select({
      id: ledgers.id,
      name: ledgers.name,
      bookCurrency: ledgers.bookCurrency,
      rateSource: ledgers.rateSource,
      version: ledgers.version,
      updatedAt: ledgers.updatedAt,
    })
    .from(ledgers)
    .innerJoin(ledgerMembers, eq(ledgerMembers.ledgerId, ledgers.id))
    .where(
      and(
        eq(ledgerMembers.userId, auth.userId),
        isNull(ledgerMembers.removedAt),
        isNull(ledgers.deletedAt),
      ),
    )
    .orderBy(desc(ledgers.updatedAt))
    .all();
  return jsonOk(c, { items: rows });
});

ledgersRoutes.post('/', zValidator('json', CreateLedgerRequestSchema), async (c) => {
  const auth = c.get('auth')!;
  const body = c.req.valid('json');
  const db = getDb(c);
  const now = Date.now();
  const ledgerId = ulid();
  const ownerMemberId = ulid();

  const memberRows = [
    {
      id: ownerMemberId,
      ledgerId,
      userId: auth.userId,
      displayName: '我',
      role: 'owner' as const,
      joinedAt: now,
      removedAt: null,
    },
    ...(body.members ?? []).map((m) => ({
      id: ulid(),
      ledgerId,
      userId: null as string | null,
      displayName: m.displayName,
      role: 'member' as const,
      joinedAt: now,
      removedAt: null,
    })),
  ];

  // Create ledger first (so version starts at 0), then run audit.mutate to log + bump to 1.
  await db.insert(ledgers).values({
    id: ledgerId,
    name: body.name,
    bookCurrency: body.bookCurrency,
    rateSource: body.rateSource,
    createdBy: auth.userId,
    version: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  });

  await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'ledger',
    entityId: ledgerId,
    action: 'create',
    before: null,
    after: { id: ledgerId, name: body.name, bookCurrency: body.bookCurrency, rateSource: body.rateSource },
    build: () => [
      db.insert(ledgerMembers).values(memberRows),
      db
        .insert(currenciesInLedger)
        .values({ ledgerId, currency: body.bookCurrency, addedAt: now })
        .onConflictDoNothing(),
    ],
  });

  return jsonOk(c, { id: ledgerId }, 201);
});

ledgersRoutes.get('/:id', requireLedgerAccess, async (c) => {
  const ledgerId = c.req.param('id');
  const db = getDb(c);

  const ledger = await db.select().from(ledgers).where(eq(ledgers.id, ledgerId)).get();
  if (!ledger) throw notFound();

  const members = await db
    .select()
    .from(ledgerMembers)
    .where(and(eq(ledgerMembers.ledgerId, ledgerId), isNull(ledgerMembers.removedAt)))
    .all();

  const currencies = await db
    .select({ currency: currenciesInLedger.currency })
    .from(currenciesInLedger)
    .where(eq(currenciesInLedger.ledgerId, ledgerId))
    .all();

  const balances = await computeBalances(db, ledgerId);

  return jsonOk(c, {
    ledger: {
      id: ledger.id,
      name: ledger.name,
      bookCurrency: ledger.bookCurrency,
      rateSource: ledger.rateSource,
      version: ledger.version,
      createdBy: ledger.createdBy,
      createdAt: ledger.createdAt,
      updatedAt: ledger.updatedAt,
    },
    members: members.map((m) => ({
      id: m.id,
      ledgerId: m.ledgerId,
      userId: m.userId,
      displayName: m.displayName,
      role: m.role,
      joinedAt: m.joinedAt,
    })),
    currencies: currencies.map((c) => c.currency),
    balances,
  });
});

ledgersRoutes.patch('/:id', requireLedgerAccess, zValidator('json', UpdateLedgerRequestSchema), async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb(c);
  const now = Date.now();
  const before = await db.select().from(ledgers).where(eq(ledgers.id, ledgerId)).get();
  if (!before) throw notFound();

  const after = { ...before, ...body, updatedAt: now };

  await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'ledger',
    entityId: ledgerId,
    action: 'update',
    before,
    after,
    build: () => [db.update(ledgers).set({ ...body, updatedAt: now }).where(eq(ledgers.id, ledgerId))],
  });
  return jsonOk(c, { ok: true });
});

ledgersRoutes.delete('/:id', requireLedgerAccess, async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const db = getDb(c);
  const now = Date.now();

  await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'ledger',
    entityId: ledgerId,
    action: 'delete',
    before: { id: ledgerId },
    after: null,
    build: () => [
      db.update(ledgers).set({ deletedAt: now, updatedAt: now }).where(eq(ledgers.id, ledgerId)),
    ],
  });
  return jsonOk(c, { ok: true });
});
