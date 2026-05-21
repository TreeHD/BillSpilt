import type { Context } from 'hono';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const httpError = (status: number, code: string, message: string, details?: unknown) =>
  new HttpError(status, code, message, details);

export function badRequest(message: string, details?: unknown) {
  return httpError(400, 'bad_request', message, details);
}
export function unauthorized(message = 'unauthorized') {
  return httpError(401, 'unauthorized', message);
}
export function forbidden(message = 'forbidden') {
  return httpError(403, 'forbidden', message);
}
export function notFound(message = 'not found') {
  return httpError(404, 'not_found', message);
}
export function conflict(message: string) {
  return httpError(409, 'conflict', message);
}
export function unprocessable(message: string, details?: unknown) {
  return httpError(422, 'unprocessable', message, details);
}

export function jsonOk<T>(c: Context, body: T, status = 200) {
  // Hono's json() return type permits the status union; the cast keeps this helper terse.
  return c.json(body as Record<string, unknown>, status as 200);
}
