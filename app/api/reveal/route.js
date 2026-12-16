import { route, requireEmp, matchFor } from '@/lib/server';
import { getState } from '@/lib/db';

// Returns only the logged-in person's own match.
export const GET = route(async () => {
  const me = await requireEmp(), state = await getState();
  return { name: me.name, stage: state.stage, ...await matchFor(me, state) };
});
