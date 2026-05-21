/**
 * Crockford's base32 ULID. Web-Crypto random source, monotonic within a millisecond.
 *
 * 26 chars, lexicographically sortable: 10 timestamp + 16 randomness.
 */
const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

let lastTime = 0;
let lastRand: Uint8Array | null = null;

export function ulid(now: number = Date.now()): string {
  let time = now;
  if (time === lastTime && lastRand) {
    incrementBytes(lastRand);
  } else {
    lastTime = time;
    lastRand = randomBytes(10);
  }

  let timeChars = '';
  for (let i = 9; i >= 0; i--) {
    timeChars = ENCODING[time % 32] + timeChars;
    time = Math.floor(time / 32);
  }

  let randChars = '';
  let bits = 0;
  let buffer = 0;
  for (let i = 0; i < lastRand.length; i++) {
    buffer = (buffer << 8) | (lastRand[i] ?? 0);
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      randChars += ENCODING[(buffer >> bits) & 31];
    }
  }
  return timeChars + randChars.slice(0, 16);
}

function randomBytes(n: number): Uint8Array {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return a;
}

function incrementBytes(bytes: Uint8Array) {
  for (let i = bytes.length - 1; i >= 0; i--) {
    if ((bytes[i] ?? 0) < 0xff) {
      bytes[i] = (bytes[i] ?? 0) + 1;
      return;
    }
    bytes[i] = 0;
  }
}
