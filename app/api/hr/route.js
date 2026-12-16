import { randomInt, randomUUID } from 'node:crypto';
import { route, body, Fail, requireHr, text, nameKey, giftOf, rejectOf, clearLimit, amount, pairsOf } from '@/lib/server';
import { db, getState } from '@/lib/db';
import { hashPassword, seal, tryUnseal } from '@/lib/crypto';

// Order people were added in (older docs without "added" first). The shuffle uses this order to pick the manual person.
const ordered = people => people.find().sort({ added: 1, key: 1 }).toArray();

export const GET = route(async () => {
  await requireHr();
  const { people, reports } = await db(), state = await getState(), budget = state.budget ?? null;
  const all = await ordered(people), by = new Map(all.map(p => [p._id, p]));
  const out = {
    stage: state.stage, target: state.target ?? null, budget,
    manual: state.manual ? { id: state.manual, name: by.get(state.manual)?.name ?? '' } : null,
    people: all.map(p => {
      const gift = giftOf(p), status = p.status ?? null;
      return { id: p._id, name: p.name, ready: !!gift && status !== 'rejected', gift, status, rejectReason: status === 'rejected' ? rejectOf(p) : null,
        over: !!(gift && budget && gift.price > budget), manual: p._id === state.manual };
    }),
    reports: (await reports.find().sort({ at: -1 }).toArray()).map(r => ({ id: r._id, from: by.get(r.from)?.name ?? '(removed)',
      about: by.get(r.about)?.name ?? '(removed)', reason: r.reason, text: tryUnseal(r.text, 'report:' + r._id) ?? '(unreadable)', at: r.at })),
  };
  if (state.stage !== 'open') {
    let pairs;
    try { pairs = pairsOf(state); } catch (e) { pairs = {}; out.problem = e.message + (state.stage === 'drawn' ? ' Undo the shuffle and start again.' : ''); }
    out.matches = all.filter(p => pairs[p._id]).map(p => ({ santa: p.name, to: by.get(pairs[p._id])?.name ?? '(removed)' }));
  }
  return out;
});

// Random order where nobody gets themselves.
function shuffle(ids) {
  for (;;) {
    const r = [...ids];
    for (let i = r.length - 1; i > 0; i--) { const j = randomInt(i + 1); [r[i], r[j]] = [r[j], r[i]]; }
    if (r.every((x, i) => x !== ids[i])) return Object.fromEntries(ids.map((x, i) => [x, r[i]]));
  }
}
const goodPass = pw => { if (pw.length < 6) throw new Fail(400, 'Passwords need at least 6 characters.'); return pw; };
const setState = (state, $set) => state.updateOne({ _id: 'main' }, { $set, $setOnInsert: { stage: 'open', pairs: null } }, { upsert: true });
const OPEN_ONLY = ['target', 'budget', 'add', 'remove', 'draw'];

