import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { ConnectBlocks, CopyBlock, Fuse, Glyph, IS_SHIM, Logo, Ruler, ShimBanner, Stage, clock, when } from '../../shared/lib.jsx';
import Overview from './Overview.jsx';
import Issues from './Issues.jsx';
import Activity from './Activity.jsx';
import { Caps } from './Insights.jsx';
import { SampleControls } from './Sample.jsx';

const TABS = ['Overview', 'Issues', 'Activity', 'Setup'];
const [OVERVIEW, ISSUES, ACTIVITY, SETUP] = TABS.map((_, i) => i);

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
  // A wall lane lands on that issue in Issues, not out in Jira.
  const goIssues = (key) => {
    if (key) setSelected(key);
    go(ISSUES);
  };
  const common = { d, at, stale: !!err };

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="brand"><Logo size={28} /><span>Burnrate+</span></div>
          <Tabs tab={tab} go={go} />
          <Status err={err} hasData={!!d} at={at} />
        </div>
      </header>
      <main className="main">
        <ShimBanner />
        {err && d && (
          <p className="failed" role="alert">Burnrate could not refresh: {err} <button type="button" className="link" onClick={load}>Retry</button></p>
        )}
        {err && !d && (
          <Stage>
            <div role="alert"><h1>Burnrate could not load</h1><p className="muted">{err}</p></div>
            <p><button className="btn primary" type="button" onClick={load}>Retry</button></p>
          </Stage>
        )}
        {!d && !err && <Skeleton />}
        <div className="view" role="tabpanel" id="pn" aria-labelledby={`t${tab}`} key={tab} hidden={!d}>
          {d && tab === OVERVIEW && <Overview {...common} goSetup={() => go(SETUP)} goIssues={goIssues} refresh={load} />}
          {d && tab === ISSUES && <Issues {...common} selected={selected} select={setSelected} refresh={load} />}
          {d && tab === ACTIVITY && <Activity {...common} />}
          {d && tab === SETUP && <Setup d={d} refresh={load} />}
        </div>
      </main>
    </>
  );
}

