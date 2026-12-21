import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { invoke, router } from '@forge/bridge';
import { Chip, Strip, Meter, ConnectBlocks, ShimBanner, IS_SHIM, KIND, usd, when, Num, BurnCurve } from '../../shared/lib.jsx';
import { useMounted } from '../../shared/motion.jsx';

const TABS = ['Overview', 'Issues', 'Activity', 'Setup'];
const RANK = { over: 0, 'at-risk': 1, within: 2 };
const sum = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
const open = (key) => (e) => { e.preventDefault(); try { router.open(`/browse/${key}`); } catch { /* dev */ } };
const Key = ({ k }) => <a className="key" href={`/browse/${k}`} onClick={open(k)}>{k}</a>;

function Skeleton() {
  return <div className="stack" aria-busy="true"><div className="skel" style={{ height: 28, width: '30%' }} /><div className="skel" style={{ height: 90 }} /><div className="skel" style={{ height: 220 }} /></div>;
}

// Journey (DIGEST 5.10): derived ONLY from the visible ledgers and their events. Each step: done | now | todo.
export function journey(L, E) {
  const over = L.filter((x) => x.verdict === 'over');
  const pend = sum(L, 'pendingIncreases');
  const spent = sum(L, 'spentUsd');
  const reserved = E.some((e) => e.kind === 'reserve') || sum(L, 'reservedUsd') > 0;
  const approved = E.some((e) => e.kind === 'approve');
  const s = [
    { t: 'Budget set', done: L.length > 0, d: L.length ? `${L.length} issue${L.length > 1 ? 's' : ''} with a budget` : 'No issue tracked yet' },
    { t: 'Reserved by agent', done: reserved, d: reserved ? `${usd(sum(L, 'reservedUsd'))} reserved now` : 'No reservation yet' },
    { t: 'Real spend', done: spent > 0, d: spent > 0 ? `${usd(spent)} from Claude Code` : 'No spend reported' },
    { t: 'Done gate', done: spent > 0 && over.length === 0, d: over.length ? `${over.length} issue${over.length > 1 ? 's' : ''} blocked` : spent > 0 ? 'No issue blocked' : 'Nothing to gate yet' },
    { t: 'Human approval', done: approved && pend === 0, d: pend ? `${pend} request${pend > 1 ? 's' : ''} waiting` : approved ? 'Increase approved' : 'No request yet' },
  ];
  // "Now" = the gate while something is over budget or an approval is pending, else the first unfinished step.
  let now = pend ? 4 : over.length ? 3 : s.findIndex((x) => !x.done);
  if (now < 0) now = -1;
  return s.map((x, i) => ({ ...x, state: i === now ? 'now' : x.done ? 'done' : 'todo' }));
}
const STATE = { done: 'Done', now: 'Now', todo: 'Not yet' };
function Journey({ steps }) {
  const go = useMounted();
  const now = steps.findIndex((x) => x.state === 'now');
  const frac = (now >= 0 ? now : steps.filter((x) => x.done).length) / steps.length;
  return (
    <ol className="journey" aria-label="Budget journey" style={{ '--f': go ? frac : 0 }}>
      {steps.map((x, i) => (
        <li key={x.t} className={x.state} aria-current={x.state === 'now' ? 'step' : undefined}>
          <span className="idx mono">{i + 1}</span>
          <span className="b">{x.t}</span>
          <span className="st">{STATE[x.state]}</span>
          <span className="d num">{x.d}</span>
        </li>
      ))}
    </ol>
  );
}

