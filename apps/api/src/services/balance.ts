import { and, eq, isNull, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { expenseShares, expenses, ledgerMembers, settlements } from '../db/schema.js';

/**
 * Compute net balance per member in book-currency minor units.
 *
 * balance(m) = Σ paid expenses (book) − Σ owed shares (book)
 *            + Σ received settlements (book) − Σ given settlements (book)
 *
 * Returns one entry per ACTIVE member (removed_at IS NULL); zero if no activity.
 */
export async function computeBalances(
  db: DB,
  ledgerId: string,
): Promise<Array<{ memberId: string; amountInBookMinor: number }>> {
  const members = await db
    .select({ id: ledgerMembers.id })
    .from(ledgerMembers)
    .where(and(eq(ledgerMembers.ledgerId, ledgerId), isNull(ledgerMembers.removedAt)))
    .all();

  const balances = new Map<string, number>();
  for (const m of members) balances.set(m.id, 0);

  // 1. Paid expenses (member is payer).
  const paid = await db
    .select({
      memberId: expenses.paidBy,
      total: sql<number>`COALESCE(SUM(${expenses.amountInBook}), 0)`,
    })
    .from(expenses)
    .where(and(eq(expenses.ledgerId, ledgerId), isNull(expenses.deletedAt)))
    .groupBy(expenses.paidBy)
    .all();
  for (const r of paid) balances.set(r.memberId, (balances.get(r.memberId) ?? 0) + r.total);

  // 2. Shares owed (member is owing party).
  const owed = await db
    .select({
      memberId: expenseShares.memberId,
      total: sql<number>`COALESCE(SUM(${expenseShares.shareAmount}), 0)`,
    })
    .from(expenseShares)
    .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
    .where(and(eq(expenses.ledgerId, ledgerId), isNull(expenses.deletedAt)))
    .groupBy(expenseShares.memberId)
    .all();
  for (const r of owed) balances.set(r.memberId, (balances.get(r.memberId) ?? 0) - r.total);

  // 3. Settlements: receiver gains, sender loses.
  const received = await db
    .select({
      memberId: settlements.toMember,
      total: sql<number>`COALESCE(SUM(${settlements.amountInBook}), 0)`,
    })
    .from(settlements)
    .where(and(eq(settlements.ledgerId, ledgerId), isNull(settlements.deletedAt)))
    .groupBy(settlements.toMember)
    .all();
  for (const r of received) balances.set(r.memberId, (balances.get(r.memberId) ?? 0) + r.total);

  const given = await db
    .select({
      memberId: settlements.fromMember,
      total: sql<number>`COALESCE(SUM(${settlements.amountInBook}), 0)`,
    })
    .from(settlements)
    .where(and(eq(settlements.ledgerId, ledgerId), isNull(settlements.deletedAt)))
    .groupBy(settlements.fromMember)
    .all();
  for (const r of given) balances.set(r.memberId, (balances.get(r.memberId) ?? 0) - r.total);

  return Array.from(balances, ([memberId, amountInBookMinor]) => ({
    memberId,
    amountInBookMinor,
  }));
}
