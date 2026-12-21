import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { ConnectBlocks, Glyph, IS_SHIM, Logo, ShimBanner, clock, usd, when } from '../../shared/lib.jsx';
import { useMedia } from '../../shared/motion.jsx';
import Overview from './Overview.jsx';
import Issues from './Issues.jsx';
import Activity from './Activity.jsx';
import { sum } from './data.jsx';

const TABS = [
  { name: 'Overview', glyph: 'overview' },
  { name: 'Issues', glyph: 'issues' },
  { name: 'Activity', glyph: 'activity' },
  { name: 'Setup', glyph: 'setup' },
];
const [OVERVIEW, ISSUES, ACTIVITY, SETUP] = TABS.map((_, i) => i);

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

export default function App() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState(OVERVIEW);
  const [at, setAt] = useState(null);
  const [selected, setSelected] = useState(null); // issue open on the Issues tab, kept across refreshes

  const load = useCallback(async () => {
    try {
      const out = await invoke('getDashboard');
      if (out?.ok === false) throw new Error(out.error || 'Burnrate could not load');
      setD(out);
      setErr(null);
      setAt(new Date().toISOString());
    } catch (e) {
      setErr(String(e?.message || e));
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const go = (i) => {
    setTab(i);
    window.scrollTo(0, 0);
  };
  // Overview's review action lands on that issue's queue in Issues, not out in Jira.
  const goIssues = (key) => {
    if (key) setSelected(key);
    go(ISSUES);
  };

  return (
    <div className="shell">
      <aside className="rail">
        <div className="rail-in">
          <div className="brand"><Logo size={28} /><span>Burnrate+</span></div>
          <Tabs tab={tab} go={go} />
          <Status err={err} hasData={!!d} at={at} />
        </div>
      </aside>
      <main className="main">
        <ShimBanner />
        {err && <LoadError err={err} hasData={!!d} retry={load} />}
        {!d && !err && <Skeleton />}
        <div className="panel" role="tabpanel" id="pn" aria-labelledby={`t${tab}`} key={tab} hidden={!d}>
          {d && tab === OVERVIEW && (
            <Overview d={d} steps={journey(d.ledgers, d.events || [])} goSetup={() => go(SETUP)} goIssues={goIssues} refresh={load} />
          )}
          {d && tab === ISSUES && <Issues d={d} selected={selected} select={setSelected} refresh={load} />}
          {d && tab === ACTIVITY && <Activity d={d} />}
          {d && tab === SETUP && <Setup d={d} />}
        </div>
      </main>
    </div>
  );
}

// One tablist for both layouts: a rail on desktop, a bar under the brand on phones (CSS only).
function Tabs({ tab, go }) {
  const list = useRef(null);
  const bar = useMedia('(max-width: 899px)');
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    let next = step ? (tab + step + TABS.length) % TABS.length : null;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = TABS.length - 1;
    if (next == null) return;
    e.preventDefault();
    go(next);
    list.current?.querySelectorAll('[role="tab"]')[next]?.focus();
  };
  return (
    <div className="nav" role="tablist" aria-label="Burnrate views" aria-orientation={bar ? 'horizontal' : 'vertical'} ref={list} onKeyDown={onKey}>
      {TABS.map((t, i) => (
        <button
          key={t.name}
          type="button"
          role="tab"
          id={`t${i}`}
          aria-selected={tab === i}
          aria-controls="pn"
          tabIndex={tab === i ? 0 : -1}
          onClick={() => go(i)}
        >
          <Glyph name={t.glyph} />
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
}

// "Live" is only claimed for a real Forge backend; the dev harness says "Updated".
function Status({ err, hasData, at }) {
  let text = 'Connecting';
  if (err) text = hasData ? 'Backend error, showing last data' : 'Backend error';
  else if (at) text = `${IS_SHIM ? 'Updated' : 'Live · updated'} ${clock(at)}`;
  return (
    <div className="status num" title={at ? when(at) : undefined}>
      <span className={`status-dot${err ? ' off' : IS_SHIM || !at ? ' still' : ''}`} />
      <span className="status-t">{text}</span>
    </div>
  );
}

function LoadError({ err, hasData, retry }) {
  return (
    <section className="failed" role="alert">
      <h2>{hasData ? 'Burnrate could not refresh' : 'Burnrate could not load'}</h2>
      <p>{err}</p>
      <button className="btn" type="button" onClick={retry}>Retry</button>
    </section>
  );
}

function Setup({ d }) {
  return (
    <div className="setup">
      <header className="page-head">
        <h1>Connect Claude Code</h1>
        <p>
          Set the issue key per terminal session (<span className="mono">burnrate.issue</span>). Every real API request then lands on that
          ticket as spend. No sample data is ever generated.
        </p>
      </header>
      <ConnectBlocks issueKey="PROJ-123" info={d.connect} />
    </div>
  );
}

// Same geometry as Overview: statement, three board rows, two columns.
function Skeleton() {
  const bar = (width, height) => <div className="skel" style={{ width, height }} />;
  return (
    <div className="loading" aria-busy="true" aria-label="Loading budgets">
      {bar('min(560px, 90%)', 44)}
      {bar('min(280px, 60%)', 16)}
      <div className="loading-rows">
        {[0, 1, 2].map((i) => <div key={i}>{bar('70%', 16)}{bar('100%', 10)}{bar('60%', 16)}</div>)}
      </div>
      <div className="loading-cols">{bar('100%', 220)}{bar('100%', 120)}</div>
    </div>
  );
}
