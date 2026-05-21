import { eq } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { auditEvents, ledgers } from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import type { ActorChannel } from '@billspilt/shared';

export type MutationPlan<T = unknown> = {
  ledgerId: string;
  actorUserId: string | null;
  actorChannel: ActorChannel;
  entityType: 'expense' | 'settlement' | 'member' | 'ledger' | 'rate' | 'currency';
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'restore';
  before: T | null;
  after: T | null;
};

/**
 * Run a mutation atomically with audit logging.
 *
 * D1 doesn't expose long-lived transactions to Workers — `db.batch()` runs all
 * statements in a single SQL transaction on the storage backend. We construct
 * the version bump + audit insert as the final statements of the batch.
 */
export async function mutate(
  db: DB,
  plan: MutationPlan & {
    /**
     * Build the data-layer statements (the actual create/update/delete) given
     * the new ledger version that this mutation will produce. The function
     * returns prepared drizzle batch statements.
     */
    build: (newVersion: number) => unknown[];
  },
): Promise<{ ledgerVersion: number; auditEventId: string; now: number }> {
  const now = Date.now();
  const auditEventId = ulid(now);

  // Read current version. (D1 batch atomicity: read-then-batch is safe enough at single-writer per ledger.)
  const row = await db
    .select({ version: ledgers.version })
    .from(ledgers)
    .where(eq(ledgers.id, plan.ledgerId))
    .get();
  const newVersion = (row?.version ?? 0) + 1;

  const dataStmts = plan.build(newVersion);
  const auditStmt = db.insert(auditEvents).values({
    id: auditEventId,
    ledgerId: plan.ledgerId,
    actorUserId: plan.actorUserId,
    actorChannel: plan.actorChannel,
    entityType: plan.entityType,
    entityId: plan.entityId,
    action: plan.action,
    beforeJson: plan.before == null ? null : JSON.stringify(plan.before),
    afterJson: plan.after == null ? null : JSON.stringify(plan.after),
    ledgerVersion: newVersion,
    createdAt: now,
  });
  const versionStmt = db
    .update(ledgers)
    .set({ version: newVersion, updatedAt: now })
    .where(eq(ledgers.id, plan.ledgerId));

  const all = [...dataStmts, versionStmt, auditStmt] as unknown as Parameters<DB['batch']>[0];
  await db.batch(all);

  return { ledgerVersion: newVersion, auditEventId, now };
}

/** Notify the per-ledger DO room. Best-effort, non-blocking. */
export async function notifyRoom(
  ns: DurableObjectNamespace,
  ledgerId: string,
  payload: { ledgerVersion: number; type: string; data: unknown },
): Promise<void> {
  try {
    const stub = ns.get(ns.idFromName(ledgerId));
    await stub.fetch('https://ledger/notify', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: { 'content-type': 'application/json' },
    });
  } catch (err) {
    console.warn('notifyRoom failed', err);
  }
}
