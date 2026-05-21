import type { MiddlewareHandler } from 'hono';
import { and, eq, isNull } from 'drizzle-orm';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { ledgerMembers, ledgers } from '../db/schema.js';
import { forbidden, notFound } from '../lib/http.js';

/**
 * Requires the request to be authenticated AND the user to be an active member
 * of the ledger identified by `:id` in the path. Sets `ledgerMemberId` and
 * `ledgerVersion` for downstream handlers.
 */
export const requireLedgerAccess: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = c.get('auth');
  if (!auth) throw forbidden();
  const ledgerId = c.req.param('id');
  if (!ledgerId) throw notFound();
  const db = getDb(c);

  const ledger = await db
    .select({ id: ledgers.id, version: ledgers.version, deletedAt: ledgers.deletedAt })
    .from(ledgers)
    .where(eq(ledgers.id, ledgerId))
    .get();
  if (!ledger || ledger.deletedAt) throw notFound('ledger not found');

  const member = await db
    .select({ id: ledgerMembers.id })
    .from(ledgerMembers)
    .where(
      and(
        eq(ledgerMembers.ledgerId, ledgerId),
        eq(ledgerMembers.userId, auth.userId),
        isNull(ledgerMembers.removedAt),
      ),
    )
    .get();
  if (!member) throw forbidden('not a member of this ledger');

  c.set('ledgerMemberId', member.id);
  c.set('ledgerVersion', ledger.version);
  await next();
};
