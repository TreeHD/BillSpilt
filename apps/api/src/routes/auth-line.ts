import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { LiffExchangeRequestSchema } from '@billspilt/shared';
import type { AppContext, AppEnv } from '../env.js';
import { getDb } from '../env.js';
import { lineIdentities, sessions, users } from '../db/schema.js';
import { ulid } from '../db/ulid.js';
import {
  pkcePair,
  randomToken,
  signSessionJwt,
  verifySessionJwt,
} from '../lib/crypto.js';
import { SESSION_COOKIE, SESSION_COOKIE_DEV } from '../middleware/auth.js';
import { badRequest, jsonOk, unauthorized } from '../lib/http.js';

const SESSION_TTL_S = 60 * 60 * 24 * 7; // 7 days
const LINE_AUTH_HOST = 'https://access.line.me/oauth2/v2.1/authorize';
const LINE_TOKEN_URL = 'https://api.line.me/oauth2/v2.1/token';
const LINE_VERIFY_URL = 'https://api.line.me/oauth2/v2.1/verify';

export const authLineRoutes = new Hono<AppEnv>();

/** Step 1: redirect to LINE Login authorize endpoint. */
authLineRoutes.get('/start', (c) => {
  const next = new URL(c.req.url).searchParams.get('next') ?? '/';
  const state = randomToken(16);
  // Generate verifier+challenge synchronously inside the async handler.
  return pkcePair().then(({ verifier, challenge }) => {
    setCookie(c, 'bs_oauth_state', JSON.stringify({ state, verifier, next }), {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: c.req.url.startsWith('https://'),
      maxAge: 600,
    });
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: c.env.LINE_LOGIN_CHANNEL_ID,
      redirect_uri: c.env.LINE_LOGIN_REDIRECT_URI,
      state,
      scope: 'openid profile',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    return c.redirect(`${LINE_AUTH_HOST}?${params.toString()}`);
  });
});

/** Step 2: redirect-back callback. */
authLineRoutes.get('/callback', async (c) => {
  const url = new URL(c.req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) throw badRequest('missing code/state');

  const stateRaw = getCookie(c, 'bs_oauth_state');
  deleteCookie(c, 'bs_oauth_state', { path: '/' });
  if (!stateRaw) throw badRequest('state cookie missing');
  const parsed = JSON.parse(stateRaw) as { state: string; verifier: string; next: string };
  if (parsed.state !== state) throw badRequest('state mismatch');

  const tokenRes = await fetch(LINE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: c.env.LINE_LOGIN_REDIRECT_URI,
      client_id: c.env.LINE_LOGIN_CHANNEL_ID,
      client_secret: c.env.LINE_LOGIN_CHANNEL_SECRET,
      code_verifier: parsed.verifier,
    }),
  });
  if (!tokenRes.ok) throw badRequest(`token exchange failed: ${await tokenRes.text()}`);
  const tok = (await tokenRes.json()) as { id_token: string; access_token: string };

  const profile = await verifyIdToken(tok.id_token, c.env.LINE_LOGIN_CHANNEL_ID);
  const { sessionId, userId } = await upsertUserSession(c, profile, {
    sessionChannel: 'web',
    identityChannel: 'login',
  });
  const jwt = await signSessionJwt(
    { sub: userId, sid: sessionId, channel: 'web' },
    c.env.SESSION_SECRET,
    SESSION_TTL_S,
  );
  setSessionCookie(c, jwt);
  const redirectTarget = parsed.next.startsWith('/') ? `${c.env.APP_ORIGIN}${parsed.next}` : c.env.APP_ORIGIN;
  return c.redirect(redirectTarget);
});

/** LIFF: exchange `liff.getIDToken()` for the same web session cookie. */
authLineRoutes.post('/liff/exchange', zValidator('json', LiffExchangeRequestSchema), async (c) => {
  const { idToken } = c.req.valid('json');
  const profile = await verifyIdToken(idToken, c.env.LINE_LOGIN_CHANNEL_ID);
  const { sessionId, userId } = await upsertUserSession(c, profile, {
    sessionChannel: 'liff',
    identityChannel: 'liff',
  });
  const jwt = await signSessionJwt(
    { sub: userId, sid: sessionId, channel: 'liff' },
    c.env.SESSION_SECRET,
    SESSION_TTL_S,
  );
  setSessionCookie(c, jwt);
  return jsonOk(c, { ok: true });
});

