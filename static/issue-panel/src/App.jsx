import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { Chip, Meter, ConnectBlocks, ShimBanner, KIND, LABEL, usd, when, Num, BurnCurve } from '../../shared/lib.jsx';

function eventLine(e) {
  const amt = e.kind === 'spend' ? e.deltaUsd : e.amountUsd;
  return { amt: amt == null ? '' : `${e.kind === 'spend' ? '+' : ''}${usd(amt)}`, label: KIND[e.kind] || e.kind };
}

export default function App() {
  const [l, setL] = useState(null);
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [flash, setFlash] = useState(false);
  const [budget, setBudget] = useState('');
  const edited = useRef(false);

  const load = useCallback(async () => {
    try {
      const d = await invoke('getLedger');
      if (d?.ok === false) throw new Error(d.reason || 'No issue in context');
      setL(d); setErr(null); if (!edited.current) setBudget(String(d.budgetUsd));
    } catch (e) { setErr(String(e?.message || e)); }
  }, []);
  useEffect(() => { load(); invoke('getConnectInfo').then(setInfo).catch(() => setInfo(null)); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);

  const approve = async (r) => {
    const before = { verdict: l.verdict, budgetUsd: l.budgetUsd };
    setBusy(true); setMsg(null);
    try {
      const out = await invoke('approve', { id: r.id });
      if (!out?.ok) setMsg({ bad: true, text: out?.reason || 'Approval failed' });
      else {
        setFlash(true); setTimeout(() => setFlash(false), 900);
        setMsg({ move: { from: before.verdict, to: out.verdict }, text: `Approved +${usd(r.amountUsd)}: budget ${usd(before.budgetUsd)} to ${usd(out.budgetUsd)}.${out.verdict === 'over' ? ' Still over budget: Done stays blocked.' : out.doneGate==='attached'?' Done gate is attached and budget now allows Done.':' Budget raised. Done gate: not attached yet — attach validator in workflow.'}` });
      }
      await load();
    } catch (e) { setMsg({ bad: true, text: String(e?.message || e) }); }
    setBusy(false);
  };
  const saveBudget = async () => {
    const v = Number(budget);
    if (String(budget).trim() === '' || !Number.isFinite(v) || v < 0) { setMsg({ bad: true, text: 'Budget must be a number of at least 0.' }); return; }
    setBusy(true); setMsg(null);
    try {
      const out = await invoke('setBudget', { budgetUsd: v });
      if (out?.ok === false) setMsg({ bad: true, text: out.reason });
      else { edited.current = false; setMsg({ text: `Budget set to ${usd(v)}.` }); }
      await load();
    } catch (e) { setMsg({ bad: true, text: String(e?.message || e) }); }
    setBusy(false);
  };

  if (err && !l) return <div className="card"><ShimBanner /><div className="b err">Burnrate could not load</div><div className="note">{err}</div></div>;
  if (!l) return <div className="card" aria-busy="true"><ShimBanner /><div className="skel" style={{ width: '40%' }} /><div className="skel" /><div className="skel" style={{ width: '70%' }} /></div>;

  const pending = (l.increaseRequests || []).filter((r) => r.status === 'pending');
  const events = [...(l.events || [])].reverse().slice(0, 10);
  const noSignal = !(l.events || []).length && !l.spentUsd && !l.reservedUsd;

  return (
    <div className={`card${flash ? ' flash' : ''}`}>
      <ShimBanner />
      <div className="head">
        <div className="t"><span>AI budget</span><span className="mono muted">{l.issueKey}</span></div>
        <Chip verdict={l.verdict} />
      </div>
      <Meter {...l} />
      {l.verdict === 'over' && <div className="alert" role="alert">{l.doneGate==='attached'?'Done is blocked: spend is over budget. A human must approve an increase.':'Over budget. Done gate: not attached yet — an admin must attach the Burnrate validator to Done.'}</div>}
      {l.verdict === 'at-risk' && <div className="note">Reservations plus spend exceed the budget. Spend so far is still within it.</div>}
      {msg && (
        <div className={`alert${msg.bad ? '' : ' ok'}`} role="status">
          {msg.move && <div className="verdict-move" aria-label={`Verdict changed from ${LABEL[msg.move.from]} to ${LABEL[msg.move.to]}`}><Chip verdict={msg.move.from} /><span aria-hidden="true">to</span><Chip verdict={msg.move.to} /></div>}
          {msg.text}
        </div>
      )}

      {(l.events || []).some((e) => e.kind === 'spend') && (
        <div className="block">
          <h3>Spend over time</h3>
          <BurnCurve events={l.events} budgetUsd={l.budgetUsd} totalSpentUsd={l.spentUsd} height={110} />
        </div>
      )}

      {pending.length > 0 && (
        <div className="block">
          <h3>Agent requests an increase</h3>
          {pending.map((r, i) => (
            <div className="req" key={r.id}>
              <div><span className="b num">+<Num value={r.amountUsd} fmt={usd} /></span> <span className="muted">from {r.who || 'agent'} · {when(r.at)}</span></div>
              {r.reason && <div className="why">&ldquo;{r.reason}&rdquo;</div>}
              <div><button type="button" className={`btn${i === 0 ? ' primary' : ''}`} disabled={busy} onClick={() => approve(r)}>Approve +{usd(r.amountUsd)}</button></div>
            </div>
          ))}
        </div>
      )}

      <div className="block">
        <h3>Set budget</h3>
        <div className="field">
          <span className="pre">$</span>
          <input inputMode="decimal" aria-label="Budget in USD" value={budget} onChange={(e) => { edited.current = true; setBudget(e.target.value); }} onKeyDown={(e) => e.key === 'Enter' && saveBudget()} />
          <button type="button" className="btn" disabled={busy} onClick={saveBudget}>Set</button>
        </div>
      </div>

      <div className="block">
        <h3>Recent activity</h3>
        {events.length === 0 ? (
          <div className="callout">No Claude Code spend has reached this ticket yet. Open Connect Claude Code below, set the variables, then run <span className="mono">claude</span>. Real cost per request appears here.</div>
        ) : (
          <ul className="ev">
            {events.map((e, i) => { const { amt, label } = eventLine(e); const ref = e.requestId || e.id; return (
              <li key={`${e.at}-${i}`} style={{ '--i': Math.min(i, 10) }}>
                <span><span className="b">{label}</span> <span className="muted">{when(e.at)}</span></span>
                <span className="b num">{amt}</span>
                <span className="sub">{[e.model, e.who, e.kind === 'spend' && e.deltaTokens ? `${e.deltaTokens.toLocaleString('en-US')} tokens` : null].filter(Boolean).join(' · ')}{ref ? <>{e.model || e.who ? ' · ' : ''}<span className="mono">{ref}</span></> : null}</span>
              </li>); })}
          </ul>
        )}
      </div>

      <details className="connect" open={noSignal}>
        <summary>Connect Claude Code</summary>
        <div><ConnectBlocks issueKey={l.issueKey} info={info} /></div>
      </details>
    </div>
  );
}
