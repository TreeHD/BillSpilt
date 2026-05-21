import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { receiptUploads } from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import { parseReceipt } from '../services/gemini.js';
import { requireAuth } from '../middleware/auth.js';
import { badRequest, jsonOk, notFound, unprocessable } from '../lib/http.js';

export const receiptsRoutes = new Hono<AppEnv>().use(requireAuth);

const TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic']);

const PresignBody = z.object({
  contentType: z.string(),
  byteSize: z.number().int().positive().max(MAX_BYTES),
  ledgerId: z.string().optional(),
});

/**
 * Workers don't support S3-style presigned PUT URLs for R2 directly. We instead
 * issue an upload token and accept the binary upload via a follow-up endpoint
 * that writes straight to R2. Latency is similar (one extra hop for headers,
 * which Workers handles without buffering).
 */
receiptsRoutes.post('/presign', zValidator('json', PresignBody), async (c) => {
  const auth = c.get('auth')!;
  const body = c.req.valid('json');
  if (!ALLOWED_TYPES.has(body.contentType)) {
    throw unprocessable('unsupported content-type');
  }
  const db = getDb(c);
  const id = ulid();
  const r2Key = `receipts/${auth.userId}/${id}`;
  const now = Date.now();

  await db.insert(receiptUploads).values({
    id,
    ledgerId: body.ledgerId ?? null,
    uploadedBy: auth.userId,
    r2Key,
    contentType: body.contentType,
    byteSize: body.byteSize,
    status: 'pending',
    parsedJson: null,
    parseError: null,
    expiresAt: now + TTL_MS,
    createdAt: now,
    updatedAt: now,
  });

  return jsonOk(c, {
    uploadId: id,
    uploadUrl: `/api/receipts/${id}/upload`,
    expiresAt: now + TTL_MS,
  });
});

receiptsRoutes.put('/:uploadId/upload', async (c) => {
  const auth = c.get('auth')!;
  const id = c.req.param('uploadId');
  const db = getDb(c);
  const row = await db.select().from(receiptUploads).where(eq(receiptUploads.id, id)).get();
  if (!row || row.uploadedBy !== auth.userId) throw notFound();
  if (row.status !== 'pending') throw badRequest('upload already used');

  const ct = c.req.header('content-type') ?? row.contentType;
  if (!ALLOWED_TYPES.has(ct)) throw unprocessable('unsupported content-type');

  const buf = await c.req.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw unprocessable('too large');

  await c.env.RECEIPTS.put(row.r2Key, buf, { httpMetadata: { contentType: ct } });
  await db
    .update(receiptUploads)
    .set({ status: 'parsing', updatedAt: Date.now() })
    .where(eq(receiptUploads.id, id));

  return jsonOk(c, { ok: true });
});

receiptsRoutes.post('/:uploadId/parse', async (c) => {
  const auth = c.get('auth')!;
  const id = c.req.param('uploadId');
  const db = getDb(c);
  const row = await db.select().from(receiptUploads).where(eq(receiptUploads.id, id)).get();
  if (!row || row.uploadedBy !== auth.userId) throw notFound();

  const obj = await c.env.RECEIPTS.get(row.r2Key);
  if (!obj) throw notFound('upload missing');
  const bytes = new Uint8Array(await obj.arrayBuffer());

  try {
    const proposal = await parseReceipt({
      apiKey: c.env.GEMINI_API_KEY,
      imageBytes: bytes,
      contentType: row.contentType,
    });
    await db
      .update(receiptUploads)
      .set({
        status: 'parsed',
        parsedJson: JSON.stringify(proposal),
        parseError: null,
        updatedAt: Date.now(),
      })
      .where(eq(receiptUploads.id, id));
    return jsonOk(c, { uploadId: id, proposal });
  } catch (err) {
    const message = (err as Error).message;
    await db
      .update(receiptUploads)
      .set({ status: 'failed', parseError: message, updatedAt: Date.now() })
      .where(eq(receiptUploads.id, id));
    throw unprocessable(`receipt parse failed: ${message}`);
  }
});

receiptsRoutes.get('/:uploadId', async (c) => {
  const auth = c.get('auth')!;
  const id = c.req.param('uploadId');
  const db = getDb(c);
  const row = await db.select().from(receiptUploads).where(eq(receiptUploads.id, id)).get();
  if (!row || row.uploadedBy !== auth.userId) throw notFound();
  return jsonOk(c, {
    id: row.id,
    status: row.status,
    proposal: row.parsedJson ? JSON.parse(row.parsedJson) : null,
    parseError: row.parseError,
  });
});
