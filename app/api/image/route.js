import { isHr, empOrNull } from '@/lib/server';
import { db, getState } from '@/lib/db';
import { unseal } from '@/lib/crypto';

const no = (status, error) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

// Raw bytes, so not wrapped by route(). Anyone not allowed gets the same 404 as a missing image.
export async function GET(req) {
  try {
    const id = new URL(req.url).searchParams.get('id')?.slice(0, 50);
    const hr = await isHr(), me = hr ? null : await empOrNull();
    if (!hr && !me) return no(401, 'Please log in.');
    const img = id && await (await db()).images.findOne({ _id: id });
    if (!img) return no(404, 'Image not found.');
    if (!hr && img.owner !== me._id) {
      const state = await getState();
      if (state.stage !== 'revealed' || !state.pairs || unseal(state.pairs, 'pairs')[me._id] !== img.owner) return no(404, 'Image not found.');
    }
    return new Response(Buffer.from(unseal(img.data, 'img:' + img._id), 'base64'), {
      headers: { 'Content-Type': img.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (e) {
    console.error(e);
    return no(404, 'Image not found.');
  }
}
