import type { MiddlewareHandler } from 'hono';
import { and, eq, lt } from 'drizzle-orm';
import type { AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { idempotencyKeys } from '../db/schema.js';

const TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Idempotency-Key middleware for write routes.
 *
 *   - On a fresh key, the route runs normally; the response is captured and
 *     persisted so a later replay returns the same body without re-executing.
 *   - On a known key, returns the persisted response directly.
 *
 * Keys are scoped per-user + method + path to prevent cross-user collision.
 */
export const idempotency: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = c.get('auth');
  if (!auth) return next();
  const key = c.req.header('idempotency-key');
  if (!key) return next();

  const db = getDb(c);
  const path = new URL(c.req.url).pathname;
  const fullKey = `${auth.userId}:${c.req.method}:${path}:${key}`;

  // Garbage-collect the user's expired keys lazily.
  await db.delete(idempotencyKeys).where(lt(idempotencyKeys.expiresAt, Date.now()));

  const existing = await db
    .select()
    .from(idempotencyKeys)
    .where(eq(idempotencyKeys.key, fullKey))
    .get();
  if (existing) {
    return new Response(existing.responseJson, {
      status: existing.statusCode,
      headers: { 'content-type': 'application/json', 'idempotent-replay': 'true' },
    });
  }

  await next();

  // Capture the response body for replay.
  const cloned = c.res.clone();
  if (cloned.headers.get('content-type')?.includes('application/json')) {
    const body = await cloned.text();
    await db
      .insert(idempotencyKeys)
      .values({
        key: fullKey,
        userId: auth.userId,
        method: c.req.method,
        path,
        statusCode: c.res.status,
        responseJson: body,
        createdAt: Date.now(),
        expiresAt: Date.now() + TTL_MS,
      })
      .onConflictDoNothing();
  }
};
