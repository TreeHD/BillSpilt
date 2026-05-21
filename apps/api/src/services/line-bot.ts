import { and, desc, eq, isNull } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import {
  botUserState,
  expenseShares,
  expenses,
  ledgerMembers,
  ledgers,
  lineIdentities,
  receiptUploads,
  users,
} from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { computeBalances } from './balance.js';
import { simplifyDebts } from './simplify.js';
import { resolveRate, todayUtc } from './fx.js';
import { mutate, notifyRoom } from './audit.js';
import { parseReceipt } from './gemini.js';
import {
  balanceCarousel,
  expenseAddedBubble,
  helpBubble,
} from './line-flex.js';
import {
  type LineMessage,
  getLineProfile,
  replyMessage,
} from './line-client.js';
import { convertMinor, formatMoney, splitEqually, toMinor } from '@billspilt/shared';
import type { Bindings } from '../env.js';

/**
 * Bot command surface (V1):
 *   加 [金額] [幣別?] [備註]   add expense, equal split
 *   快加 [金額] [備註]          add expense in book currency
 *   餘額                        list per-member balance
 *   結算                        list simplified debt edges
 *   清單 [N]                    list last N expenses
 *   上一筆                      show the most recent expense
 *   撤銷                        soft-delete the user's last action in this ledger
 *   切換 [帳本]                 switch current ledger
 *   收據 (with image)           upload to R2 + Gemini parse, push confirm card
 *   說明                        show command list
 */
export async function handleBotEvent(
  db: DB,
  env: Bindings,
  event: BotEvent,
): Promise<void> {
  const lineUserId = event.source?.userId;
  if (!lineUserId || !event.replyToken) return;

  await ensureBotIdentity(db, env, lineUserId);
  const identity = await db
    .select({ userId: lineIdentities.userId })
    .from(lineIdentities)
    .where(and(eq(lineIdentities.lineUserId, lineUserId), eq(lineIdentities.channel, 'bot')))
    .get();
  const userId = identity?.userId;
  if (!userId) return;

  const liffUrl = `https://liff.line.me/${env.LIFF_ID}`;

  // Image events → receipt parsing pipeline.
  if (event.type === 'message' && event.message?.type === 'image' && event.message.id) {
    await handleReceiptImage(db, env, event.replyToken, lineUserId, userId, event.message.id);
    return;
  }

  if (event.type !== 'message' || event.message?.type !== 'text') return;
  const text = (event.message.text ?? '').trim();
  const cmd = parseCommand(text);

  if (!cmd || cmd.kind === 'help') {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, event.replyToken, [
      { type: 'flex', altText: 'BillSpilt 指令說明', contents: helpBubble(liffUrl) },
    ]);
    return;
  }

  switch (cmd.kind) {
    case 'switch':
      await handleSwitch(db, env, event.replyToken, lineUserId, userId, cmd.name);
      return;
    case 'balance':
      await handleBalance(db, env, event.replyToken, lineUserId, userId);
      return;
    case 'add':
      await handleAdd(db, env, event.replyToken, lineUserId, userId, cmd, liffUrl);
      return;
    case 'settle':
      await handleSettle(db, env, event.replyToken, lineUserId, userId);
      return;
    case 'list':
      await handleList(db, env, event.replyToken, lineUserId, userId, cmd.limit);
      return;
    case 'last':
      await handleLast(db, env, event.replyToken, lineUserId, userId);
      return;
    case 'undo':
      await handleUndo(db, env, event.replyToken, lineUserId, userId);
      return;
  }
}

type ParsedCommand =
  | { kind: 'help' }
  | { kind: 'balance' }
  | { kind: 'switch'; name?: string }
  | { kind: 'add'; amount: number; currency?: string; note: string | null }
  | { kind: 'settle' }
  | { kind: 'list'; limit: number }
  | { kind: 'last' }
  | { kind: 'undo' };