function Overview({ d, goSetup }) {
  const L = d.ledgers;
  const budget = sum(L, 'budgetUsd'), spent = sum(L, 'spentUsd'), reserved = sum(L, 'reservedUsd');
  const over = L.filter((x) => x.verdict === 'over'), risk = L.filter((x) => x.verdict === 'at-risk');
  const pend = sum(L, 'pendingIncreases');
  const v = over.length ? 'over' : risk.length ? 'at-risk' : 'within';
  const target = L.find((x) => x.pendingIncreases > 0);
  const steps = journey(L, d.events || []);
  return (<>
    <section className="box">
      <div className="boxhead">
        <h2>Where this stands</h2>
        {target ? <button type="button" className="btn primary" onClick={open(target.issueKey)}>Review request on {target.issueKey}</button>
          : !L.length ? <button type="button" className="btn primary" onClick={goSetup}>Connect Claude Code</button> : null}
      </div>
      <Journey steps={steps} />
    </section>
    {L.length === 0 ? (
      <section className="box"><h2>No issue has an AI budget yet</h2>
        <div className="callout">Nothing is listed until a real Claude Code session reports spend or someone sets a budget in the Burnrate panel on an issue. Setup has the exact environment variables.</div></section>
    ) : (<>
      <div className="kpis">
        <div className="kpi"><small>Portfolio budget</small><div className="big num"><Num value={budget} fmt={usd} /></div></div>
        <div className="kpi"><small>Real spend (OpenTelemetry)</small><div className="big num"><Num value={spent} fmt={usd} /></div></div>
        <div className="kpi"><small>Reserved by agents</small><div className="big num"><Num value={reserved} fmt={usd} /></div></div>
        <div className="kpi"><small>Issues over budget</small><div className="big num" style={{ color: over.length ? 'var(--bad)' : 'var(--ok)' }}><Num value={over.length} />
          <span className="muted small"> of {L.length}</span></div></div>
      </div>
      <section className="box"><h2>Portfolio against budget</h2>
        <Meter budgetUsd={budget} spentUsd={spent} reservedUsd={reserved} remainingUsd={budget - spent - reserved} verdict={v} />
        {pend > 0 && <div className="callout">{pend} budget increase request{pend > 1 ? 's' : ''} waiting for a human on the issue panel.</div>}
      </section>
      <section className="box"><h2>Burn curve</h2>
        <p className="note">Cumulative recorded spend vs total budget ({usd(budget)} summed over the {L.length} issue{L.length > 1 ? 's' : ''} shown). Built only from spend events reported by Claude Code.</p>
        <BurnCurve events={d.events || []} budgetUsd={budget} totalSpentUsd={spent} height={170} name="Cumulative recorded spend across issues" />
      </section>
      <section className="box"><h2>Over budget, Done is blocked</h2>
        {over.length === 0 ? <div className="muted">No issue is over budget.</div> : (
          <table className="spec stackable"><thead><tr><th>Issue</th><th className="r">Budget</th><th className="r">Spent</th><th className="r">Over by</th><th className="r">Requests</th></tr></thead>
            <tbody>{over.map((x) => <tr key={x.issueKey}>
              <td data-label="Issue"><IssueCell x={x} /></td>
              <td className="r" data-label="Budget">{usd(x.budgetUsd)}</td><td className="r" data-label="Spent">{usd(x.spentUsd)}</td>
              <td className="r" data-label="Over by" style={{ color: 'var(--bad)' }}>{usd(x.spentUsd - x.budgetUsd)}</td><td className="r" data-label="Requests">{x.pendingIncreases || 0}</td></tr>)}</tbody></table>)}
      </section>
    </>)}
  </>);
}

function IssueCell({ x }) {
  return <div className="issue"><div><Key k={x.issueKey} /> {x.status && <span className="status">{x.status}</span>}</div>{x.title && <div className="ttl">{x.title}</div>}</div>;
}

function Issues({ d }) {
  const L = [...d.ledgers].sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || b.spentUsd - a.spentUsd);
  if (!L.length) return <div className="callout">No issues tracked yet. Spend appears here once Claude Code reports it (see Setup).</div>;
  return (
    <section className="box"><table className="spec stackable">
      <thead><tr><th>Issue</th><th>Verdict</th><th className="r">Budget</th><th className="r">Spent</th><th className="r">Reserved</th><th>Used</th><th>Updated</th></tr></thead>
      <tbody>{L.map((x, i) => <tr key={x.issueKey}>
        <td data-label="Issue"><IssueCell x={x} /></td>
        <td data-label="Verdict"><Chip verdict={x.verdict} /></td>
        <td className="r" data-label="Budget">{usd(x.budgetUsd)}</td><td className="r" data-label="Spent">{usd(x.spentUsd)}</td><td className="r" data-label="Reserved">{usd(x.reservedUsd)}</td>
        <td data-label="Used"><div className="mini"><Strip x={x} i={i} /></div></td>
        <td className="muted" data-label="Updated">{when(x.updatedAt)}</td></tr>)}</tbody></table></section>
  );
}

