import React, { useState } from 'react';
import { invoke, router } from '@forge/bridge';
import facts from 'virtual:burnrate-facts';
import { ConnectBlocks, CopyBlock, Glyph, Listbox, usd, when } from '../../shared/lib.jsx';
import { Head, Pills } from './Ui.jsx';
import { go, href } from './router.js';
import { SITE } from './web.js';
import { Caps, normalizeCaps } from './Insights.jsx';
import { SampleControls } from './Sample.jsx';
import { GateControls, useProjects } from './Gate.jsx';
import ProviderKey from './Provider.jsx';
import './setup.css';

const TABS = [['connect', 'Connect'], ['tools', 'Tools & prices'], ['policy', 'Policy'], ['caps', 'Caps & provider'], ['files', 'Downloads']].map(([id, label]) => ({ id, label }));
const PANEL = { connect: Connect, tools: Tools, policy: SiteRules, caps: Money, files: Downloads };

export default function Setup({ d, sub, refresh }) {
  const tab = TABS.some((t) => t.id === sub) ? sub : 'connect';
  const Panel = PANEL[tab];
  return (
    <>
      <Head title="Setup & MCP">An admin does three things once: make an agent secret, enable the tools, and attach the gate to Done.</Head>
      <Pills items={TABS} value={tab} label="Setup" onChange={(id) => go('setup', id === 'connect' ? null : id)} />
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab).label}><Panel d={d} refresh={refresh} /></div>
    </>
  );
}

// Five steps: the list on the left, the open one beside it. A tick comes only from what the site holds.
function Connect({ d, refresh }) {
  const spent = (d.events || []).some((e) => e.kind === 'spend' && !e.sample);
  const gate = (d.ledgers || []).some((x) => x.doneGate === 'attached');
  const gateLast = (d.ledgers || []).map((x) => x.gateLastSeenAt || x.gateSeenAt).filter(Boolean).sort().at(-1);
  const seeded = Boolean(d.sample?.seededIssueKeys?.length);
  const steps = [
    { title: 'Agent secret', done: Boolean(d.secret?.configured), state: d.secret?.configured ? 'Made' : 'Not made yet' },
    { title: 'Connect Claude Code + hook', state: 'On your machine' },
    { title: 'Try the labelled sample', done: seeded, state: seeded ? 'Seeded' : 'Not seeded' },
    { title: 'First spend seen', done: spent, state: spent ? 'Seen' : 'None yet' },
    { title: 'Gate attached', done: gate, state: gate ? 'Has run' : 'Not run yet' },
  ];
  const [open, setOpen] = useState(() => Math.max(0, steps.findIndex((s) => !s.done)));
  const step = steps[open];
  return (
    <div className="stepper">
      <ol>
        {steps.map((s, i) => (
          <li key={s.title}>
            <button type="button" className={s.done ? 'done' : ''} aria-current={i === open ? 'step' : undefined} onClick={() => setOpen(i)}>
              <i aria-hidden="true">{s.done ? <Glyph name="check" size={18} /> : i + 1}</i>
              <b>{s.title}<span className="sr">{s.done ? ', done' : ''}</span></b>
              <span>{s.state}</span>
            </button>
          </li>
        ))}
      </ol>
      <section className="card" aria-label={step.title} key={open}>
        <h2>{step.title}</h2>
        {open === 0 && <SecretControls d={d} refresh={refresh} />}
        {open === 1 && <ConnectBlocks issueKey="PROJ-123" info={d.connect} pickIssue />}
        {open === 2 && <SampleControls d={d} refresh={refresh} />}
        {open === 3 && (
          <>
            <p className="muted">{spent ? 'A real spend event has reached this site.' : 'Ticks when the first real spend event arrives.'}</p>
            <p><a className="key" href={href('activity')}>Open the activity feed</a></p>
          </>
        )}
        {open === 4 && (
          <>
            <p className="muted">{gate ? `The Burnrate validator on Done last ran ${when(gateLast)}.` : 'Ticks when the gate has run at least once.'}</p>
            <GateControls />
            <p><a className="key" href={href('gates')}>See Jira refuse a ticket first</a></p>
          </>
        )}
      </section>
    </div>
  );
}