function parseCommand(input: string): ParsedCommand | null {
  if (!input) return null;
  if (/^(說明|help|\?|？)$/i.test(input)) return { kind: 'help' };
  if (/^(餘額|balance|bal)$/i.test(input)) return { kind: 'balance' };
  if (/^(結算|settle)$/i.test(input)) return { kind: 'settle' };
  if (/^(上一筆|last)$/i.test(input)) return { kind: 'last' };
  if (/^(撤銷|undo)$/i.test(input)) return { kind: 'undo' };

  const listMatch = input.match(/^(清單|list)(?:\s+(\d+))?$/i);
  if (listMatch) {
    const n = listMatch[2] ? Number(listMatch[2]) : 10;
    return { kind: 'list', limit: Math.min(Math.max(1, n), 30) };
  }

  const switchMatch = input.match(/^(切換|switch)\s*(.*)$/i);
  if (switchMatch) {
    const name = (switchMatch[2] ?? '').trim();
    return { kind: 'switch', name: name || undefined };
  }

  const addMatch = input.match(/^(加|快加|add)\s+(.+)$/i);
  if (addMatch) {
    const tokens = (addMatch[2] ?? '').trim().split(/\s+/);
    const amountStr = tokens[0];
    if (!amountStr) return null;
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount <= 0) return null;

    let currency: string | undefined;
    let noteStart = 1;
    const second = tokens[1];
    if (second && /^[A-Z]{3}$/i.test(second)) {
      currency = second.toUpperCase();
      noteStart = 2;
    }
    const note = tokens.slice(noteStart).join(' ').trim() || null;
    return { kind: 'add', amount, currency, note };
  }
  return null;
}

async function getCurrentLedger(
  db: DB,
  lineUserId: string,
  userId: string,
): Promise<{ id: string; name: string; bookCurrency: string } | null> {
  const state = await db
    .select({ ledgerId: botUserState.currentLedgerId })
    .from(botUserState)
    .where(eq(botUserState.lineUserId, lineUserId))
    .get();

  if (state?.ledgerId) {
    const lg = await db
      .select({ id: ledgers.id, name: ledgers.name, bookCurrency: ledgers.bookCurrency })
      .from(ledgers)
      .where(and(eq(ledgers.id, state.ledgerId), isNull(ledgers.deletedAt)))
      .get();
    if (lg) return lg;
  }

  const recent = await db
    .select({ id: ledgers.id, name: ledgers.name, bookCurrency: ledgers.bookCurrency })
    .from(ledgers)
    .innerJoin(ledgerMembers, eq(ledgerMembers.ledgerId, ledgers.id))
    .where(
      and(
        eq(ledgerMembers.userId, userId),
        isNull(ledgerMembers.removedAt),
        isNull(ledgers.deletedAt),
      ),
    )
    .orderBy(desc(ledgers.updatedAt))
    .limit(1)
    .get();
  return recent ?? null;
}

async function setCurrentLedger(db: DB, lineUserId: string, ledgerId: string | null) {
  const now = Date.now();
  await db
    .insert(botUserState)
    .values({ lineUserId, currentLedgerId: ledgerId, updatedAt: now })
    .onConflictDoUpdate({
      target: botUserState.lineUserId,
      set: { currentLedgerId: ledgerId, updatedAt: now },
    });
}

async function handleSwitch(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
  name: string | undefined,
) {
  const all = await db
    .select({ id: ledgers.id, name: ledgers.name })
    .from(ledgers)
    .innerJoin(ledgerMembers, eq(ledgerMembers.ledgerId, ledgers.id))
    .where(
      and(
        eq(ledgerMembers.userId, userId),
        isNull(ledgerMembers.removedAt),
        isNull(ledgers.deletedAt),
      ),
    )
    .all();

  if (!name) {
    const lines = all.map((l) => `• ${l.name}`).join('\n') || '（尚無帳本）';
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: `你的帳本：\n${lines}\n\n回覆「切換 帳本名」即可切換。` },
    ]);
    return;
  }

  const match = all.find((l) => l.name === name) ?? all.find((l) => l.name.includes(name));
  if (!match) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: `找不到帳本「${name}」。` },
    ]);
    return;
  }
  await setCurrentLedger(db, lineUserId, match.id);
  await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
    { type: 'text', text: `已切換到「${match.name}」。` },
  ]);
}

