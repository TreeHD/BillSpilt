import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv, Bindings } from './env.js';
import { errorHandler } from './middleware/error.js';
import { sessionMiddleware } from './middleware/auth.js';
import { requestLogger } from './middleware/logger.js';
import { idempotency } from './services/idempotency.js';
import { authLineRoutes } from './routes/auth-line.js';
import { ledgersRoutes } from './routes/ledgers.js';
import { membersRoutes } from './routes/members.js';
import { expensesRoutes } from './routes/expenses.js';
import { settlementsRoutes } from './routes/settlements.js';
import { debtGraphRoutes } from './routes/debt-graph.js';
import { historyRoutes } from './routes/history.js';
import { ratesRoutes } from './routes/rates.js';
import { wsRoutes } from './routes/ws.js';
import { receiptsRoutes } from './routes/receipts.js';
import { exportRoutes } from './routes/export.js';
import { lineWebhookRoute } from './routes/line-webhook.js';
import { LedgerRoom } from './do/LedgerRoom.js';

const app = new Hono<AppEnv>();

app.onError(errorHandler);
app.use('*', requestLogger);
app.use('*', async (c, next) => {
  const corsHandler = cors({
    origin: c.env.APP_ORIGIN,
    credentials: true,
    allowHeaders: ['content-type', 'idempotency-key'],
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
  return corsHandler(c, next);
});
app.use('/api/*', sessionMiddleware);
// Apply idempotency to all writes — middleware is a no-op when no header is sent.
app.use('/api/*', async (c, next) => {
  if (c.req.method === 'GET' || c.req.method === 'HEAD' || c.req.method === 'OPTIONS') {
    return next();
  }
  return idempotency(c, next);
});

app.get('/api/health', (c) => c.json({ ok: true, ts: Date.now() }));
app.route('/api/auth/line', authLineRoutes);
app.route('/api/ledgers', ledgersRoutes);
app.route('/api/ledgers', membersRoutes);
app.route('/api/ledgers', expensesRoutes);
app.route('/api/ledgers', settlementsRoutes);
app.route('/api/ledgers', debtGraphRoutes);
app.route('/api/ledgers', historyRoutes);
app.route('/api/ledgers', ratesRoutes);
app.route('/api/ledgers', wsRoutes);
app.route('/api/ledgers', exportRoutes);
app.route('/api/receipts', receiptsRoutes);
app.route('/api/line/webhook', lineWebhookRoute);

app.all('/api/*', (c) => c.json({ error: { code: 'not_found', message: 'route not found' } }, 404));

export { LedgerRoom };

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Bindings>;