const actions = {
  // How many people HR plans to onboard. The shuffle waits until this many have been added.
  async target(b, { state }) {
    const t = typeof b.target === 'string' && b.target.trim() ? Number(b.target) : b.target;
    if (!Number.isInteger(t) || t < 3 || t > 1000) throw new Fail(400, 'Enter a number from 3 to 1000.');
    await setState(state, { target: t });
  },
  async budget(b, { state }) {
    const budget = amount(b.budget);
    if (budget === null) throw new Fail(400, 'Enter a budget above 0.');
    await setState(state, { budget });
  },
  async add(b, { people }) {
    const rows = (Array.isArray(b.people) ? b.people : []).slice(0, 200)
      .map(r => ({ name: text(r?.name, 60).replace(/\s+/g, ' '), password: text(r?.password, 100) }));
    if (!rows.length || rows.some(r => !r.name)) throw new Fail(400, 'Enter a name and a password.');
    rows.forEach(r => goodPass(r.password));
    const keys = rows.map(r => nameKey(r.name));
    const clash = keys.find((k, i) => keys.indexOf(k) !== i) || (await people.findOne({ key: { $in: keys } }))?.name;
    if (clash) throw new Fail(409, `"${clash}" is on the list twice. Add a surname to tell them apart.`);
    const docs = [], now = Date.now();
    // +i keeps the typed order even when the whole batch lands in the same millisecond.
    for (const [i, r] of rows.entries()) docs.push({ _id: randomUUID(), name: r.name, key: keys[i], pass: await hashPassword(r.password),
      added: new Date(now + i), gift: null, status: null, reject: null });
    await people.insertMany(docs).catch(e => { throw e.code === 11000 ? new Fail(409, 'That name is already on the list.') : e; });
  },
  async remove(b, { people, images, reports }) {
    const id = text(b.id, 50);
    await people.deleteOne({ _id: id });
    await images.deleteMany({ owner: id });
    await reports.deleteMany({ $or: [{ from: id }, { about: id }] });
  },
  async password(b, { people }) {
    const p = await people.findOne({ _id: text(b.id, 50) });
    if (!p) throw new Fail(404, 'That person is no longer on the list.');
    await people.updateOne({ _id: p._id }, { $set: { pass: await hashPassword(goodPass(text(b.password, 100))) } });
    await clearLimit('emp:' + p.key);
  },
  // Sends the wish back with a reason. It unlocks for that employee so they can fix it, at any stage.
  async reject(b, { people }) {
    const p = await people.findOne({ _id: text(b.id, 50) }), reason = text(b.reason, 300);
    if (!p) throw new Fail(404, 'That person is no longer on the list.');
    if (!p.gift) throw new Fail(400, 'This person has no wish to reject.');
    if (!reason) throw new Fail(400, 'Tell them why the wish was rejected.');
    await people.updateOne({ _id: p._id }, { $set: { status: 'rejected', reject: seal(reason, 'reject:' + p._id) } });
  },
  async draw(b, { people, state }) {
    const all = await ordered(people), s = await getState();
    if (all.length < 3) throw new Fail(400, 'You need at least 3 people.');
    const missing = (s.target || 0) - all.length;
    if (missing > 0) throw new Fail(400, `${missing} still to be added.`);
    if (!s.budget) throw new Fail(400, 'Set the gift budget first.');
    const none = all.filter(p => !giftOf(p)).length, rejected = all.filter(p => giftOf(p) && p.status === 'rejected').length;
    if (none || rejected) throw new Fail(400, [none && `${none} without a wish`, rejected && `${rejected} with a rejected wish`]
      .filter(Boolean).join(', ') + '. Everyone needs an approved wish first.');
    // Odd count: the last person on the list is left out, for HR to pair by hand.
    const manual = all.length % 2 ? all.at(-1)._id : null;
    const pairs = seal(shuffle(all.filter(p => p._id !== manual).map(p => p._id)), 'pairs');
    await setState(state, {});
    const r = await state.updateOne({ _id: 'main', stage: 'open' }, { $set: { stage: 'drawn', pairs, manual } });
    if (!r.modifiedCount) throw new Fail(409, 'Names were already shuffled.');
  },
  // Permanent: after this no action changes the pairs.
  async reveal(b, { state }) {
    const r = await state.updateOne({ _id: 'main', stage: 'drawn' }, { $set: { stage: 'revealed' } });
    if (!r.modifiedCount) throw new Fail(409, (await getState()).stage === 'revealed' ? 'Already revealed.' : 'Start Secret Santa first.');
  },
  async undo(b, { state }) {
    const r = await state.updateOne({ _id: 'main', stage: 'drawn' }, { $set: { stage: 'open', pairs: null, manual: null } });
    if (!r.modifiedCount) throw new Fail(409, (await getState()).stage === 'revealed' ? 'Assignments are final after the reveal.' : 'Nothing to undo.');
  },
};

export const POST = route(async req => {
  await requireHr();
  const b = await body(req);
  if (typeof b.action !== 'string' || !Object.hasOwn(actions, b.action)) throw new Fail(400, 'Unknown action.');
  if (OPEN_ONLY.includes(b.action) && (await getState()).stage !== 'open')
    throw new Fail(409, 'Names are already shuffled. Undo the shuffle to change the list.');
  await actions[b.action](b, await db());
  return { ok: true };
});
