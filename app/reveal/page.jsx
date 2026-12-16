import { redirect } from 'next/navigation';
// Matches now show on /emp after login. Kept so old links still work.
export default function Reveal() { redirect('/emp'); }
