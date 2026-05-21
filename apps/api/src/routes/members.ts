import { Hono } from 'hono';
import { and, eq, isNull } from 'drizzle-orm';
import { zValidator } from '@hono/zod-validator';
import { AddMemberRequestSchema } from '@billspilt/shared';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { ledgerMembers } from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { mutate } from '../services/audit.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { jsonOk, notFound } from '../lib/http.js';

export const membersRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

membersRoutes.post('/:id/members', zValidator('json', AddMemberRequestSchema), async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb(c);
  const now = Date.now();
  const memberId = ulid();

  const row = {
    id: memberId,
    ledgerId,
    userId: body.userId ?? null,
    displayName: body.displayName,
    role: 'member' as const,
    joinedAt: now,
    removedAt: null,
  };

  await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'member',
    entityId: memberId,
    action: 'create',
    before: null,
    after: row,
    build: () => [db.insert(ledgerMembers).values(row)],
  });
  return jsonOk(c, { id: memberId }, 201);
});

membersRoutes.delete('/:id/members/:mid', async (c) => {
  const auth = c.get('auth')!;
  const ledgerId = c.req.param('id');
  const memberId = c.req.param('mid');
  const db = getDb(c);
  const now = Date.now();

  const before = await db
    .select()
    .from(ledgerMembers)
    .where(
      and(
        eq(ledgerMembers.id, memberId),
        eq(ledgerMembers.ledgerId, ledgerId),
        isNull(ledgerMembers.removedAt),
      ),
    )
    .get();
  if (!before) throw notFound('member not found');

  await mutate(db, {
    ledgerId,
    actorUserId: auth.userId,
    actorChannel: auth.channel,
    entityType: 'member',
    entityId: memberId,
    action: 'delete',
    before,
    after: null,
    build: () => [
      db
        .update(ledgerMembers)
        .set({ removedAt: now })
        .where(eq(ledgerMembers.id, memberId)),
    ],
  });
  return jsonOk(c, { ok: true });
});