// Text tabs with one ember line that slides under the active one.
function Tabs({ tab, go }) {
  const list = useRef(null);
  const ink = useRef(null);
  useLayoutEffect(() => {
    const place = () => {
      const b = list.current?.querySelectorAll('[role="tab"]')[tab];
      if (b && ink.current) ink.current.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [tab]);
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    let next = step ? (tab + step + TABS.length) % TABS.length : null;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = TABS.length - 1;
    if (next == null) return;
    e.preventDefault();
    go(next);
    list.current?.querySelectorAll('[role="tab"]')[next]?.focus();
  };
  return (
    <div className="nav" role="tablist" aria-label="Burnrate views" ref={list} onKeyDown={onKey}>
      {TABS.map((name, i) => (
        <button key={name} type="button" role="tab" id={`t${i}`} aria-selected={tab === i} aria-controls="pn" tabIndex={tab === i ? 0 : -1} onClick={() => go(i)}>
          {name}
        </button>
      ))}
      <span className="ink" ref={ink} aria-hidden="true" />
    </div>
  );
}

// "Live" is only claimed for a real Forge backend; the dev harness says "Updated".
function Status({ err, hasData, at }) {
  let text = 'Connecting';
  if (err) text = hasData ? 'Showing last data' : 'Backend error';
  else if (at) text = `${IS_SHIM ? 'Updated' : 'Live · updated'} ${clock(at)}`;
  return <div className={`status num${err ? ' err' : ''}`} title={at ? when(at) : undefined}>{text}</div>;
}

function Setup({ d, refresh }) {
  const spent = (d.events || []).some((e) => e.kind === 'spend' && !e.sample);
  const gate = d.ledgers.some((x) => x.doneGate === 'attached');
  const gateLast = d.ledgers.map((x) => x.gateLastSeenAt || x.gateSeenAt).filter(Boolean).sort().at(-1);
  return (
    <>
      <header className="page-head">
        <h1>Connect Claude Code</h1>
        <p>
          Judge path, no terminal admin work: generate the install secret here, connect Claude Code (telemetry, MCP and the
          PreToolUse hook), or seed the labelled sample in one click first: both checks refuse, a person approves, both pass. Set the issue key per
          terminal session (<span className="mono">burnrate.issue</span>) and every real API request lands on that ticket as spend.
        </p>
      </header>
      <div className="setup">
        <ol className="path">
          <Step n="1" title="Install secret" done={Boolean(d.secret?.configured)}>
            <SecretControls d={d} refresh={refresh} />
          </Step>
          <Step n="2" title="Connect Claude Code + hook">
            <ConnectBlocks issueKey="PROJ-123" info={d.connect} />
          </Step>
          <Step n="3" title="Try the labelled sample" done={Boolean(d.sample?.seededIssueKeys?.length)}>
            <SampleControls d={d} refresh={refresh} />
          </Step>
          <Step n="4" title="First spend seen" done={spent}>
            <p className="muted">{spent ? 'A real spend event has reached this site.' : 'Ticks when the first real spend event arrives.'}</p>
          </Step>
          <Step n="5" title="Gate attached" done={gate}>
            <p className="muted">{gate ? `The Burnrate validator on Done last ran ${when(gateLast)}.` : 'Ticks when the Burnrate validator on Done has run at least once. An admin attaches the Burnrate validator to the Done transition in workflow settings.'}</p>
          </Step>
        </ol>
        <IsoGate />
      </div>
      <Caps d={d} refresh={refresh} />
    </>
  );
}


// Per-install secret, generated in-app. Plaintext lives only in KVS secret
// storage (encrypted at rest); webtriggers check its hash. Reveal/rotate are
// site-admin only — the backend refuses everyone else, verbatim below.
function SecretControls({ d, refresh }) {
  const [status, setStatus] = useState(d.secret || null);
  const [value, setValue] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const run = async (name, fn) => {
    setBusy(name);
    setMsg(null);
    try {
      const out = await fn();
      if (out?.ok === false) throw new Error(out.reason || 'The backend refused that.');
      if (out?.secret) setValue(out.secret);
      if (out?.note) setMsg(out.note);
      const fresh = await invoke('getSecretStatus').catch(() => null);
      if (fresh?.ok) setStatus(fresh);
      await refresh?.();
    } catch (e) {
      setMsg(String(e?.message || e));
    }
    setBusy(null);
  };
  const st = status || {};
  return (
    <div>
      <p className="muted">
        {st.inAppConfigured
          ? `An in-app secret is configured${st.rotatedAt ? ` (rotated ${when(st.rotatedAt)})` : ''}. Reveal it to paste into Claude Code, or rotate to revoke the old value everywhere.`
          : st.envConfigured
            ? 'A legacy BURNRATE_SECRET Forge variable is set and accepted. Generate an in-app secret to manage it here instead; rotating the in-app secret does not revoke the variable — delete the variable to fully rotate.'
            : 'No secret yet, so telemetry and the fallback MCP endpoint fail closed. Generate one here — no Forge variable or terminal needed.'}
        {st.envConfigured && st.inAppConfigured ? ' The legacy BURNRATE_SECRET variable is also still accepted; delete it to fully rotate.' : ''}
        {!st.isAdmin && ' Reveal and rotate need a site admin.'}
      </p>
      <p>
        {!st.inAppConfigured && (
          <button type="button" className="btn primary" disabled={!!busy} onClick={() => run('generate', () => invoke('rotateInstallSecret'))}>
            {busy === 'generate' ? 'Generating…' : 'Generate install secret'}
          </button>
        )}{' '}
        {st.inAppConfigured && !value && (
          <button type="button" className="btn" disabled={!!busy} onClick={() => run('reveal', () => invoke('revealInstallSecret'))}>
            {busy === 'reveal' ? 'Revealing…' : 'Reveal secret'}
          </button>
        )}{' '}
        {st.inAppConfigured && (
          <button type="button" className="btn" disabled={!!busy} onClick={() => run('rotate', () => invoke('rotateInstallSecret'))}>
            {busy === 'rotate' ? 'Rotating…' : 'Rotate secret'}
          </button>
        )}{' '}
        {value && (
          <button type="button" className="btn" onClick={() => setValue(null)}>Hide secret</button>
        )}
      </p>
      {value && <CopyBlock title="Install secret (admin only — keep out of git)" text={value} label="Burnrate install secret" />}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}

function Step({ n, title, done, children }) {
  return (
    <li className={done ? 'done' : ''}>
      <span className="path-n">{done ? <Glyph name="check" size={16} /> : n}</span>
      <div>
        <h2>{title}{done && <span className="sr">, done</span>}</h2>
        {children}
      </div>
    </li>
  );
}

// Decorative isometric gate. Never placed next to a flat fuse.
function IsoGate() {
  return (
    <svg className="iso" viewBox="0 0 240 200" aria-hidden="true">
      <path className="iso-slab" d="M20 140 120 190 220 140 120 90z" />
      <path className="iso-side" d="M20 140v10l100 50 100-50v-10l-100 50z" />
      <path className="iso-fuse" d="M45 152 118 116" />
      <path className="iso-post" d="M100 108V48l8-4v60zM164 140V80l8-4v60zM100 48l64 32M108 44l64 32" />
      <path className="iso-bar" d="M116 58v58M132 66v58M148 74v58M108 76l56 28M108 98l56 28" />
      <circle className="iso-glow" cx="118" cy="116" r="14" />
      <circle className="iso-ember" cx="118" cy="116" r="6" />
    </svg>
  );
}

// Same geometry as Overview: a stage at final height with hollow fuses. No digits.
function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading budgets">
      <Stage className="overview">
        <header className="stage-head"><h1>Loading budgets</h1></header>
        <div className="wall">
          <div className="lane ruler-lane"><span /><Ruler /><span /></div>
          <ul>
            {['focal', 'row', 'row'].map((s, i) => (
              <li key={i} className={`lane${i ? '' : ' focal'}`}><span /><span className="lane-field"><Fuse loading size={s} /></span><span /></li>
            ))}
          </ul>
        </div>
      </Stage>
    </div>
  );
}
