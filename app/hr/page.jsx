'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, GiftDetails, Loading, Login, money, useToast } from '@/components/ui';
import s from './hr.module.css';

const firstName = name => name.trim().split(/\s+/)[0].toLowerCase();
const suggest = name => firstName(name) && firstName(name) + '@' + (1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000);
const message = p => `Hi ${p.name}, you're in the Involead Secret Santa!\nOpen: ${location.origin}/emp\nName: ${p.name}\nPassword: ${p.password}\nLog in and add the gift you'd like (stay within the budget). Your Secret Santa match appears there once HR reveals it.`;
const REASONS = { budget: 'Over budget', inappropriate: 'Inappropriate', other: 'Other' };
const ppl = n => `${n} ${n === 1 ? 'person' : 'people'}`;
const when = at => { const t = new Date(at); return isNaN(t) ? '' : t.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };

export default function Hr() {
  const [d, setD] = useState(), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [name, setName] = useState(''), [pw, setPw] = useState(''), [own, setOwn] = useState(false), [bulk, setBulk] = useState('');
  const [added, setAdded] = useState([]), [ask, setAsk] = useState(null), [reset, setReset] = useState(null), [count, setCount] = useState(null);
  const [rej, setRej] = useState(null), [problems, setProblems] = useState(false);
  const [toast, say] = useToast();

  const load = useCallback(async quiet => {
    try { setD(await api('/api/hr')); setErr(''); }
    catch (e) { if (e.status === 401) setD(null); else if (quiet !== true) setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const live = !!d;
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => load(true), 15000);
    return () => clearInterval(t);
  }, [live, load]);

  async function run(data, done) {
    setBusy(true);
    try { await api('/api/hr', data); say(done); await load(true); return true; }
    catch (e) { say(e.message, true); if (e.status === 401) setD(null); else load(true); return false; }
    finally { setBusy(false); }
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); say('Copied'); } catch { say("Couldn't copy. Select the text and copy it yourself.", true); }
  }
  async function add(people, clear) {
    if (await run({ action: 'add', people }, people.length === 1 ? `${people[0].name} added` : `${people.length} people added`)) { setAdded(a => [...people, ...a]); clear(); }
  }
  function typeName(v) {
    setName(v);
    if (!own) setPw(p => firstName(v) && p.startsWith(firstName(v) + '@') ? p : suggest(v));
  }
  const addOne = e => { e.preventDefault(); add([{ name: name.trim(), password: pw.trim() }], () => { setName(''); setPw(''); setOwn(false); }); };
  const addMany = () => {
    const people = bulk.split('\n').map(l => { const [n, ...p] = l.split(','); return { name: n.trim(), password: p.join(',').trim() || suggest(n) }; }).filter(p => p.name);
    if (people.length) add(people, () => setBulk('')); else say('Write at least one name.', true);
  };
  async function savePassword(e, p) {
    e.preventDefault();
    if (!await run({ action: 'password', id: p.id, password: reset.pw }, `New password set for ${p.name}`)) return;
    setAdded(a => [{ name: p.name, password: reset.pw.trim() }, ...a.filter(x => x.name !== p.name)]); setReset(null);
  }
  async function saveReject(e, p) {
    e.preventDefault();
    if (await run({ action: 'reject', id: p.id, reason: rej.reason.trim() }, `${p.name}'s wish rejected. They'll be asked to change it.`)) setRej(null);
  }
  async function saveCount(e) {
    e.preventDefault();
    const n = Number(new FormData(e.currentTarget).get('count'));
    if (await run({ action: 'target', target: n }, `Set to ${n} people`)) setCount(null);
  }
  function saveBudget(e) {
    e.preventDefault();
    const n = Number(new FormData(e.currentTarget).get('budget'));
    run({ action: 'budget', budget: n }, `Budget set to ${money(n)}`);
  }
  async function logout() { try { await api('/api/logout', { role: 'hr' }); setAdded([]); setCount(null); setD(null); } catch (e) { say(e.message, true); } }

  const top = <header className={s.top}><b>Involead Secret Santa · HR</b>{d && <button onClick={logout}>Log out</button>}</header>;
  if (!d) return <div className={s.page}>{top}<div className={s.in}>{err ? <><p className="err">{err}</p><button onClick={load}>Try again</button></> : d === undefined && <Loading />}</div>
    {d === null && <div className="modal" role="dialog" aria-modal="true" aria-label="HR login"><div><Login title="HR login" userLabel="Email" userType="email" url="/api/hr/login" onDone={load} /></div></div>}{toast}</div>;

  const { stage, people, budget, reports = [] } = d, open = stage === 'open', here = people.length;
  const total = open ? Math.max(d.target || 0, here) : here, missing = total - here, odd = here % 2 === 1;
  const manualId = d.manual?.id ?? (odd && here >= 3 ? people[here - 1].id : null);
  const isManual = p => p.manual || p.id === manualId;
  const wishOk = p => p.gift && p.ready && p.status !== 'rejected';
  const needWish = people; // server requires every wish, including the Manual Assignment person (HR uses it to arrange their gift)
  const ready = needWish.filter(wishOk).length, noWish = needWish.filter(p => !p.gift).length, rejected = needWish.filter(p => p.gift && p.status === 'rejected').length;
  const hasBudget = budget > 0, hasTarget = !!d.target;
  const blockers = [!hasBudget && 'Set the budget.', !hasTarget && 'Set the number of people.', here < 3 && 'Add at least 3 people.', missing > 0 && `${ppl(missing)} still to add.`,
    noWish > 0 && `${ppl(noWish)} haven't added a wish yet.`, rejected > 0 && `${ppl(rejected)} must fix a rejected wish.`].filter(Boolean);
  const canShuffle = open && !blockers.length;
  const steps = [
    ['Set budget & number of people', hasBudget && hasTarget],
    ['Add people and send logins', hasTarget && here >= 3 && !missing],
    ['Wait for wishes', here >= 3 && !noWish && !rejected],
    ['Start Secret Santa', !open],
    ['Reveal Secret Santa', stage === 'revealed'],
  ];
  const current = steps.findIndex(x => !x[1]);
  const askCount = open && (d.target === null || count);
  const confirm = (text, label, data, done) => setAsk({ text, label, go: async () => { setAsk(null); await run(data, done); } });
  const badges = p => [isManual(p) && [s.man, 'Manual Assignment'], !p.gift ? [s.none, 'No wish yet'] : p.status === 'rejected' ? [s.bad, 'Rejected'] : p.over ? [s.warn, 'Over budget'] : [s.ok, 'Wish ready']].filter(Boolean);
  const problem = p => !p.gift || p.status === 'rejected' || p.over;
  const shown = problems ? people.filter(problem) : people;
  const manualName = d.manual?.name || (manualId && people.find(p => p.id === manualId)?.name);
  const bar = (label, n, max) => <div className={s.prog}><div className="row" style={{ justifyContent: 'space-between' }}><span>{label}</span><b>{n} of {max}</b></div>
    <div className="bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={n}><i style={{ width: (max ? Math.min(n / max, 1) * 100 : 0) + '%' }} /></div></div>;

  return <div className={s.page}>{top}<main className={s.in}>
    <section className={s.card}><h1>{stage === 'revealed' ? 'Secret Santa revealed' : stage === 'drawn' ? 'Secret Santa is shuffled' : !total ? 'Set up your Secret Santa' : `${here} of ${total} people added`}</h1>
      <ol className={s.steps}>{steps.map(([t, done], i) => <li key={t} className={done ? s.done : i === current ? s.now : ''}><span>{done ? '✓' : i + 1}</span>{t}</li>)}</ol>
      <div className={s.bars}>{bar('People added', here, total)}{bar('Wishes ready', ready, needWish.length)}</div>
      <p className="soft">Budget: <b>{hasBudget ? money(budget) : 'not set'}</b></p>
      {odd && here >= 3 && manualName && <p className="notice">{open ? `${manualName} will be marked Manual Assignment and left out of the shuffle. Arrange their gift yourself.` : `${manualName} is marked Manual Assignment and was left out of the shuffle. Arrange their gift yourself.`}</p>}
      {open ? <div className="stack" style={{ gap: 10 }}><div><button className={s.big} disabled={busy || !canShuffle} onClick={() => confirm('Start Secret Santa? Names are drawn now and the people list is locked. Employees see a locked card until you reveal.', 'Start Secret Santa', { action: 'draw' }, 'Shuffled! Employees see a locked card until you reveal.')}>Start Secret Santa</button></div>
        {blockers.length ? <ul className={s.why}>{blockers.map(b => <li key={b}>{b}</li>)}</ul> : <p className="soft">Everything is ready. You can start Secret Santa.</p>}</div>
        : stage === 'drawn' ? <><p>Shuffled. Employees see a locked card until you reveal.</p>
          <div className="row"><button className={s.big} disabled={busy} onClick={() => confirm('Reveal Secret Santa? Every employee will see who they are buying for. This is permanent and cannot be undone.', 'Reveal Secret Santa', { action: 'reveal' }, 'Revealed! Employees can now see their match.')}>Reveal Secret Santa</button>
            <button className="alt" disabled={busy} onClick={() => confirm('Undo the shuffle? The people list unlocks and starting again gives everyone a new match.', 'Undo shuffle', { action: 'undo' }, 'Shuffle undone.')}>Undo shuffle</button></div></>
        : <p><b>Revealed. Assignments are final.</b></p>}
    </section>

    {open && <section className="stack"><h2>Settings</h2>
      <form className={s.budget} onSubmit={saveBudget} key={budget ?? 'none'}>
        <label>Gift budget (₹)<input name="budget" type="number" inputMode="numeric" min={1} max={1000000} step={1} defaultValue={budget || ''} required /></label>
        <button disabled={busy}>Save budget</button></form>
      <div className="row"><span>Number of people: <b>{d.target ?? 'not set'}</b></span><button className="alt" disabled={busy} onClick={() => setCount(true)}>Change number of people</button></div>
    </section>}

    {reports.length > 0 && <section className="stack"><div className="row"><h2>Reports from employees</h2><span className={`badge ${s.bad}`}>Confidential</span></div>
      <p className="soft">Only HR can see these. The person reported is never told who reported them.</p>
      <ul className={s.reports}>{reports.map(r => <li key={r.id}><div className="row"><b>{r.from}</b><span aria-label="reported">→</span><b>{r.about}</b><span className={`badge ${r.reason === 'budget' ? s.warn : s.bad}`}>{REASONS[r.reason] || r.reason}</span><small className="soft">{when(r.at)}</small></div>
        {r.text && <p>{r.text}</p>}</li>)}</ul></section>}

    {d.problem && <p className="err" role="alert">{d.problem}</p>}
    {d.matches && <section className="stack"><div className="row" style={{ justifyContent: 'space-between' }}><h2>Assignments</h2>
      <button className="alt" onClick={() => copy(d.matches.map(m => `${m.santa} -> ${m.to}`).concat(manualName ? [`${manualName}: Manual Assignment (arrange yourself)`] : []).join('\n'))}>Copy list</button></div>
      <ul className={s.match}>{d.matches.map(m => <li key={m.santa}><div><small>Santa</small><b>{m.santa}</b></div><span aria-hidden="true">→</span><div><small>Buys for</small><b>{m.to}</b></div></li>)}
        {manualName && <li className={s.manual}><div><small>Manual Assignment</small><b>{manualName}</b></div><span /><div className="soft">Not in the shuffle. Arrange their gift yourself.</div></li>}</ul></section>}

    {open && <section className="stack"><h2>Add people</h2>
      <form className={s.add} onSubmit={addOne}>
        <label>Name<input id="name" value={name} maxLength={60} required autoComplete="off" onChange={e => typeName(e.target.value)} /></label>
        <label>Password<input id="pw" value={pw} minLength={6} maxLength={100} required autoComplete="off" onChange={e => { setPw(e.target.value); setOwn(!!e.target.value); }} /></label>
        <button disabled={busy}>Add</button></form>
      <details><summary>Add many at once</summary><div className="stack"><label>One per line: name, password. Leave the password out to get one made for you.<textarea id="bulk" rows={5} value={bulk} onChange={e => setBulk(e.target.value)} /></label><div><button className="alt" disabled={busy} onClick={addMany}>Add all</button></div></div></details>
    </section>}

    {added.length > 0 && <section className={s.note}><div className="row" style={{ justifyContent: 'space-between' }}><h2>Send these logins</h2>{added.length > 1 && <button className="alt" onClick={() => copy(added.map(message).join('\n\n'))}>Copy all</button>}</div>
      <p className="soft">Copy them now. Passwords can't be shown again after you leave this page.</p>
      <ul>{added.map(p => <li key={p.name}><span><b>{p.name}</b> <code>{p.password}</code></span><button className="alt" onClick={() => copy(message(p))}>Copy message</button></li>)}</ul></section>}

    {here > 0 && <section className="stack"><div className="row" style={{ justifyContent: 'space-between' }}><h2>People & wishes</h2>
      <label className={s.check}><input type="checkbox" checked={problems} onChange={e => setProblems(e.target.checked)} />Show only problems</label></div>
      {!shown.length ? <p className="soft">No problems. Every wish looks fine.</p> : <ul className={s.list}>{shown.map(p => <li key={p.id} className={isManual(p) ? s.manual : ''}>
        <div className={s.who}><b>{p.name}</b><span className="row" style={{ gap: 6 }}>{badges(p).map(([c, t]) => <span key={t} className={`badge ${c}`}>{t}</span>)}</span></div>
        {(p.gift || p.rejectReason) && <details className={s.wish}><summary>{p.gift ? 'View wish' : 'Rejection reason'}</summary><div className="stack" style={{ gap: 10 }}>
          {p.status === 'rejected' && p.rejectReason && <p className="err">Rejected: {p.rejectReason}</p>}
          {p.gift && <GiftDetails gift={p.gift} budget={budget} />}</div></details>}
        {rej?.id === p.id ? <form className={s.inline} onSubmit={e => saveReject(e, p)}>
          <input aria-label={'Reason for rejecting ' + p.name + "'s wish"} placeholder="Reason, e.g. over budget" value={rej.reason} maxLength={300} required autoFocus onChange={e => setRej({ id: p.id, reason: e.target.value })} />
          <button disabled={busy || !rej.reason.trim()}>Reject wish</button><button type="button" className="alt" onClick={() => setRej(null)}>Cancel</button></form>
        : reset?.id === p.id ? <form className={s.inline} onSubmit={e => savePassword(e, p)}>
          <input aria-label={'New password for ' + p.name} value={reset.pw} minLength={6} maxLength={100} required autoFocus onChange={e => setReset({ id: p.id, pw: e.target.value })} /><button disabled={busy}>Save</button><button type="button" className="alt" onClick={() => setReset(null)}>Cancel</button></form>
        : <div className="row">{p.gift && p.status !== 'rejected' && <button className="alt" disabled={busy} onClick={() => { setReset(null); setRej({ id: p.id, reason: p.over ? 'Over budget' : '' }); }}>Reject</button>}
          <button className="alt" onClick={() => { setRej(null); setReset({ id: p.id, pw: suggest(p.name) }); }}>New password</button>
          {open && <button className="alt" disabled={busy} aria-label={'Remove ' + p.name} onClick={() => confirm(`Remove ${p.name} and their wish?`, 'Remove', { action: 'remove', id: p.id }, `${p.name} removed`)}>Remove</button>}</div>}
      </li>)}</ul>}</section>}
  </main>
    {askCount && <div className="modal" role="dialog" aria-modal="true" aria-label="Number of people"><form className="stack" onSubmit={saveCount}>
      <h2>How many people do you want to onboard?</h2>
      <label>Number of people<input id="count" name="count" type="number" inputMode="numeric" min={Math.max(3, here)} max={1000} step={1} defaultValue={total || ''} required autoFocus /></label>
      <p className="soft">Include yourself if you're playing. You can change this later.</p>
      <div className="row"><button disabled={busy}>Continue</button>{d.target !== null && <button type="button" className="alt" onClick={() => setCount(null)}>Cancel</button>}</div></form></div>}
    {ask && <div className="modal" role="dialog" aria-modal="true" aria-label={ask.label}><div className="stack"><p>{ask.text}</p><div className="row"><button autoFocus onClick={ask.go}>{ask.label}</button><button className="alt" onClick={() => setAsk(null)}>Cancel</button></div></div></div>}
    {toast}</div>;
}
