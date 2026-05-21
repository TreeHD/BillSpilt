import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware/auth.js';
import { requireLedgerAccess } from '../middleware/ledgerAccess.js';

export const wsRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use('/:id/*', requireLedgerAccess);

/**
 * Upgrade route — proxies the WebSocket to the per-ledger Durable Object so
 * that mutations notified via `notifyRoom` fan out to all live clients.
 */
wsRoutes.get('/:id/ws', (c) => {
  const ledgerId = c.req.param('id');
  const upgrade = c.req.header('upgrade');
  if (upgrade !== 'websocket') {
    return c.text('expected websocket upgrade', 426);
  }
  const stub = c.env.LEDGER_ROOM.get(c.env.LEDGER_ROOM.idFromName(ledgerId));
  return stub.fetch('https://ledger/ws', {
    method: 'GET',
    headers: c.req.raw.headers,
  });
});