async function handleBalance(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
) {
  const ledger = await getCurrentLedger(db, lineUserId, userId);
  if (!ledger) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: '請先在網頁建立帳本。' },
    ]);
    return;
  }
  const members = await db
    .select({ id: ledgerMembers.id, name: ledgerMembers.displayName })
    .from(ledgerMembers)
    .where(and(eq(ledgerMembers.ledgerId, ledger.id), isNull(ledgerMembers.removedAt)))
    .all();
  const balances = await computeBalances(db, ledger.id);
  const byMember = new Map(members.map((m) => [m.id, m.name]));

  await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
    {
      type: 'flex',
      altText: `${ledger.name} 餘額`,
      contents: balanceCarousel(
        balances.map((b) => ({
          name: byMember.get(b.memberId) ?? '?',
          amountMinor: b.amountInBookMinor,
          currency: ledger.bookCurrency,
        })),
        ledger.name,
      ),
    },
  ]);
}

async function handleSettle(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
) {
  const ledger = await getCurrentLedger(db, lineUserId, userId);
  if (!ledger) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: '請先在網頁建立帳本。' },
    ]);
    return;
  }
  const members = await db
    .select({ id: ledgerMembers.id, name: ledgerMembers.displayName })
    .from(ledgerMembers)
    .where(and(eq(ledgerMembers.ledgerId, ledger.id), isNull(ledgerMembers.removedAt)))
    .all();
  const byMember = new Map(members.map((m) => [m.id, m.name]));
  const balances = await computeBalances(db, ledger.id);
  const edges = simplifyDebts(balances);

  if (edges.length === 0) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: `「${ledger.name}」目前已平衡，沒有需要結算的轉帳。` },
    ]);
    return;
  }

  const lines = edges
    .map(
      (e) =>
        `${byMember.get(e.fromMember) ?? '?'} → ${byMember.get(e.toMember) ?? '?'}：${formatMoney(
          e.amountInBookMinor,
          ledger.bookCurrency,
        )}`,
    )
    .join('\n');
  await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
    { type: 'text', text: `${ledger.name} 結算建議：\n${lines}` },
  ]);
}

async function handleList(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
  limit: number,
) {
  const ledger = await getCurrentLedger(db, lineUserId, userId);
  if (!ledger) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: '請先在網頁建立帳本。' },
    ]);
    return;
  }
  const rows = await db
    .select({
      id: expenses.id,
      amount: expenses.amount,
      currency: expenses.currency,
      note: expenses.note,
      spentAt: expenses.spentAt,
      payerName: ledgerMembers.displayName,
    })
    .from(expenses)
    .innerJoin(ledgerMembers, eq(ledgerMembers.id, expenses.paidBy))
    .where(and(eq(expenses.ledgerId, ledger.id), isNull(expenses.deletedAt)))
    .orderBy(desc(expenses.spentAt))
    .limit(limit)
    .all();

  if (rows.length === 0) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: `「${ledger.name}」尚無花費。` },
    ]);
    return;
  }
  const lines = rows
    .map(
      (r) =>
        `${new Date(r.spentAt).toISOString().slice(0, 10)} ${r.payerName} ${formatMoney(
          r.amount,
          r.currency,
        )}${r.note ? `（${r.note}）` : ''}`,
    )
    .join('\n');
  await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
    { type: 'text', text: `${ledger.name} 最近 ${rows.length} 筆：\n${lines}` },
  ]);
}

async function handleLast(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
) {
  const ledger = await getCurrentLedger(db, lineUserId, userId);
  if (!ledger) return;
  const row = await db
    .select({
      id: expenses.id,
      amount: expenses.amount,
      currency: expenses.currency,
      note: expenses.note,
      spentAt: expenses.spentAt,
      payerName: ledgerMembers.displayName,
    })
    .from(expenses)
    .innerJoin(ledgerMembers, eq(ledgerMembers.id, expenses.paidBy))
    .where(and(eq(expenses.ledgerId, ledger.id), isNull(expenses.deletedAt)))
    .orderBy(desc(expenses.spentAt))
    .limit(1)
    .get();
  if (!row) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: `「${ledger.name}」尚無花費。` },
    ]);
    return;
  }
  await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
    {
      type: 'text',
      text: `最後一筆：${row.payerName} ${formatMoney(row.amount, row.currency)}${
        row.note ? `（${row.note}）` : ''
      }`,
    },
  ]);
}

