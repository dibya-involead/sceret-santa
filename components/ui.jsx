'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

// api('/api/emp') -> GET. api('/api/emp', {...}) -> POST. Throws an Error with .status and a message safe to show.
export async function api(url, data) {
  let r;
  try {
    r = await fetch(url, data && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  } catch { throw Object.assign(new Error('No connection. Check your internet and try again.'), { status: 0 }); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Something went wrong. Please try again.'), { status: r.status });
  return out;
}

// const [toast, say] = useToast(); say('Saved'); say('Failed', true); render {toast}
export function useToast() {
  const [t, set] = useState(null), timer = useRef();
  const say = useCallback((text, bad) => { clearTimeout(timer.current); set({ text, bad }); timer.current = setTimeout(() => set(null), 4500); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [t && <div className={'toast' + (t.bad ? ' bad' : '')} role="status">{t.text}</div>, say];
}

export const Loading = () => <div className="loading" role="status" aria-label="Loading"><i /></div>;

// Full-screen wrapped gift; children sit on the paper tag.
export function Gift({ children }) {
  return <main className="gift"><div className="rv" /><div className="rh" />
    <svg className="bow" viewBox="0 0 440 250" aria-hidden="true"><g fill="var(--rib)"><path d="M205 120 130 238l34-6 18 18 52-118zM235 120l75 118-34-6-18 18-52-118z" /><path d="M220 126C150 20 48 8 26 62s40 112 194 64z" /><path d="M220 126C290 20 392 8 414 62s-40 112-194 64z" /></g><g fill="#0000002e"><path d="M220 126C160 66 92 54 76 78s40 58 144 48z" /><path d="M220 126C280 66 348 54 364 78s-40 58-144 48z" /></g><rect x="190" y="92" width="60" height="62" rx="18" fill="var(--rib)" /><path d="M190 136h60a18 18 0 0 1-18 18h-24a18 18 0 0 1-18-18z" fill="#0000002e" /></svg>
    <div className="drop"><div className="tag"><span className="hole" />{children}</div></div></main>;
}

// Login form for both roles. url: '/api/hr/login' or '/api/emp/login'. onDone runs after a successful login.
export function Login({ title, userLabel, userType = 'text', url, onDone, hint }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const f = new FormData(e.currentTarget);
    try { await api(url, { user: f.get('user'), password: f.get('password') }); await onDone(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return <form className="stack" onSubmit={submit}>
    <h1>{title}</h1>
    <label>{userLabel}<input name="user" type={userType} autoComplete="username" autoCapitalize="none" required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
    {err && <p className="err" role="alert">{err}</p>}
    <button disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
    {hint && <p className="soft center">{hint}</p>}
  </form>;
}

export const money = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'shop'; } };

// QR code image for a text (usually a product link). qrcode is loaded only in the browser.
export function QR({ text }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    import('qrcode').then(m => (m.default || m).toDataURL(text, { width: 280, margin: 1 })).then(u => live && setSrc(u)).catch(() => {});
    return () => { live = false; };
  }, [text]);
  return src ? <img className="qr" src={src} width={140} height={140} alt={'QR code for ' + text} /> : <div className="qr" aria-hidden="true" />;
}

export function GiftDetails({ gift, budget, qr }) {
  if (!gift) return null;
  const links = gift.links || (gift.link ? [gift.link] : []), images = gift.images || [], over = budget && gift.price > budget;
  return <div className="stack" style={{ gap: 8 }}>
    {gift.title && <p><b>{gift.title}</b></p>}
    {gift.price != null && <p>{money(gift.price)} {over && <span className="badge">Over budget</span>}</p>}
    {gift.note && <p className="soft">{gift.note}</p>}
    {links.map(l => <div key={l} className="stack" style={{ gap: 6, justifyItems: 'center' }}>
      <a href={l} target="_blank" rel="noopener noreferrer">Open on {host(l)}</a>{qr && <QR text={l} />}</div>)}
    {images.length > 0 && <div className="thumbs">{images.map(id => <a key={id} href={`/api/image?id=${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer">
      <img src={`/api/image?id=${encodeURIComponent(id)}`} alt="Reference image" loading="lazy" /></a>)}</div>}
  </div>;
}

// Shrinks a picked photo to a JPEG data URL under ~650KB.
async function shrink(file) {
  const img = await new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('That file is not an image we can read.')); }; i.src = u; });
  for (const [side, q] of [[1024, .8], [1024, .6], [800, .6], [640, .5], [480, .4]]) {
    const s = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    if ((url.length - 23) * .75 <= 650 * 1024) return url;
  }
  throw new Error('That image is too large. Try a smaller one.');
}

// value: array of existing image ids or data URLs (max 3).
export function ImagePicker({ value = [], onChange }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function pick(e) {
    const files = [...e.target.files].slice(0, 3 - value.length); e.target.value = ''; setErr('');
    if (!files.length) return;
    setBusy(true);
    try { const out = []; for (const f of files) out.push(await shrink(f)); onChange([...value, ...out].slice(0, 3)); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return <div className="stack" style={{ gap: 8 }}>
    <label>Reference images (optional, up to 3)
      {value.length < 3 && <input type="file" accept="image/*" multiple onChange={pick} disabled={busy} />}</label>
    {busy && <p className="soft">Preparing image…</p>}
    {err && <p className="err" role="alert">{err}</p>}
    {value.length > 0 && <div className="thumbs">{value.map((v, i) => <div key={v.slice(0, 64) + i}>
      <img src={v.startsWith('data:') ? v : `/api/image?id=${encodeURIComponent(v)}`} alt={'Image ' + (i + 1)} />
      <button type="button" className="alt" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</button></div>)}</div>}
  </div>;
}

export const BudgetWarning = ({ budget }) => budget ? <div className="notice" role="note">
  <p><b>Budget: {money(budget)}</b></p><p>Stay within the budget, or Santa might leave you with zero gifts!</p></div> : null;
