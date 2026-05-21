import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { verifyLineSignature } from '../lib/crypto.js';
import { handleBotEvent, type BotEvent } from '../services/line-bot.js';
import { jsonOk } from '../lib/http.js';

export const lineWebhookRoute = new Hono<AppEnv>();

lineWebhookRoute.post('/', async (c) => {
  const signature = c.req.header('x-line-signature') ?? '';
  const rawBody = await c.req.text();
  const ok = await verifyLineSignature(c.env.LINE_BOT_CHANNEL_SECRET, rawBody, signature);
  if (!ok) {
    // Still return 200 to avoid LINE retry storms, but skip processing.
    return c.text('signature mismatch', 401);
  }

  let payload: { events?: BotEvent[] };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonOk(c, { ok: true });
  }

  const db = getDb(c);
  const events = payload.events ?? [];
  // Process events sequentially; LINE batches up to a handful per webhook.
  for (const ev of events) {
    try {
      await handleBotEvent(db, c.env, ev);
    } catch (err) {
      console.error('bot event failed', err);
    }
  }
  return jsonOk(c, { ok: true });
});
