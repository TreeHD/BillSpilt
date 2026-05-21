import { Hono } from 'hono';
import { desc, eq, lt, and } from 'drizzle-orm';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { auditEvents } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';
import { jsonOk } from '../lib/http.js';

export const historyRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

const PAGE_SIZE = 50;

historyRoutes.get('/:id/history', async (c) => {
  const ledgerId = c.req.param('id');
  const cursor = c.req.query('cursor');
  const entityType = c.req.query('entityType');
  const entityId = c.req.query('entityId');
  const db = getDb(c);

  const conditions = [eq(auditEvents.ledgerId, ledgerId)];
  if (cursor) {
    const t = Number(cursor);
    if (Number.isFinite(t)) conditions.push(lt(auditEvents.createdAt, t));
  }
  if (entityType) conditions.push(eq(auditEvents.entityType, entityType));
  if (entityId) conditions.push(eq(auditEvents.entityId, entityId));

  const rows = await db
    .select()
    .from(auditEvents)
    .where(and(...conditions))
    .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
    .limit(PAGE_SIZE + 1)
    .all();

  const hasMore = rows.length > PAGE_SIZE;
  const page = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
  const nextCursor = hasMore ? String(page[page.length - 1]?.createdAt) : null;

  return jsonOk(c, {
    items: page.map((e) => ({
      id: e.id,
      ledgerId: e.ledgerId,
      actorUserId: e.actorUserId,
      actorChannel: e.actorChannel,
      entityType: e.entityType,
      entityId: e.entityId,
      action: e.action,
      before: e.beforeJson ? JSON.parse(e.beforeJson) : null,
      after: e.afterJson ? JSON.parse(e.afterJson) : null,
      ledgerVersion: e.ledgerVersion,
      createdAt: e.createdAt,
    })),
    nextCursor,
  });
});
