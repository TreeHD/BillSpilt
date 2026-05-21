import { SignJWT, jwtVerify } from 'jose';

const JWT_ALG = 'HS256';

export async function signSessionJwt(
  payload: { sub: string; sid: string; channel: 'web' | 'liff' },
  secret: string,
  ttlSeconds: number,
): Promise<string> {
  const key = await secretKey(secret);
  return new SignJWT(payload)
    .setProtectedHeader({ alg: JWT_ALG })
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key);
}

export async function verifySessionJwt(
  token: string,
  secret: string,
): Promise<{ sub: string; sid: string; channel: 'web' | 'liff' } | null> {
  try {
    const { payload } = await jwtVerify(token, await secretKey(secret), {
      algorithms: [JWT_ALG],
    });
    if (
      typeof payload.sub === 'string' &&
      typeof payload['sid'] === 'string' &&
      (payload['channel'] === 'web' || payload['channel'] === 'liff')
    ) {
      return {
        sub: payload.sub,
        sid: payload['sid'] as string,
        channel: payload['channel'] as 'web' | 'liff',
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function secretKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** Verify LINE Messaging API webhook signature: base64(HMAC-SHA256(channelSecret, body)). */
export async function verifyLineSignature(
  secret: string,
  rawBody: string,
  signature: string,
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expected = btoa(String.fromCharCode(...new Uint8Array(sig)));
  return timingSafeEqual(expected, signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let res = 0;
  for (let i = 0; i < a.length; i++) {
    res |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return res === 0;
}

export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  let s = '';
  for (const byte of a) s += byte.toString(16).padStart(2, '0');
  return s;
}

/** PKCE helpers for LINE Login authorization-code flow. */
export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
