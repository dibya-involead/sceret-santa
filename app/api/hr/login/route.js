import { route, body, Fail, startSession, adminStamp, limit, clearLimit, text } from '@/lib/server';
import { same } from '@/lib/crypto';
export const POST = route(async req => {
  const b = await body(req), { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Fail(500, 'Set ADMIN_EMAIL and ADMIN_PASSWORD first.');
  const key = 'hr:' + (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  await limit(key);
  const okEmail = same(text(b.user, 200).toLowerCase(), ADMIN_EMAIL.trim().toLowerCase()), okPass = same(String(b.password ?? ''), ADMIN_PASSWORD);
  if (!okEmail || !okPass) throw new Fail(401, 'Wrong email or password.');
  await clearLimit(key);
  await startSession(req, 'hr', { v: adminStamp() });
  return { ok: true };
});
