import { route, body, Fail, startSession, limit, clearLimit, text, nameKey } from '@/lib/server';
import { db } from '@/lib/db';
import { checkPassword, stamp } from '@/lib/crypto';
export const POST = route(async req => {
  const b = await body(req), key = nameKey(text(b.user, 60));
  await limit('emp:' + key);
  const p = await (await db()).people.findOne({ key });
  if (!await checkPassword(text(b.password, 100), p?.pass)) throw new Fail(401, 'Wrong name or password.');
  await clearLimit('emp:' + key);
  await startSession(req, 'emp', { id: p._id, v: stamp(p.pass) });
  return { ok: true };
});
