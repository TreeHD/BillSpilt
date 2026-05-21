import { z } from 'zod';

/**
 * Gemini multimodal receipt parsing.
 *
 * Uses gemini-3.1-flash-lite with `responseMimeType: 'application/json'` and a
 * `responseSchema` so the model returns JSON we can parse directly. We never
 * trust the output unedited — the user always confirms in the UI before
 * commit.
 */

const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export const ReceiptProposalSchema = z.object({
  merchant: z.string().nullable(),
  total: z.number().nonnegative(),
  currency: z.string().length(3).toUpperCase(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  tax: z.number().nullable(),
  tip: z.number().nullable(),
  line_items: z.array(
    z.object({
      name: z.string(),
      qty: z.number().nullable(),
      unit_price: z.number().nullable(),
      total: z.number(),
    }),
  ),
  confidence: z.number().min(0).max(1),
  notes: z.string().nullable(),
});
export type ReceiptProposal = z.infer<typeof ReceiptProposalSchema>;

const PROMPT = `你是一個收據解析助理。輸入是一張收據圖片，請輸出 JSON。
規則：
- amount/total/tax/tip 為原始幣別的數值（小數點以 . 表示）
- date 為 ISO 8601（YYYY-MM-DD），若不確定請輸出 null
- currency 為 ISO-4217 三碼（如 JPY、TWD、USD）；若無法判斷以幣別符號或國別推測
- line_items 若無法逐項辨識可為空陣列
- 不要編造：模糊欄位請輸出 null，並在 confidence 標示低分（0~1）
- 嚴禁輸出任何看似信用卡卡號的字串`;

const RESPONSE_SCHEMA = {
  type: 'object',
  required: ['total', 'currency', 'line_items', 'confidence'],
  properties: {
    merchant: { type: ['string', 'null'] },
    total: { type: 'number' },
    currency: { type: 'string' },
    date: { type: ['string', 'null'] },
    tax: { type: ['number', 'null'] },
    tip: { type: ['number', 'null'] },
    line_items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'total'],
        properties: {
          name: { type: 'string' },
          qty: { type: ['number', 'null'] },
          unit_price: { type: ['number', 'null'] },
          total: { type: 'number' },
        },
      },
    },
    confidence: { type: 'number' },
    notes: { type: ['string', 'null'] },
  },
};

const CARD_NUMBER_RE = /\b(?:\d[ -]*?){13,19}\b/g;

export async function parseReceipt(args: {
  apiKey: string;
  imageBytes: Uint8Array;
  contentType: string;
}): Promise<ReceiptProposal> {
  const base64 = bytesToBase64(args.imageBytes);
  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: PROMPT },
          { inline_data: { mime_type: args.contentType, data: base64 } },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0.1,
    },
  };
  const res = await fetch(`${GEMINI_ENDPOINT}?key=${args.apiKey}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`gemini ${res.status}: ${await res.text()}`);
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('gemini returned no text');

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error(`gemini returned non-JSON: ${(err as Error).message}`);
  }
  const parsed = ReceiptProposalSchema.parse(raw);

  // Defense-in-depth: scrub any card-number-shaped strings from the proposal.
  if (parsed.notes) parsed.notes = parsed.notes.replace(CARD_NUMBER_RE, '[redacted]');
  parsed.line_items = parsed.line_items.map((it) => ({
    ...it,
    name: it.name.replace(CARD_NUMBER_RE, '[redacted]'),
  }));
  if (parsed.merchant) parsed.merchant = parsed.merchant.replace(CARD_NUMBER_RE, '[redacted]');

  return parsed;
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
