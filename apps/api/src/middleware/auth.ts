import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../env.js';
import { verifySessionJwt } from '../lib/crypto.js';
import { unauthorized } from '../lib/http.js';

export const SESSION_COOKIE = '__Host-bs_session';
export const SESSION_COOKIE_DEV = 'bs_session';

/** Populates `auth` if a valid session cookie is present. Does not reject. */
export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE) ?? getCookie(c, SESSION_COOKIE_DEV);
  if (token) {
    const payload = await verifySessionJwt(token, c.env.SESSION_SECRET);
    if (payload) {
      c.set('auth', { userId: payload.sub, sessionId: payload.sid, channel: payload.channel });
    }
  }
  await next();
};

/** Rejects when there is no authenticated user on the request. */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('auth')) throw unauthorized();
  await next();
};
