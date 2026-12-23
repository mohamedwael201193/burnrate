import React, { useCallback, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { ConnectBlocks, CopyBlock, Display, Glyph, IS_SHIM, Logo, Meter, ShimBanner, clock, when } from '../../shared/lib.jsx';
import { useLive, useMedia } from '../../shared/motion.jsx';
import Overview from './Overview.jsx';
import Issues from './Issues.jsx';
import Activity from './Activity.jsx';
import { Caps } from './Insights.jsx';
import { SampleControls } from './Sample.jsx';
import { GateControls } from './Gate.jsx';
import ProviderKey from './Provider.jsx';

const TABS = [['Overview', 'overview'], ['Issues', 'issues'], ['Activity', 'activity'], ['Setup', 'setup']];
const [OVERVIEW, ISSUES, ACTIVITY, SETUP] = TABS.map((_, i) => i);

export default function App() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState(OVERVIEW);
  const [seen, setSeen] = useState([OVERVIEW]); // a visited tab stays mounted, so going back is instant
  const [at, setAt] = useState(null);
  const [selected, setSelected] = useState(null); // issue open on the Issues tab, kept across refreshes

  const seq = useRef(0); // only the newest answer may paint
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const out = await invoke('getDashboard');
      if (n !== seq.current) return;
      if (out?.ok === false) throw new Error(out.error || 'Burnrate could not load');
      setD(out);
      setErr(null);
      setAt(new Date().toISOString());
    } catch (e) {
      if (n === seq.current) setErr(String(e?.message || e));
    }
  }, []);
  useLive(load, 30000);

  const go = (i) => {
    setTab(i);
    setSeen((s) => (s.includes(i) ? s : [...s, i]));
    window.scrollTo(0, 0);
  };
  const goIssues = (key) => {
    if (key) setSelected(key);
    go(ISSUES);
  };
  const waitingCount = (d?.ledgers || []).reduce((n, x) => n + (x.pendingIncreases || 0), 0);
  const view = (i) => {
    if (i === OVERVIEW) return <Overview d={d} goSetup={() => go(SETUP)} goIssues={goIssues} refresh={load} />;
    if (i === ISSUES) return <Issues d={d} selected={selected} select={setSelected} refresh={load} />;
    if (i === ACTIVITY) return <Activity d={d} />;
    return <Setup d={d} refresh={load} />;
  };

  return (
    <div className="shell">
      <header className="rail">
        <div className="brand"><Logo size={32} /><span>Burnrate+</span></div>
        <Tabs tab={tab} go={go} waiting={waitingCount} />
        <Status err={err} hasData={!!d} at={at} />
      </header>
      <main className="main">
        <ShimBanner />
        {err && d && (
          <p className="strip bad" role="alert"><span>Burnrate could not refresh: {err}</span><button type="button" className="link" onClick={load}>Retry</button></p>
        )}
        {err && !d && (
          <Display>
            <div role="alert"><p className="dp-big none">Burnrate could not load</p><p className="muted">{err}</p></div>
            <p><button className="btn primary" type="button" onClick={load}>Retry</button></p>
          </Display>
        )}
        {!d && !err && <Skeleton />}
        {d && TABS.map(([name], i) => seen.includes(i) && (
          <div key={name} className="view" role="tabpanel" id={`p${i}`} aria-labelledby={`t${i}`} hidden={tab !== i}>{view(i)}</div>
        ))}
      </main>
    </div>
  );
}

// One tab list. Down the rail on a wide frame, along the top on a narrow one.
function Tabs({ tab, go, waiting }) {
  const wide = useMedia('(min-width: 1000px)');
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    let next = step ? (tab + step + TABS.length) % TABS.length : null;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = TABS.length - 1;
    if (next == null) return;
    e.preventDefault();
    go(next);
    document.getElementById(`t${next}`)?.focus();
  };
  return (
    <div className="nav" role="tablist" aria-label="Burnrate views" aria-orientation={wide ? 'vertical' : 'horizontal'} onKeyDown={onKey} style={{ '--tab': tab }}>
      <span className="nav-ink" aria-hidden="true" />
      {TABS.map(([name, icon], i) => (
        <button key={name} type="button" role="tab" id={`t${i}`} aria-label={name} aria-selected={tab === i} aria-controls={`p${i}`} tabIndex={tab === i ? 0 : -1} onClick={() => go(i)}>
          <Glyph name={icon} size={20} /><span>{name}</span>
          {i === ISSUES && waiting > 0 && <i className="nav-n num" title={`${waiting} waiting for a person`}>{waiting}</i>}
        </button>
      ))}
    </div>
  );
}

