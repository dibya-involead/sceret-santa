import { randomUUID } from 'node:crypto';
import { route, body, Fail, requireEmp, text, pairsOf } from '@/lib/server';
import { db, getState } from '@/lib/db';
import { seal } from '@/lib/crypto';

// A confidential note to HR about the wish of the person I buy for. They never see it.
export const POST = route(async req => {
  const me = await requireEmp(), b = await body(req), state = await getState();
  if (state.stage !== 'revealed' || state.manual === me._id) throw new Fail(409, 'You can report a wish once your match is revealed.');
  if (!['budget', 'inappropriate', 'other'].includes(b.reason)) throw new Fail(400, 'Pick a reason.');
  const about = pairsOf(state)[me._id];
  if (!about) throw new Fail(409, 'Your match is missing. Please contact HR.');
  const { reports } = await db();
  if (await reports.countDocuments({ from: me._id }) >= 5) throw new Fail(429, 'You have sent the most reports allowed. Please talk to HR directly.');
  const _id = randomUUID();
  await reports.insertOne({ _id, from: me._id, about, reason: b.reason, text: seal(text(b.text, 500), 'report:' + _id), at: new Date() });
  return { ok: true };
});