function Activity({ d }) {
  const E = d.events || [];
  const title = Object.fromEntries(d.ledgers.map((x) => [x.issueKey, x.title]));
  if (!E.length) return <div className="callout">No events yet. Spend, reservations, increase requests and approvals from real sessions are listed here, newest first.</div>;
  return (
    <section className="box"><ul className="feed">{E.map((e, i) => {
      const amt = e.kind === 'spend' ? e.deltaUsd : e.amountUsd;
      const ref = e.requestId || e.id;
      return (<li key={`${e.at}-${e.issueKey}-${i}`} style={{ '--i': Math.min(i, 12) }}>
        <span className="muted num when">{when(e.at)}</span>
        <span className={`kind ${e.kind}`}>{KIND[e.kind] || e.kind}</span>
        <span className="what"><Key k={e.issueKey} /> {title[e.issueKey] && <span className="muted">{title[e.issueKey]}</span>}<span className="sub muted">{[e.model, e.who, e.kind === 'spend' && e.deltaTokens ? `${e.deltaTokens.toLocaleString('en-US')} tokens` : null].filter(Boolean).join(' · ')}{ref && <> {e.model || e.who ? '· ' : ''}<span className="mono">{ref}</span></>}</span></span>
        <span className="b num amt">{amt == null ? '' : `${e.kind === 'spend' ? '+' : ''}${usd(amt)}`}</span></li>);
    })}</ul></section>
  );
}

function Setup({ d }) {
  return (
    <section className="box"><h2>Connect Claude Code</h2>
      <p className="muted nomargin">Set the issue key per terminal session (<span className="mono">burnrate.issue</span>). Every real API request then lands on that ticket as spend. No sample data is ever generated.</p>
      <ConnectBlocks issueKey="PROJ-123" info={d.connect} />
    </section>
  );
}

export default function App() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState(0);
  const [at, setAt] = useState(null);

  const load = useCallback(async () => {
    try {
      const out = await invoke('getDashboard');
      if (out?.ok === false) throw new Error(out.error || 'Burnrate could not load');
      setD(out); setErr(null); setAt(new Date().toISOString());
    } catch (e) { setErr(String(e?.message || e)); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const tabsRef = useRef(null);
  const [ind, setInd] = useState(null);
  useLayoutEffect(() => {
    const el = tabsRef.current; if (!el || !d) return undefined;
    const measure = () => { const b = el.querySelector('[aria-selected="true"]'); if (b) setInd({ left: b.offsetLeft, width: b.offsetWidth }); };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, [tab, !!d]);
  const onKey = (e) => { if (e.key === 'ArrowRight') setTab((tab + 1) % TABS.length); if (e.key === 'ArrowLeft') setTab((tab + TABS.length - 1) % TABS.length); };
  // "Live" is only claimed for a real Forge backend; the dev harness says "Updated".
  const status = err ? (d ? 'Backend error, showing last data' : 'Backend error') : at ? `${IS_SHIM ? 'Updated' : 'Live · updated'} ${when(at)}` : 'Connecting';

  return (
    <div className="shell"><div className="wrap">
      <ShimBanner />
      <div className="top">
        <div className="embers" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
        <div className="topt"><h1>Burnrate+ · AI spend by issue</h1><p className="sub">Budgets, real Claude Code spend and approvals across the issues you can see.</p></div>
        <span className="live"><span className={`dot${err ? ' off' : IS_SHIM ? ' still' : ''}`} />{status}</span>
      </div>
      {!d && !err && <Skeleton />}
      {err && <section className="box"><h2 className="err">{d ? 'Burnrate could not refresh' : 'Burnrate could not load'}</h2><div className="callout">{err}</div><div><button className="btn" type="button" onClick={load}>Retry</button></div></section>}
      {d && (<>
        <div className="tabs" role="tablist" onKeyDown={onKey} ref={tabsRef}>
          {ind && <span className="tabind" aria-hidden="true" style={{ left: ind.left, width: ind.width }} />}
          {TABS.map((t, i) => <button key={t} role="tab" id={`t${i}`} aria-selected={tab === i} aria-controls="pn" tabIndex={tab === i ? 0 : -1} className="tab" onClick={() => setTab(i)}>{t}</button>)}
        </div>
        <div className="panel" role="tabpanel" id="pn" aria-labelledby={`t${tab}`} key={tab}>
          {tab === 0 && <Overview d={d} goSetup={() => setTab(3)} />}
          {tab === 1 && <Issues d={d} />}
          {tab === 2 && <Activity d={d} />}
          {tab === 3 && <Setup d={d} />}
        </div>
      </>)}
    </div></div>
  );
}
