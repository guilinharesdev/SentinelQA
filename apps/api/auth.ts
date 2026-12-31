import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const keyLength = 64;
const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, keyLength) as Buffer;
  return salt + ':' + key.toString('hex');
}

export async function verifyPassword(password: string, stored: string) {
  const [salt = '', encoded = ''] = stored.split(':');
  const expected = Buffer.from(encoded, 'hex');
  const actual = await derive(password, salt, keyLength) as Buffer;
  return expected.length === keyLength && timingSafeEqual(actual, expected);
}

export function sessionDigest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function newSession() {
  const token = randomBytes(32).toString('hex');
  return { token, digest: sessionDigest(token), expiresAt: new Date(Date.now() + sessionLifetimeMs) };
}
