/**
 * Flex Message builders. Bubbles aim to render well on both small mobile bubbles
 * and desktop LINE; keep horizontal density low.
 */

import { formatMoney, type SupportedCurrency } from '@billspilt/shared';

type FlexAction = { type: 'message'; label: string; text: string } | {
  type: 'uri';
  label: string;
  uri: string;
};

export function expenseAddedBubble(args: {
  ledgerName: string;
  amountMinor: number;
  currency: string;
  payerName: string;
  note: string | null;
  liffUrl: string;
}) {
  return {
    type: 'bubble',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        { type: 'text', text: '已記帳', weight: 'bold', color: '#06C755', size: 'sm' },
        {
          type: 'text',
          text: formatMoney(args.amountMinor, args.currency),
          weight: 'bold',
          size: 'xxl',
          margin: 'md',
        },
        { type: 'text', text: args.note ?? '（無備註）', size: 'sm', color: '#888888' },
        {
          type: 'separator',
          margin: 'md',
        },
        {
          type: 'box',
          layout: 'baseline',
          margin: 'md',
          contents: [
            { type: 'text', text: '帳本', size: 'sm', color: '#888888', flex: 2 },
            { type: 'text', text: args.ledgerName, size: 'sm', flex: 5, wrap: true },
          ],
        },
        {
          type: 'box',
          layout: 'baseline',
          contents: [
            { type: 'text', text: '付款', size: 'sm', color: '#888888', flex: 2 },
            { type: 'text', text: args.payerName, size: 'sm', flex: 5, wrap: true },
          ],
        },
      ],
    },
    footer: {
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      contents: [
        flexButton({ type: 'message', label: '撤銷', text: '撤銷' }, 'secondary'),
        flexButton({ type: 'uri', label: '在 App 開啟', uri: args.liffUrl }, 'primary'),
      ],
    },
  };
}

export function balanceCarousel(
  rows: Array<{ name: string; amountMinor: number; currency: string }>,
  ledgerName: string,
) {
  if (rows.length === 0) {
    return {
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        contents: [
          { type: 'text', text: ledgerName, weight: 'bold' },
          { type: 'text', text: '目前還沒有任何花費。', margin: 'md', wrap: true },
        ],
      },
    };
  }
  const sorted = [...rows].sort((a, b) => b.amountMinor - a.amountMinor);
  return {
    type: 'bubble',
    body: {
      type: 'box',
      layout: 'vertical',
      contents: [
        { type: 'text', text: `${ledgerName} 餘額`, weight: 'bold', size: 'md' },
        { type: 'separator', margin: 'md' },
        ...sorted.map((r) => ({
          type: 'box',
          layout: 'baseline',
          margin: 'md',
          contents: [
            { type: 'text', text: r.name, size: 'sm', flex: 4, wrap: true },
            {
              type: 'text',
              text: formatMoney(r.amountMinor, r.currency),
              size: 'sm',
              flex: 5,
              align: 'end',
              color: r.amountMinor >= 0 ? '#06C755' : '#E03131',
            },
          ],
        })),
      ],
    },
  };
}

export function helpBubble(liffUrl: string) {
  return {
    type: 'bubble',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        { type: 'text', text: 'BillSpilt 指令', weight: 'bold' },
        commandRow('加 [金額] [幣別?] [描述]', '記一筆，平均分攤'),
        commandRow('快加 [金額] [描述]', '幣別預設帳本主幣'),
        commandRow('餘額', '看誰多誰少'),
        commandRow('結算', '建議轉帳路徑（化簡後）'),
        commandRow('清單 [N]', '最近 N 筆花費'),
        commandRow('上一筆', '查看最後一筆'),
        commandRow('撤銷', '撤銷你最後建立的一筆'),
        commandRow('切換 [帳本]', '切換目前帳本'),
        commandRow('（傳收據圖）', '自動 AI 解析'),
        commandRow('說明', '顯示這份說明'),
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      contents: [flexButton({ type: 'uri', label: '開啟 BillSpilt', uri: liffUrl }, 'primary')],
    },
  };
}

function commandRow(cmd: string, desc: string) {
  return {
    type: 'box',
    layout: 'vertical',
    margin: 'md',
    contents: [
      { type: 'text', text: cmd, size: 'sm', weight: 'bold' },
      { type: 'text', text: desc, size: 'xs', color: '#888888', wrap: true },
    ],
  };
}

function flexButton(action: FlexAction, style: 'primary' | 'secondary') {
  return { type: 'button', style, height: 'sm', action };
}

/** Coerce a currency to the supported list, fallback to ledger book currency. */
export function safeCurrency(c: string, fallback: SupportedCurrency): SupportedCurrency {
  return (c.toUpperCase() as SupportedCurrency) || fallback;
}
