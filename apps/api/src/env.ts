export type Bindings = {
  DB: D1Database;
  LEDGER_ROOM: DurableObjectNamespace;
  RECEIPTS: R2Bucket;

  // Vars
  APP_ORIGIN: string;
  LINE_LOGIN_REDIRECT_URI: string;

  // Secrets
  SESSION_SECRET: string;
  LINE_LOGIN_CHANNEL_ID: string;
  LINE_LOGIN_CHANNEL_SECRET: string;
  LIFF_ID: string;
  LINE_BOT_CHANNEL_SECRET: string;
  LINE_BOT_ACCESS_TOKEN: string;
  GEMINI_API_KEY: string;
};

import type { Context } from 'hono';
import { createDb, type DB } from './db/client.js';

export type AuthCtx = {
  userId: string;
  sessionId: string;
  channel: 'web' | 'liff';
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: {
    db: DB;
    auth?: AuthCtx;
    /** Set by `requireLedgerAccess` middleware. */
    ledgerMemberId?: string;
    ledgerVersion?: number;
  };
};

export type AppContext = Context<AppEnv>;

export function getDb(c: AppContext): DB {
  let db = c.get('db');
  if (!db) {
    db = createDb(c.env.DB);
    c.set('db', db);
  }
  return db;
}
