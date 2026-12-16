import { randomUUID } from 'node:crypto';
import { route, body, Fail, requireEmp, text, giftOf, rejectOf, matchFor } from '@/lib/server';
import { db, getState } from '@/lib/db';
import { seal } from '@/lib/crypto';

export const GET = route(async () => {
  const me = await requireEmp(), state = await getState();
  return { name: me.name, stage: state.stage, budget: state.budget ?? null, gift: giftOf(me), status: me.status ?? null,
    rejectReason: me.status === 'rejected' ? rejectOf(me) : null, ...await matchFor(me, state) };
});

const SHOP = /(^|\.)(amazon\.[a-z.]+|amzn\.(to|in|eu|com)|a\.co|flipkart\.com|fkrt\.(it|cc|co|to))$/i;
function link(raw) {
  const u = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw);
  if (!u || !/^https?:$/.test(u.protocol) || !SHOP.test(u.hostname)) throw new Fail(400, 'Only Amazon or Flipkart links, please.');
  return u.href;
}

// The declared type is not trusted: the first bytes must match a real JPEG, PNG or WebP file.
const MAGIC = { 'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' };
function image(url) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(url);
  if (!m) throw new Fail(400, 'Images must be JPEG, PNG or WebP.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 700 * 1024) throw new Fail(400, 'Each image must be under 700 KB.');
  if (!MAGIC[m[1]](buf)) throw new Fail(400, 'Images must be JPEG, PNG or WebP.');
  return { type: m[1], data: buf.toString('base64') };
}

export const POST = route(async req => {
  const me = await requireEmp(), b = await body(req);
  // Wishes close at the shuffle, except for someone HR rejected: they must be able to fix it.
  if ((await getState()).stage !== 'open' && me.status !== 'rejected') throw new Fail(409, 'Your wish is locked now.');
  const old = giftOf(me);
  const links = (Array.isArray(b.links) ? b.links : []).map(l => text(l, 2000)).filter(Boolean);
  if (links.length > 1) throw new Fail(400, 'Add just one link.');
  const gift = { title: text(b.title, 120), links: links.map(link), note: text(b.note, 300), price: null, images: [] };
  if (!gift.title && !gift.links.length) throw new Fail(400, 'Add a gift name or a product link.');

  const imgs = Array.isArray(b.images) ? b.images.filter(x => typeof x === 'string' && x) : [];
  if (imgs.length) throw new Fail(400, 'Images are not supported.');
  // Only ids already on this person's gift can be kept, so nobody can claim someone else's image.
  const fresh = imgs.filter(x => x.startsWith('data:')).map(image);
  for (const x of imgs) if (!x.startsWith('data:') && old?.images.includes(x) && !gift.images.includes(x)) gift.images.push(x);
  const { people, images } = await db();
  const docs = fresh.map(f => { const _id = randomUUID(); return { _id, owner: me._id, type: f.type, data: seal(f.data, 'img:' + _id) }; });
  if (docs.length) await images.insertMany(docs);
  gift.images.push(...docs.map(d => d._id));

  await people.updateOne({ _id: me._id }, { $set: { gift: seal(gift, 'gift:' + me._id), status: null, reject: null } });
  const gone = (old?.images || []).filter(id => !gift.images.includes(id));
  if (gone.length) await images.deleteMany({ _id: { $in: gone }, owner: me._id });
  return { gift };
});
