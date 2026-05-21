/** Generate an idempotency key for a write request. UUID v4 via crypto. */
export function newIdempotencyKey(): string {
  const a = crypto.getRandomValues(new Uint8Array(16));
  // v4 UUID
  a[6] = ((a[6] ?? 0) & 0x0f) | 0x40;
  a[8] = ((a[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
