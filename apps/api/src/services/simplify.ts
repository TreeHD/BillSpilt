/**
 * Greedy debt simplification.
 *
 * Given each member's net balance in book-currency minor units (positive =
 * creditor, negative = debtor), produce the minimum number of transfers needed
 * to zero everyone out. This is NP-hard in general; the greedy max-creditor /
 * max-debtor matching is the canonical heuristic and matches what Splitwise
 * ships. It's exact for typical real-world balances.
 *
 * Returns edges in book currency. Empty if everyone is already at zero (within
 * the rounding floor).
 */
export type Edge = { fromMember: string; toMember: string; amountInBookMinor: number };

export function simplifyDebts(
  balances: Array<{ memberId: string; amountInBookMinor: number }>,
  epsilon = 0,
): Edge[] {
  const debtors: Array<{ id: string; amount: number }> = [];
  const creditors: Array<{ id: string; amount: number }> = [];

  for (const b of balances) {
    if (b.amountInBookMinor < -epsilon) debtors.push({ id: b.memberId, amount: -b.amountInBookMinor });
    else if (b.amountInBookMinor > epsilon) creditors.push({ id: b.memberId, amount: b.amountInBookMinor });
  }

  // Sort descending — pop largest first.
  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const edges: Edge[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i]!;
    const c = creditors[j]!;
    const transfer = Math.min(d.amount, c.amount);
    edges.push({ fromMember: d.id, toMember: c.id, amountInBookMinor: transfer });
    d.amount -= transfer;
    c.amount -= transfer;
    if (d.amount <= epsilon) i++;
    if (c.amount <= epsilon) j++;
  }
  return edges;
}

/**
 * Build the "raw" debt graph — net pairwise flow between each ordered pair.
 * Used as the unsimplified view in the UI.
 */
export function rawDebtsFromExpenseShares(
  expenseShares: Array<{ payerId: string; memberId: string; amountInBookMinor: number }>,
  settlementFlows: Array<{ fromMember: string; toMember: string; amountInBookMinor: number }>,
): Edge[] {
  const flow = new Map<string, number>(); // key "from→to"

  for (const s of expenseShares) {
    if (s.payerId === s.memberId) continue;
    addFlow(flow, s.memberId, s.payerId, s.amountInBookMinor);
  }
  for (const s of settlementFlows) {
    addFlow(flow, s.fromMember, s.toMember, s.amountInBookMinor);
  }

  // Net opposing edges so we don't show A→B 100 + B→A 30, only A→B 70.
  const result: Edge[] = [];
  const seen = new Set<string>();
  for (const [key, amount] of flow) {
    if (seen.has(key)) continue;
    const [from, to] = key.split('→') as [string, string];
    const reverse = `${to}→${from}`;
    const reverseAmount = flow.get(reverse) ?? 0;
    seen.add(key);
    seen.add(reverse);
    const net = amount - reverseAmount;
    if (net > 0) result.push({ fromMember: from, toMember: to, amountInBookMinor: net });
    else if (net < 0) result.push({ fromMember: to, toMember: from, amountInBookMinor: -net });
  }
  return result;
}

function addFlow(map: Map<string, number>, from: string, to: string, amount: number) {
  const key = `${from}→${to}`;
  map.set(key, (map.get(key) ?? 0) + amount);
}