// The six tools as the code declares them (src/mcp.js), and the gate's price table.
const money = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
function Tools() {
  const [at, setAt] = useState(facts.tools[0].name);
  const [find, setFind] = useState('');
  const tool = facts.tools.find((t) => t.name === at);
  const prices = facts.prices.filter((p) => p.model.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div className="toolbox">
      <section className="card" aria-label="MCP tools">
        <h2>Six tools for the agent</h2>
        <div className="toolkeys">
          {facts.tools.map((t) => (
            <button key={t.name} type="button" className="btn toolkey" aria-pressed={t.name === at} onClick={() => setAt(t.name)}>
              <b className="mono">{t.name}</b>
              <span>{t.title}</span>
              <small className={t.reads ? 'reads' : 'writes'}>{t.reads ? 'Reads' : 'Writes'}</small>
            </button>
          ))}
        </div>
        <div className="tooldoc" aria-live="polite">
          <p>{tool.description}</p>
          <p className="muted">Arguments: {tool.args.map((a, i) => <React.Fragment key={a}>{i > 0 && ', '}<span className="mono">{a}</span>{!tool.required.includes(a) && ' (optional)'}</React.Fragment>)}</p>
        </div>
        <p><b>No approve tool exists. Only a person can raise a budget.</b></p>
      </section>
      <section className="card" aria-label="Price table">
        <h2>Prices per million tokens</h2>
        <p className="muted">The gate’s built-in table, read 23 December 2026. <span className="mono">BURNRATE_PRICES</span> overrides it.</p>
        <input type="search" className="find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search models" aria-label="Search models" spellCheck="false" />
        <div className="prices" tabIndex={0} role="region" aria-label="Prices in USD">
          <table>
            <thead><tr><th scope="col">Model</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Cache read</th></tr></thead>
            <tbody>
              {prices.map((p) => <tr key={p.model}><th scope="row" className="mono">{p.model}</th><td className="num">{money(p.in)}</td><td className="num">{money(p.out)}</td><td className="num">{money(p.read)}</td></tr>)}
              {!prices.length && <tr><td colSpan="4" className="muted">No model in the table matches “{find}”.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// The site settings (src/settings.js). The first choice of each rule is what the app does with no setting made, except spend
// tickets: a new install requires them, and one from before tickets keeps them optional until an admin decides. A site admin changes them; the backend refuses everyone else.
const RULES = [
  {
    key: 'tickets', title: 'Spend tickets', value: (s) => (s.ticketsRequired ? 'required' : 'optional'),
    choices: [
      ['required', 'Required', 'Cost from a session with no ticket is held for a person to confirm, not counted as spend.'],
      ['optional', 'Optional', 'Cost counts as spend even when the session holds no ticket.'],
    ],
  },
  {
    key: 'doneProof', title: 'Which issues need a spend receipt at Done', value: (s) => s.doneProof,
    choices: [
      ['agent-touched', 'Where AI work was planned or done', 'A budget, a reservation, a request, reported or billed cost, or a stop makes an issue need one. Work only people did closes freely. On an issue with none of these, an agent that never contacted Burnrate goes unnoticed.'],
      ['every-issue', 'Every issue', 'Strict: an agent that left no trace is still caught. On work no agent touched, a project admin confirms 0 once.'],
    ],
  },
  {
    key: 'selfConfirm', title: 'Who may confirm what an agent spent', value: (s) => s.selfConfirm || 'refuse',
    choices: [
      ['refuse', 'Another project admin', 'A project admin confirms, but not the account the agent worked under. A site needs two admins for this.'],
      ['allow', 'Single-user mode', 'A project admin may also confirm the cost of an agent that worked under their own account. The record says so each time.'],
    ],
  },
  {
    key: 'maxPointUsd', title: 'The most one request may cost', value: (s) => s.maxPointUsd || 10000,
    choices: [10000, 1000, 100].map((n) => [n, `$${n.toLocaleString('en-US')}`, `A report of more than $${n.toLocaleString('en-US')} for one request is not counted. Done on that issue then waits for a person.`]),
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
    <section className="card policy" aria-busy={busy}>
      <div className="card-h"><h2>Rules for this site</h2></div>
      <p className="always"><Glyph name="lock" size={20} /><span><b>Done stays closed when Burnrate cannot check.</b> No setting turns that off.</span></p>
      {s === undefined && <p className="muted">This backend has no site settings.</p>}
      {s === null && <p className="muted">The site settings could not be read. Reload to try again.</p>}
      {s && (
        <div className="rules">
          {RULES.map((rule) => {
            const current = rule.value(s);
            const [, label, consequence] = rule.choices.find(([v]) => v === current) || rule.choices[0];
            return (
              <div key={rule.key} className="rule">
                <h3>{rule.title}</h3>
                {admin
                  ? <Pills kind="filter" label={rule.title} value={current} items={rule.choices.map(([id, name]) => ({ id, label: name }))} onChange={(v) => !busy && v !== current && choose(rule.key, v)} />
                  : <p><b>{label}</b></p>}
                <p className="muted">{consequence}</p>
              </div>
            );
          })}
        </div>
      )}
      {s && !admin && <p className="muted small">Only a site admin can change these.</p>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </section>
  );
}

// One agent secret per Jira project (src/secret.js). Only a site admin can make, reveal, replace or remove one; the backend
// refuses everyone else.
function SecretControls({ d, refresh }) {
  const { projects } = useProjects(true);
  const [status, setStatus] = useState(d.secret || {});
  const [picked, setPicked] = useState(null);
  const [value, setValue] = useState(null); // {projectKey, secret} while shown
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const made = status.projects || [];
  const keys = [...new Set([...made.map((p) => p.projectKey), ...(projects || []).map((p) => p.key)])];
  const projectKey = picked || keys[0] || '';
  const row = made.find((p) => p.projectKey === projectKey);
  const run = async (name) => {
    setBusy(name);
    setMsg(null);
    setValue(null);
    try {
      const out = await invoke(name, { projectKey });
      if (out?.ok === false) throw new Error(out.reason || 'The backend refused that.');
      if (out?.secret) setValue(out);
      setMsg(out?.note || null);
      setStatus(out);
      await refresh?.();
    } catch (e) {
      setMsg(String(e?.message || e));
    }
    setBusy(null);
  };
  if (!status.isAdmin) {
    return <p className="muted">{status.configured ? 'This site has agent secrets. ' : 'No agent secret yet, so no cost can be reported. '}A site admin makes one per project here.</p>;
  }
  return (
    <div className="stackish">
      <p className="muted">
        An agent&apos;s machine sends this secret with its cost reports. It opens one project and nothing outside it.
        {made.length > 0 && <> Made for {made.map((p) => p.projectKey).join(', ')}.</>}
      </p>
      <div className="keys">
        {keys.length ? (
          <Listbox label="Project the secret is for" value={projectKey} options={keys.map((k) => ({ value: k, label: k }))} disabled={!!busy} onChange={(k) => { setPicked(k); setValue(null); setMsg(null); }} />
        ) : <label className="key-field"><span className="sr">Project the secret is for</span><input value={projectKey} disabled={!!busy} placeholder="Project key" spellCheck="false" autoComplete="off" onChange={(e) => setPicked(e.target.value.trim().toUpperCase())} /></label>}
        {!row && <button type="button" className="btn primary" disabled={!!busy || !projectKey} onClick={() => run('rotateInstallSecret')}>{busy ? 'Making it' : `Make a secret${projectKey ? ` for ${projectKey}` : ''}`}</button>}
        {row && !value && <button type="button" className="btn" disabled={!!busy} onClick={() => run('revealInstallSecret')}>Reveal</button>}
        {value && <button type="button" className="btn" onClick={() => setValue(null)}>Hide</button>}
        {row && <button type="button" className="btn" disabled={!!busy} onClick={() => run('rotateInstallSecret')}>Replace</button>}
        {row && <button type="button" className="btn" disabled={!!busy} onClick={() => run('removeInstallSecret')}>Remove</button>}
      </div>
      {row && <p className="muted small">{row.rotatedAt ? `Replaced ${when(row.rotatedAt)}.` : `Made ${when(row.createdAt)}.`} Replacing or removing it stops every machine that uses the old one.</p>}
      {value && <CopyBlock title={`Agent secret for ${value.projectKey}. Keep it out of git`} text={value.secret} label="Burnrate agent secret" />}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}

// Project caps and the provider's signing key, side by side.
function Money({ d, refresh }) {
  return (
    <div className="moneyrow">
      {normalizeCaps(d).length
        ? <Caps d={d} refresh={refresh} />
        : <section className="card"><h2>Project caps</h2><p className="muted">No project is on the meter yet. A cap can be set once an issue has a budget or spend.</p></section>}
      {d.provider === undefined
        ? <section className="card"><h2>Provider receipts</h2><p className="muted">The sample keeps no signing key. In Jira, a project admin makes one here and the provider’s receipts are checked against it.</p></section>
        : <ProviderKey d={d} refresh={refresh} />}
    </div>
  );
}

const FILES = [
  ['burnrate-setup.mjs', 'Connects one project folder to one issue: the hook, the gate and the cost reporting. Then it checks that they answer.'],
  ['burnrate-hook.mjs', 'The hook Claude Code runs before every tool call. It denies the call when the issue has no money left.'],
  ['burnrate-gate.mjs', 'Prices each model request before it is sent, and holds it back when the issue cannot pay for it.'],
  ['provider-receipt.mjs', 'Runs beside your gateway. Signs what was billed per issue, so under-reported cost is caught.'],
  ['v4-live.json', 'Call log of app v4 on the development install: transitions and Jira’s answers.'],
  ['provider-live.json', 'Call log of signed provider receipts on the development install.'],
];
const PAGES = [['privacy.html', 'Privacy'], ['support.html', 'Support']];
// In Jira the frame may not navigate away, so the link is opened by the bridge.
const open = (url) => (e) => { e.preventDefault(); router.open(url); };

function Downloads() {
  return (
    <section className="card files">
      <h2>Files from the public site</h2>
      <ul>
        {FILES.map(([name, what]) => (
          <li key={name}>
            <b className="mono">{name}</b>
            <span>{what}</span>
            <a className="btn small" href={SITE + name} onClick={open(SITE + name)} target="_blank" rel="noreferrer" aria-label={`Open ${name}`}>Open</a>
          </li>
        ))}
      </ul>
      <p className="keys">
        {PAGES.map(([file, name]) => <a key={file} className="key" href={SITE + file} onClick={open(SITE + file)} target="_blank" rel="noreferrer">{name}</a>)}
      </p>
    </section>
  );
}
