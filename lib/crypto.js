import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = promisify(scrypt);

// Keys come from ADMIN_PASSWORD. They are never stored in the database.
let cache;
function keys() {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) throw new Error('ADMIN_PASSWORD is not set');
  if (cache?.secret !== secret) {
    const k = scryptSync(secret, 'secret-santa-keys-v1', 64);
    cache = { secret, data: k.subarray(0, 32), sign: k.subarray(32) };
  }
  return cache;
}

// Wishes and matches: AES-256-GCM. "ctx" ties each value to its owner, so values can't be swapped around in the database.
export function seal(value, ctx) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', keys().data, iv);
  c.setAAD(Buffer.from(ctx));
  const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
// Same as unseal, but returns undefined when the value can't be read: it was saved with a different
// ADMIN_PASSWORD, or it is old test data. One bad record must not break the whole page.
export function tryUnseal(text, ctx) {
  try { return unseal(text, ctx); } catch { return undefined; }
}
export function unseal(text, ctx) {
  const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', keys().data, b.subarray(0, 12));
  d.setAAD(Buffer.from(ctx));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

// Employee passwords: one-way scrypt hash, can't be turned back into the password.
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return salt.toString('base64') + '.' + (await kdf(pw, salt, 32)).toString('base64');
}
const DUMMY = Buffer.alloc(16).toString('base64') + '.' + Buffer.alloc(32).toString('base64');
export async function checkPassword(pw, stored) {
  const [salt, hash] = (stored || DUMMY).split('.').map(x => Buffer.from(x, 'base64'));
  return timingSafeEqual(await kdf(pw, salt, 32), hash) && !!stored;
}

const sha = s => createHash('sha256').update(s).digest();
export const same = (a, b) => timingSafeEqual(sha(a), sha(b));
export const stamp = s => sha(s).toString('base64url').slice(0, 16);

export function sign(data) {
  const body = Buffer.from(JSON.stringify(data)).toString('base64url');
  return body + '.' + createHmac('sha256', keys().sign).update(body).digest('base64url');
}
export function verify(token) {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac || !same(mac, createHmac('sha256', keys().sign).update(body).digest('base64url'))) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString());
  return data.exp > Date.now() ? data : null;
}
