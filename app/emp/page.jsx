'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, BudgetWarning, Gift, GiftDetails, Loading, Login, money, useToast } from '@/components/ui';

const shopOk = l => { try { return /(^|\.)(amazon\.(in|com)|amzn\.(in|to)|flipkart\.com|fkrt\.it)$/i.test(new URL(l).hostname); } catch { return false; } };

function WishForm({ gift, budget, onSaved, onCancel, onError }) {
  const [title, setTitle] = useState(gift?.title || ''), [note, setNote] = useState(gift?.note || '');
  const [link, setLink] = useState(gift?.links?.[0] || gift?.link || ''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  async function submit(e) {
    e.preventDefault(); setErr('');
    const l = link.trim();
    if (l && !shopOk(l)) return setErr('The link must be an Amazon or Flipkart product link.');
    setBusy(true);
    try { const { gift } = await api('/api/emp', { title: title.trim(), note: note.trim(), links: l ? [l] : [] }); onSaved(gift); }
    catch (x) { setErr(x.message); onError(x); } finally { setBusy(false); }
  }
  return <form className="stack" onSubmit={submit}><h2>What would you like?</h2>
    <label>Gift<input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} required placeholder="A blue gel pen" /></label>
    <label>Amazon or Flipkart link (optional)<input type="url" inputMode="url" maxLength={2000} value={link}
      onChange={e => setLink(e.target.value)} placeholder="https://www.amazon.in/…" /></label>
    <label>Brand, size or colour (optional)<textarea rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)} /></label>
    {err && <p className="err" role="alert">{err}</p>}
    <button disabled={busy}>{busy ? 'Saving…' : 'Save my wish'}</button>
    {onCancel && <button type="button" className="alt" onClick={onCancel}>Cancel</button>}
  </form>;
}

function Report({ say }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true);
    const f = new FormData(e.currentTarget);
    try { await api('/api/report', { reason: f.get('reason'), text: String(f.get('text') || '').trim() }); say('Sent to HR confidentially.'); setOpen(false); }
    catch (x) { say(x.message, true); } finally { setBusy(false); }
  }
  if (!open) return <p className="center"><button type="button" className="alt small" onClick={() => setOpen(true)}>Report this wish to HR</button></p>;
  return <form className="stack notice" onSubmit={submit} style={{ textAlign: 'left' }}>
    <p><b>Report this wish to HR</b><br /><span className="soft">Only HR sees this. They won't know it was you.</span></p>
    <label>Reason<select name="reason" defaultValue="budget"><option value="budget">Over budget</option><option value="inappropriate">Inappropriate</option><option value="other">Other</option></select></label>
    <label>Details (optional)<textarea name="text" rows={2} maxLength={500} /></label>
    <div className="row"><button disabled={busy}>{busy ? 'Sending…' : 'Send to HR'}</button><button type="button" className="alt" onClick={() => setOpen(false)}>Cancel</button></div>
  </form>;
}

export default function Emp() {
  const [me, setMe] = useState(), [err, setErr] = useState(''), [edit, setEdit] = useState(false), [open, setOpen] = useState(false);
  const [toast, say] = useToast();
  const load = useCallback(async quiet => {
    if (quiet !== true) setErr('');
    try { setMe(await api('/api/emp')); } catch (e) { e.status === 401 ? setMe(null) : quiet !== true && setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Until the reveal, check every 20 seconds so the match shows up without a reload.
  const waiting = !!me && me.stage !== 'revealed';
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => load(true), 20000);
    return () => clearInterval(t);
  }, [waiting, load]);

  async function logout() {
    try { await api('/api/logout', { role: 'emp' }); setEdit(false); setOpen(false); setMe(null); } catch (x) { say(x.message, true); }
  }
  const saved = gift => { setMe(m => ({ ...m, gift, status: null, rejectReason: null })); setEdit(false); say('Your wish is saved!'); };
  const failed = x => { if (x.status === 401) setMe(null); if (x.status === 409) load(true); };

  let view;
  if (err) view = <div className="stack center"><p className="err">{err}</p><button onClick={load}>Try again</button></div>;
  else if (me === undefined) view = <Loading />;
  else if (!me) view = <Login title="Involead Secret Santa" userLabel="Your name" url="/api/emp/login" onDone={load} hint="HR gives you your password." />;
  else {
    const rejected = me.status === 'rejected', canEdit = me.stage === 'open' || rejected;
    const form = <WishForm key={String(me.gift?.title) + rejected} gift={me.gift} budget={me.budget} onSaved={saved} onError={failed} onCancel={edit && me.gift && !rejected ? () => setEdit(false) : null} />;
    const mine = me.gift ? <div className="stack"><p className="soft center">Your wish</p><GiftDetails gift={me.gift} budget={me.budget} />
      {canEdit && <button className="alt" onClick={() => setEdit(true)}>Edit my wish</button>}</div> : <p className="soft center">You didn't add a wish.</p>;
    const wish = rejected || (canEdit && (edit || !me.gift)) ? form : mine;
    let main;
    if (me.stage === 'open') main = <p className="soft center">Your Secret Santa will reveal soon.</p>;
    else if (me.stage === 'drawn') main = <div className="stack center mystery"><p className="lock" aria-hidden="true">🔒</p><h2>Secret Santa will reveal soon</h2>
      <p className="soft">HR will reveal assignments soon. Check back here.</p></div>;
    else if (me.manual) main = <div className="stack center mystery"><h2>HR will arrange your Secret Santa personally.</h2></div>;
    else if (!open) main = <div className="stack center mystery"><h2>Your Secret Santa match is ready!</h2>
      <p className="soft">Make sure nobody is looking at your screen.</p><button onClick={() => setOpen(true)}>Open my card</button></div>;
    else main = <div className="stack center mystery"><p>You're the Secret Santa for</p><p className="big">{me.to?.name}</p>
      {me.budget ? <p>Budget: <b>{money(me.budget)}</b></p> : null}
      {me.to?.changing ? <p className="soft">HR asked them to update their wish. Check back soon.</p>
        : me.to?.gift ? <GiftDetails gift={me.to.gift} budget={me.budget} qr /> : <p className="soft">They haven't added a wish yet. Check back later.</p>}
      <p className="soft">Keep it secret.</p>
      {me.to?.gift && !me.to.changing && <Report say={say} />}
      <button className="alt" onClick={() => setOpen(false)}>Hide</button></div>;
    view = <div className="stack"><h1>Hi {me.name}</h1><BudgetWarning budget={me.budget} />
      {rejected && <div className="notice" role="alert"><p><b>HR sent your wish back.</b></p><p>{me.rejectReason || 'Please update your wish.'}</p></div>}
      {main}{(me.stage !== 'revealed' || rejected) && wish}</div>;
  }
  return <><Gift>{view}{me && <p className="center" style={{ marginTop: 15 }}><button className="alt" onClick={logout}>Log out</button></p>}</Gift>{toast}</>;
}