// "Live" is only claimed for a real Forge backend; the dev harness says "Updated".
function Status({ err, hasData, at }) {
  let text = 'Connecting';
  if (err) text = hasData ? 'Showing last data' : 'Backend error';
  else if (at) text = `${IS_SHIM ? 'Updated' : 'Live, updated'} ${clock(at)}`;
  return <p className={`status num${err ? ' bad' : at ? ' on' : ''}`} title={at ? when(at) : undefined}>{text}</p>;
}

function Setup({ d, refresh }) {
  const spent = (d.events || []).some((e) => e.kind === 'spend' && !e.sample);
  const gate = d.ledgers.some((x) => x.doneGate === 'attached');
  const gateLast = d.ledgers.map((x) => x.gateLastSeenAt || x.gateSeenAt).filter(Boolean).sort().at(-1);
  return (
    <>
      <header className="page-head">
        <h1>Put this site on the meter</h1>
        <p>
          Five steps. An admin does three things once: generate the install secret (step 1), press Enable tools in Atlassian
          Administration (step 2), attach the gate to Done (step 5). To see Jira refuse a ticket first, run the demo on Overview.
        </p>
      </header>
      <ol className="path">
        <Step n="1" title="Install secret" done={Boolean(d.secret?.configured)}>
          <SecretControls d={d} refresh={refresh} />
        </Step>
        <Step n="2" title="Connect Claude Code + hook">
          <ConnectBlocks issueKey="PROJ-123" info={d.connect} pickIssue />
        </Step>
        <Step n="3" title="Try the labelled sample" done={Boolean(d.sample?.seededIssueKeys?.length)}>
          <SampleControls d={d} refresh={refresh} />
        </Step>
        <Step n="4" title="First spend seen" done={spent}>
          <p className="muted">{spent ? 'A real spend event has reached this site.' : 'Ticks when the first real spend event arrives.'}</p>
        </Step>
        <Step n="5" title="Gate attached" done={gate}>
          <p className="muted">{gate ? `The Burnrate validator on Done last ran ${when(gateLast)}.` : 'Ticks when the gate has run at least once.'}</p>
          <GateControls />
        </Step>
      </ol>
      <ProviderKey d={d} refresh={refresh} />
      <SiteRules d={d} refresh={refresh} />
      <Caps d={d} refresh={refresh} />
    </>
  );
}