async function handleUndo(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
) {
  const ledger = await getCurrentLedger(db, lineUserId, userId);
  if (!ledger) return;
  const row = await db
    .select()
    .from(expenses)
    .where(
      and(
        eq(expenses.ledgerId, ledger.id),
        eq(expenses.createdBy, userId),
        isNull(expenses.deletedAt),
      ),
    )
    .orderBy(desc(expenses.createdAt))
    .limit(1)
    .get();
  if (!row) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: '沒有可撤銷的花費（只能撤銷你自己最後建立的一筆）。' },
    ]);
    return;
  }
  const now = Date.now();
  const result = await mutate(db, {
    ledgerId: ledger.id,
    actorUserId: userId,
    actorChannel: 'bot',
    entityType: 'expense',
    entityId: row.id,
    action: 'delete',
    before: row,
    after: null,
    build: () => [
      db.update(expenses).set({ deletedAt: now, updatedAt: now }).where(eq(expenses.id, row.id)),
    ],
  });
  await Promise.all([
    replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      {
        type: 'text',
        text: `已撤銷：${formatMoney(row.amount, row.currency)}${
          row.note ? `（${row.note}）` : ''
        }`,
      },
    ]),
    notifyRoom(env.LEDGER_ROOM, ledger.id, {
      ledgerVersion: result.ledgerVersion,
      type: 'expense.deleted',
      data: { id: row.id },
    }),
  ]);
}

async function handleAdd(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
  cmd: Extract<ParsedCommand, { kind: 'add' }>,
  liffUrl: string,
) {
  const ledger = await getCurrentLedger(db, lineUserId, userId);
  if (!ledger) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: '請先在網頁建立帳本，再回到聊天室記帳。' },
    ]);
    return;
  }
  await setCurrentLedger(db, lineUserId, ledger.id);

  const members = await db
    .select({
      id: ledgerMembers.id,
      userId: ledgerMembers.userId,
      displayName: ledgerMembers.displayName,
    })
    .from(ledgerMembers)
    .where(and(eq(ledgerMembers.ledgerId, ledger.id), isNull(ledgerMembers.removedAt)))
    .all();
  if (members.length === 0) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: '帳本還沒有成員，請到網頁加入成員後再記帳。' },
    ]);
    return;
  }
  const payer = members.find((m) => m.userId === userId) ?? members[0];
  if (!payer) return;

  const currency = (cmd.currency ?? ledger.bookCurrency).toUpperCase();
  const amountMinor = toMinor(cmd.amount, currency);
  const date = todayUtc();
  const fx = await resolveRate(db, {
    ledgerId: ledger.id,
    base: currency,
    quote: ledger.bookCurrency,
    date,
    preferredSource: 'ecb',
  });
  const amountInBookMinor = convertMinor(amountMinor, currency, ledger.bookCurrency, fx.rate);
  const shareValues = splitEqually(amountInBookMinor, members.length);

  const now = Date.now();
  const expenseId = ulid();
  const sharesPayload = members.map((m, i) => ({
    id: ulid(),
    expenseId,
    memberId: m.id,
    shareAmount: shareValues[i] ?? 0,
    shareWeight: null as number | null,
  }));
  const expenseRow = {
    id: expenseId,
    ledgerId: ledger.id,
    paidBy: payer.id,
    amount: amountMinor,
    currency,
    amountInBook: amountInBookMinor,
    rateUsed: fx.rate,
    rateSourceUsed: fx.source,
    rateDateUsed: fx.rateDate,
    category: null,
    note: cmd.note,
    spentAt: now,
    receiptUploadId: null,
    splitMethod: 'equal' as const,
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
  };

  const result = await mutate(db, {
    ledgerId: ledger.id,
    actorUserId: userId,
    actorChannel: 'bot',
    entityType: 'expense',
    entityId: expenseId,
    action: 'create',
    before: null,
    after: { ...expenseRow, shares: sharesPayload },
    build: () => [
      db.insert(expenses).values(expenseRow),
      db.insert(expenseShares).values(sharesPayload),
    ],
  });

  await Promise.all([
    replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      {
        type: 'flex',
        altText: `已記帳 ${formatMoney(amountMinor, currency)}`,
        contents: expenseAddedBubble({
          ledgerName: ledger.name,
          amountMinor,
          currency,
          payerName: payer.displayName,
          note: cmd.note,
          liffUrl,
        }),
      },
    ]),
    notifyRoom(env.LEDGER_ROOM, ledger.id, {
      ledgerVersion: result.ledgerVersion,
      type: 'expense.created',
      data: { id: expenseId },
    }),
  ]);
}

