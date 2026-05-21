import type { ErrorHandler } from 'hono';
import { ZodError } from 'zod';
import type { AppEnv } from '../env.js';
import { HttpError } from '../lib/http.js';

export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  if (err instanceof HttpError) {
    return c.json(
      { error: { code: err.code, message: err.message, details: err.details ?? null } },
      err.status as 400,
    );
  }
  if (err instanceof ZodError) {
    return c.json(
      { error: { code: 'validation_error', message: 'invalid request', details: err.flatten() } },
      422,
    );
  }
  console.error('unhandled error', err);
  return c.json({ error: { code: 'internal', message: 'internal error' } }, 500);
};