// The site settings (src/settings.js). A site admin changes them; the backend refuses everyone else.
const RULES = [
  {
    key: 'tickets', title: 'Spend tickets', value: (s) => (s.ticketsRequired ? 'required' : 'optional'),
    choices: [
      ['required', 'Required', 'Cost from a session with no ticket is held for a person to confirm, not counted as spend.'],
      ['optional', 'Optional', 'Cost counts as spend even when the session holds no ticket.'],
    ],
  },
  {
    key: 'doneOnError', title: 'If Burnrate cannot check a budget at Done', value: (s) => s.doneOnError,
    choices: [
      ['block', 'Block it', 'Nothing moves to Done until Burnrate can check it again.'],
      ['allow', 'Let it through', 'An outage does not stop work closing, so an issue can close unchecked.'],
    ],
  },
  {
    key: 'doneProof', title: 'Which issues need a spend receipt at Done', value: (s) => s.doneProof,
    choices: [
      ['every-issue', 'Every issue', 'An agent that left no trace is still caught. On work no agent touched, a person confirms 0 once.'],
      ['agent-work', 'Only where an agent worked', 'Issues with no reservation, cost or stop close freely. An agent that never contacted Burnrate goes unnoticed.'],
    ],
  },
  {
    key: 'spendProof', title: 'Whose word counts for the cost', value: (s) => s.spendProof || 'reported',
    choices: [
      ['reported', 'Reported, checked where a receipt exists', 'Done is refused where the provider billed more than was reported. Without a provider receipt, the reported cost stands.'],
      ['provider', 'Only the provider’s', 'Strict: Done also waits for a signed provider receipt newer than the agent’s last work. Needs the provider key above.'],
    ],
  },
];
function SiteRules({ d, refresh }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const s = d.settings;
  if (s === undefined) return null; // this backend has no settings
  const admin = d.secret?.isAdmin === true;
  const choose = async (key, value) => {
    setBusy(true);
    setMsg(null);
    try {
      const out = await invoke('setSiteSettings', { [key]: value });
      if (out?.ok === false) throw new Error(out.reason || 'The backend refused that.');
      await refresh?.();
    } catch (e) {
      setMsg(String(e?.message || e));
    }
    setBusy(false);
  };
  return (
    <section className="card">
      <div className="card-h"><h2>Rules for this site</h2></div>
      {!s && <p className="muted">The site settings could not be read. Reload to try again.</p>}
      {s && RULES.map((rule) => {
        const current = rule.value(s);
        const [, label, consequence] = rule.choices.find(([v]) => v === current) || rule.choices[0];
        return (
          <div key={rule.key} className="rule">
            <h3>{rule.title}</h3>
            {admin ? (
              <div className="filters" role="group" aria-label={rule.title}>
                {rule.choices.map(([v, name]) => (
                  <button key={v} type="button" className="filter" aria-pressed={v === current} disabled={busy} onClick={() => v !== current && choose(rule.key, v)}>{name}</button>
                ))}
              </div>
            ) : <p><b>{label}</b></p>}
            <p className="muted">{consequence}</p>
          </div>
        );
      })}
      {s && !admin && <p className="muted small">Only a site admin can change these.</p>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </section>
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
    <div className="stackish">
      <p className="muted">
        {st.inAppConfigured
          ? `An in-app secret is configured${st.rotatedAt ? ` (rotated ${when(st.rotatedAt)})` : ''}. Reveal it to paste into Claude Code, or rotate to revoke the old value everywhere.`
          : st.envConfigured
            ? 'A legacy BURNRATE_SECRET Forge variable is set and accepted. Generate an in-app secret to manage it here instead; rotating the in-app secret does not revoke the variable — delete the variable to fully rotate.'
            : 'No secret yet, so telemetry and the fallback MCP endpoint fail closed. Generate one here — no Forge variable or terminal needed.'}
        {st.envConfigured && st.inAppConfigured ? ' The legacy BURNRATE_SECRET variable is also still accepted; delete it to fully rotate.' : ''}
        {!st.isAdmin && ' Reveal and rotate need a site admin.'}
      </p>
      <p className="keys">
        {!st.inAppConfigured && (
          <button type="button" className="btn primary" disabled={!!busy} onClick={() => run('generate', () => invoke('rotateInstallSecret'))}>
            {busy === 'generate' ? 'Generating' : 'Generate install secret'}
          </button>
        )}
        {st.inAppConfigured && !value && (
          <button type="button" className="btn" disabled={!!busy} onClick={() => run('reveal', () => invoke('revealInstallSecret'))}>
            {busy === 'reveal' ? 'Revealing' : 'Reveal secret'}
          </button>
        )}
        {st.inAppConfigured && (
          <button type="button" className="btn" disabled={!!busy} onClick={() => run('rotate', () => invoke('rotateInstallSecret'))}>
            {busy === 'rotate' ? 'Rotating' : 'Rotate secret'}
          </button>
        )}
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
      <span className="path-n">{done ? <Glyph name="check" size={18} /> : n}</span>
      <div className="card">
        <h2>{title}{done && <span className="sr">, done</span>}</h2>
        {children}
      </div>
    </li>
  );
}

// Same geometry as Overview: a dark display with an unlit meter. No digits.
function Skeleton() {
  return (
    <div className="view" aria-busy="true" aria-label="Loading budgets">
      <header className="page-head"><h1>Reading the meters</h1><p>Loading every budget you can browse.</p></header>
      <div className="duo">
        <Display><div className="ghost tall" /><div className="dp-meter"><Meter loading size="lg" /></div><div className="ghost" /></Display>
        <section className="card"><div className="ghost tall" /><div className="ghost" /><div className="ghost" /></section>
      </div>
    </div>
  );
}