async function handleReceiptImage(
  db: DB,
  env: Bindings,
  replyToken: string,
  lineUserId: string,
  userId: string,
  messageId: string,
) {
  const ledger = await getCurrentLedger(db, lineUserId, userId);
  if (!ledger) {
    await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
      { type: 'text', text: '請先建立帳本，再傳收據過來。' },
    ]);
    return;
  }

  // Reply immediately so the user knows we're working — Gemini call happens after.
  await replyMessage(env.LINE_BOT_ACCESS_TOKEN, replyToken, [
    { type: 'text', text: '收到收據，解析中…' },
  ]);

  try {
    const contentRes = await fetch(`https://api-data.line.me/v2/bot/message/${messageId}/content`, {
      headers: { authorization: `Bearer ${env.LINE_BOT_ACCESS_TOKEN}` },
    });
    if (!contentRes.ok) throw new Error(`fetch image failed: ${contentRes.status}`);
    const buf = new Uint8Array(await contentRes.arrayBuffer());
    const contentType = contentRes.headers.get('content-type') ?? 'image/jpeg';

    const id = ulid();
    const r2Key = `receipts/${userId}/${id}`;
    const now = Date.now();
    await env.RECEIPTS.put(r2Key, buf, { httpMetadata: { contentType } });
    await db.insert(receiptUploads).values({
      id,
      ledgerId: ledger.id,
      uploadedBy: userId,
      r2Key,
      contentType,
      byteSize: buf.byteLength,
      status: 'parsing',
      parsedJson: null,
      parseError: null,
      expiresAt: now + 30 * 24 * 60 * 60 * 1000,
      createdAt: now,
      updatedAt: now,
    });

    const proposal = await parseReceipt({
      apiKey: env.GEMINI_API_KEY,
      imageBytes: buf,
      contentType,
    });
    await db
      .update(receiptUploads)
      .set({
        status: 'parsed',
        parsedJson: JSON.stringify(proposal),
        updatedAt: Date.now(),
      })
      .where(eq(receiptUploads.id, id));

    // Push (not reply — reply token is consumed) the proposal summary back.
    const liffUrl = `https://liff.line.me/${env.LIFF_ID}?path=/ledgers/${ledger.id}/expenses/from-receipt/${id}`;
    const { pushMessage } = await import('./line-client.js');
    await pushMessage(env.LINE_BOT_ACCESS_TOKEN, lineUserId, [
      {
        type: 'text',
        text: `解析完成：${proposal.merchant ?? '不明商家'} ${proposal.total} ${
          proposal.currency
        }（信心 ${(proposal.confidence * 100).toFixed(0)}%）\n至 LIFF 確認後送出：\n${liffUrl}`,
      },
    ]);
  } catch (err) {
    const { pushMessage } = await import('./line-client.js');
    await pushMessage(env.LINE_BOT_ACCESS_TOKEN, lineUserId, [
      { type: 'text', text: `收據解析失敗：${(err as Error).message}` },
    ]);
  }
}

/** Create users + line_identity rows for a brand-new bot interaction. */
export async function ensureBotIdentity(
  db: DB,
  env: Bindings,
  lineUserId: string,
): Promise<void> {
  const existing = await db
    .select({ id: lineIdentities.id })
    .from(lineIdentities)
    .where(and(eq(lineIdentities.lineUserId, lineUserId), eq(lineIdentities.channel, 'bot')))
    .get();
  if (existing) return;

  const now = Date.now();
  const linked = await db
    .select({ userId: lineIdentities.userId })
    .from(lineIdentities)
    .where(eq(lineIdentities.lineUserId, lineUserId))
    .get();

  let userId = linked?.userId;
  if (!userId) {
    userId = ulid();
    const profile = await getLineProfile(env.LINE_BOT_ACCESS_TOKEN, lineUserId);
    await db.insert(users).values({
      id: userId,
      displayName: profile?.displayName ?? 'LINE 朋友',
      avatarUrl: profile?.pictureUrl ?? null,
      defaultLocale: 'zh-TW',
      createdAt: now,
      updatedAt: now,
    });
  }

  await db.insert(lineIdentities).values({
    id: ulid(),
    userId,
    lineUserId,
    channel: 'bot',
    rawProfileJson: null,
    linkedAt: now,
  });
}

export type BotEvent = {
  type?: string;
  replyToken?: string;
  source?: { userId?: string; type?: string };
  message?: { type?: string; text?: string; id?: string };
};

export type { LineMessage };
