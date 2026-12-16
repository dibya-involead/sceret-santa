import { cookies } from 'next/headers';
import { route, body } from '@/lib/server';
export const POST = route(async req => {
  const { role } = await body(req);
  (await cookies()).delete(role === 'hr' ? 'santa_hr' : 'santa_emp');
  return { ok: true };
});
