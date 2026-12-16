import { cookies } from 'next/headers';
import { db } from './db';
import { sign, verify, stamp, tryUnseal } from './crypto';

export class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
export const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

// Wraps every API route: blocks requests from other sites and hides internal errors.
export const route = fn => async req => {
  try {
    if (req.method !== 'GET') {
      const origin = req.headers.get('origin'), host = req.headers.get('x-forwarded-host') || req.headers.get('host');
      if (origin && URL.parse(origin)?.host !== host) throw new Fail(403, 'Request blocked.');
    }
    return json(await fn(req));
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong on the server. Please try again.' }, 500);
  }
};
export async function body(req) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') throw new Fail(400, 'Invalid request.');
  return b;
}
export const text = (v, max) => (typeof v === 'string' ? v.normalize('NFKC').trim() : '').slice(0, max);
export const nameKey = n => n.toLowerCase().replace(/\s+/g, ' ');

const HOURS = { hr: 8, emp: 24 * 7 };
export async function startSession(req, role, data) {
  const secure = (req.headers.get('x-forwarded-proto') || new URL(req.url).protocol).startsWith('https');
  (await cookies()).set('santa_' + role, sign({ ...data, role, exp: Date.now() + HOURS[role] * 36e5 }),
    { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: HOURS[role] * 3600 });
}
async function session(role) {
  const s = verify((await cookies()).get('santa_' + role)?.value);
  return s?.role === role ? s : null;
}
export const adminStamp = () => stamp(process.env.ADMIN_EMAIL + '\n' + process.env.ADMIN_PASSWORD);
export async function requireHr() {
  if ((await session('hr'))?.v !== adminStamp()) throw new Fail(401, 'Please log in as HR.');
}
// The person always comes from the signed cookie, never from the URL or request body.
export async function requireEmp() {
  const s = await session('emp'), p = s && await (await db()).people.findOne({ _id: s.id });
  if (!p || s.v !== stamp(p.pass)) throw new Fail(401, 'Please log in.');
  return p;
}

// 5 tries, then a 15 minute wait. The try is counted before the password is checked.
export async function limit(key) {
  const { attempts } = await db();
  await attempts.deleteOne({ _id: key, until: { $lt: Date.now() } });
  const bump = () => attempts.findOneAndUpdate({ _id: key }, { $inc: { n: 1 }, $setOnInsert: { until: Date.now() + 9e5 } }, { upsert: true, returnDocument: 'after' });
  const a = await bump().catch(e => { if (e.code === 11000) return bump(); throw e; });
  if (a.n > 5) throw new Fail(429, 'Too many tries. Wait 15 minutes, or ask HR for a new password.');
}
export const clearLimit = async key => (await db()).attempts.deleteOne({ _id: key });

// Gift: { title, links: [url], note, price: number, images: [imageId] }. Older gifts had one "link"; normalise them.
export function giftOf(p) {
  if (!p?.gift) return null;
  // Unreadable wish counts as no wish, so the employee is asked to add it again.
  const g = tryUnseal(p.gift, 'gift:' + p._id);
  if (!g) return null;
  return { title: g.title || '', links: g.links || (g.link ? [g.link] : []), note: g.note || '', price: g.price ?? null, images: g.images || [] };
}
export const rejectOf = p => p?.reject ? tryUnseal(p.reject, 'reject:' + p._id) ?? '' : null;
export function pairsOf(state) {
  const pairs = state.pairs && tryUnseal(state.pairs, 'pairs');
  if (!pairs) throw new Fail(409, "The assignments can't be read. ADMIN_PASSWORD may have changed since the shuffle. Ask HR to check.");
  return pairs;
}

// Non-throwing check, for routes HR and employees share.
export async function isHr() { return (await session('hr'))?.v === adminStamp(); }
export async function empOrNull() { try { return await requireEmp(); } catch { return null; } }

// The logged-in person's own assignment. Nothing before HR reveals; never who their own Santa is.
export async function matchFor(me, state) {
  if (state.stage !== 'revealed') return {};
  if (state.manual === me._id) return { manual: true };
  const pairs = pairsOf(state), to = await (await db()).people.findOne({ _id: pairs[me._id] });
  if (!to) throw new Fail(409, 'Your match is missing. Please contact HR.');
  const changing = to.status === 'rejected';
  return { to: { name: to.name, gift: changing ? null : giftOf(to), changing } };
}

// Money from a form may arrive as a string; accept only a finite amount in (0, 1 crore].
export const amount = v => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 1e7 ? n : null;
};