authLineRoutes.post('/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE) ?? getCookie(c, SESSION_COOKIE_DEV);
  if (token) {
    const payload = await verifySessionJwt(token, c.env.SESSION_SECRET);
    if (payload) {
      const db = getDb(c);
      await db
        .update(sessions)
        .set({ revokedAt: Date.now() })
        .where(eq(sessions.id, payload.sid));
    }
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  deleteCookie(c, SESSION_COOKIE_DEV, { path: '/' });
  return jsonOk(c, { ok: true });
});

authLineRoutes.get('/me', async (c) => {
  const auth = c.get('auth');
  if (!auth) throw unauthorized();
  const db = getDb(c);
  const u = await db.select().from(users).where(eq(users.id, auth.userId)).get();
  if (!u) throw unauthorized();
  const ids = await db
    .select({ channel: lineIdentities.channel, lineUserId: lineIdentities.lineUserId })
    .from(lineIdentities)
    .where(eq(lineIdentities.userId, u.id))
    .all();
  return jsonOk(c, {
    user: {
      id: u.id,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      locale: u.defaultLocale,
    },
    identities: ids,
  });
});

// ────────────────────────────────────────────────────────────────────────────

const LineProfileSchema = z.object({
  iss: z.string(),
  sub: z.string(), // LINE userId "U..."
  aud: z.string(),
  name: z.string().optional(),
  picture: z.string().optional(),
});

async function verifyIdToken(idToken: string, channelId: string) {
  const res = await fetch(LINE_VERIFY_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
  });
  if (!res.ok) throw badRequest(`id_token verify failed: ${await res.text()}`);
  const json = LineProfileSchema.parse(await res.json());
  return {
    userId: json.sub,
    displayName: json.name ?? 'LINE 朋友',
    pictureUrl: json.picture ?? null,
  };
}

async function getUserIdByLineId(c: AppContext, lineUserId: string): Promise<string> {
  const db = getDb(c);
  const row = await db
    .select({ userId: lineIdentities.userId })
    .from(lineIdentities)
    .where(eq(lineIdentities.lineUserId, lineUserId))
    .get();
  if (!row) throw badRequest('user not provisioned');
  return row.userId;
}

async function upsertUserSession(
  c: AppContext,
  profile: { userId: string; displayName: string; pictureUrl: string | null },
  channels: { sessionChannel: 'web' | 'liff'; identityChannel: 'login' | 'liff' | 'bot' },
): Promise<{ sessionId: string; userId: string }> {
  const db = getDb(c);
  const now = Date.now();

  const existing = await db
    .select({ userId: lineIdentities.userId })
    .from(lineIdentities)
    .where(eq(lineIdentities.lineUserId, profile.userId))
    .get();

  let userId = existing?.userId;
  if (!userId) {
    userId = ulid();
    await db.insert(users).values({
      id: userId,
      displayName: profile.displayName,
      avatarUrl: profile.pictureUrl,
      defaultLocale: 'zh-TW',
      createdAt: now,
      updatedAt: now,
    });
  }

  // Make sure we have an identity row for THIS LINE channel.
  await db
    .insert(lineIdentities)
    .values({
      id: ulid(),
      userId,
      lineUserId: profile.userId,
      channel: channels.identityChannel,
      rawProfileJson: null,
      linkedAt: now,
    })
    .onConflictDoNothing();

  const sessionId = ulid();
  await db.insert(sessions).values({
    id: sessionId,
    userId,
    channel: channels.sessionChannel,
    userAgent: c.req.header('user-agent') ?? null,
    expiresAt: now + SESSION_TTL_S * 1000,
    createdAt: now,
    revokedAt: null,
  });
  return { sessionId, userId };
}

function setSessionCookie(c: AppContext, jwt: string) {
  // __Host- prefix requires Secure + Path=/ + no Domain. For local http dev fall back to a plain name.
  const isHttps = c.req.url.startsWith('https://');
  const name = isHttps ? SESSION_COOKIE : SESSION_COOKIE_DEV;
  setCookie(c, name, jwt, {
    path: '/',
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    maxAge: SESSION_TTL_S,
  });
}
