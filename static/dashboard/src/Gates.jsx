import React, { useState } from 'react';
import facts from 'virtual:burnrate-facts';
import { Display, Listbox, Meter, Scale, SampleBadge, usd } from '../../shared/lib.jsx';
import { emptyLedger, reserve, summary } from '../../../src/budget.js';
import { Head, Pills } from './Ui.jsx';
import { go } from './router.js';
import GuidedDemo from './GuidedDemo.jsx';
import { SampleControls } from './Sample.jsx';
import './gates.css';

const TABS = [{ id: 'demo', label: 'Guided demo' }, { id: 'try', label: 'Try the gates' }, { id: 'reconcile', label: 'Reconciliation' }];

// Gates & Demo. `sub` 'run' is the landing page's link: the guided demo, started once.
export default function Gates({ d, sub, refresh }) {
  const tab = sub === 'try' || sub === 'reconcile' ? sub : 'demo';
  return (
    <>
      <Head title="Gates & Demo">Watch Jira refuse a ticket, try the gates on a dial, and read a recorded refusal.</Head>
      <Pills items={TABS} value={tab} label="Gates and demo" onChange={(id) => go('gates', id === 'demo' ? null : id)} />
      {/* Stays mounted, so Jira's answers are still there after a look at another tab. */}
      <div role="tabpanel" aria-label="Guided demo" hidden={tab !== 'demo'}><GuidedDemo d={d} refresh={refresh} run={sub === 'run'} /></div>
      {tab === 'try' && (
        <div className="trylab" role="tabpanel" aria-label="Try the gates">
          <Dial />
          <section className="card tryreal">
            <h2>Run the real checks on a sample ticket</h2>
            <SampleControls d={d} refresh={refresh} />
          </section>
        </div>
      )}
      {tab === 'reconcile' && <Reconcile />}
    </>
  );
}

// A sandbox: one $2.00 ticket that exists only on this screen. The rules are the product's own, from src/budget.js.
// The hook's isOver and isWindDown cannot be bundled for Forge (the file reads node:fs), so its two questions are put to
// summary(): over is the verdict, close to the limit is at-risk or alert80.
const BUDGET = 2;
const ASK = 0.5;
function Dial() {
  const [cents, setCents] = useState(120);
  const spent = cents / 100;
  const ledger = emptyLedger('BURN-1', BUDGET);
  ledger.spentUsd = spent;
  const s = summary(ledger);
  const over = s.verdict === 'over';
  const near = !over && (s.verdict === 'at-risk' || s.alert80);
  const holds = reserve(structuredClone(ledger), ASK).ok;
  const rows = [
    ['Next tool call', over ? 'Denied' : 'Allowed', over],
    ['Start a subagent', over || near ? 'Denied' : 'Allowed', over || near],
    [`Reserve $${ASK.toFixed(2)}`, holds ? 'Allowed' : 'Refused', !holds],
    ['Move to Done', over ? 'Refused' : 'Open', over],
  ];
  const money = `$${spent.toFixed(2)}`;
  return (
    <Display className="dial" aria-label="Sandbox dial">
      <div className="dial-h"><h2>Sandbox dial</h2><span className="tag sample">Sample, nothing is saved</span></div>
      <div className="dial-read">
        <p className={`dp-big num${over ? ' over' : ''}`}>{money}</p>
        <p className="dp-of">spent of a <b>${BUDGET.toFixed(2)}</b> budget</p>
      </div>
      <div>
        <div className="dial-m">
          <Meter budgetUsd={BUDGET} spentUsd={spent} verdict={s.verdict} size="lg" />
          <input
            type="range" min="0" max="260" step="1" value={cents} onChange={(e) => setCents(Number(e.target.value))}
            aria-label="Sandbox spend" aria-valuetext={`${money} of $${BUDGET.toFixed(2)}`}
          />
        </div>
        <Scale budgetUsd={BUDGET} />
      </div>
      <dl className="gatelist" aria-live="polite">
        {rows.map(([name, answer, no]) => <div key={name} className={no ? 'no' : 'yes'}><dt>{name}</dt><dd>{answer}</dd></div>)}
      </dl>
      <p className="muted small">Drag the meter, or use the arrow keys. A subagent is refused from 80% spent.</p>
    </Display>
  );
}

// What was photographed on production, typed from the screenshot (docs/readme/live-refusal.png). No call log exists for it.
const PHOTO = {
  key: 'BURN-15',
  figures: [['Agent reported', 0.01], ['Provider billed', 4.5], ['Not accounted for', 4.49]],
  message: 'Burnrate: reported $0.01 vs verified provider usage $4.50 on BURN-15. $4.49 was billed and never reported, so Done is BLOCKED (SAMPLE data). A person must count it. A project admin opens the Burnrate panel on BURN-15 and chooses Confirm spend.',
};
const RUNS = [
  { value: 'v4', label: 'BRV4-5, app v4', log: facts.logs.v4, from: 30, to: 36, file: 'v4-live.json' },
  { value: 'provider', label: 'BRLIVE-1, provider receipts', log: facts.logs.provider, from: 3, to: 10, file: 'provider-live.json' },
];
// The two logs differ in shape: an answer sits on the entry or under `out`.
const answerOf = (e) => e.jira || e.out?.jira;
const statusOf = (e) => answerOf(e)?.status ?? [e.status, e.out?.status].find((x) => typeof x === 'number');
const messageOf = (e) => answerOf(e)?.message || e.out?.body?.errorMessages?.join(' ') || null;
const resultOf = (e) => {
  const s = statusOf(e);
  if (s != null) return `HTTP ${s}`;
  if (e.status?.value?.label) return `Badge: ${e.status.value.label}`;
  if (e.out?.attached != null) return e.out.attached ? 'Gate on' : 'Gate off';
  return (e.ok ?? e.out?.ok) ? 'OK' : '';
};
const stamp = (iso) => `${iso.slice(11, 19)} UTC`;

function Reconcile() {
  const [run, setRun] = useState('v4');
  const chosen = RUNS.find((r) => r.value === run);
  const entries = chosen.log.log.filter((e) => e.n >= chosen.from && e.n <= chosen.to);
  const refusal = (list) => Math.max(0, list.findIndex((e) => statusOf(e) === 400));
  const [at, setAt] = useState(() => refusal(entries));
  const entry = entries[at] || entries[0];
  const pick = (value) => {
    const next = RUNS.find((r) => r.value === value);
    setRun(value);
    setAt(refusal(next.log.log.filter((e) => e.n >= next.from && e.n <= next.to)));
  };
  return (
    <div className="recon" role="tabpanel" aria-label="Reconciliation">
      <section className="card photo" aria-label={`Recorded refusal of ${PHOTO.key}`}>
        <div className="card-h"><h2>{PHOTO.key} on production</h2><SampleBadge /></div>
        <p className="muted">On 23 December 2026 at 01:54:33 PM the guided demo on burnrate.atlassian.net, app v4.0.0, moved {PHOTO.key} to Done.</p>
        <dl className="versus num">
          {PHOTO.figures.map(([name, v], i) => <div key={name} className={i === 2 ? 'stop' : ''}><dt>{name}</dt><dd>{usd(v)}</dd></div>)}
        </dl>
        <div className="quote stop">
          <p><b>Refused to move to Done</b> <span className="muted num">Jira, HTTP 400</span></p>
          <p>{PHOTO.message}</p>
        </div>
        <p className="muted">This is recorded as a screenshot. There is no call log for it. The ticket and both amounts are SAMPLE data.</p>
      </section>
      <section className="card logged" aria-label="Logged runs of the same demo">
        <div className="card-h">
          <h2>A logged run of the same demo</h2>
          <Listbox label="Logged run" value={run} options={RUNS.map(({ value, label }) => ({ value, label }))} onChange={pick} />
        </div>
        <p className="muted small">These ran on the development install, not on production. Entries {chosen.from} to {chosen.to} of {chosen.file}.</p>
        <ol className="entries">
          {entries.map((e, i) => (
            <li key={e.n}>
              <button type="button" aria-current={i === at ? 'step' : undefined} onClick={() => setAt(i)} className={statusOf(e) === 400 ? 'no' : ''}>
                <span className="num mono">#{e.n}</span><span className="what">{e.what}</span><span className="num mono res">{resultOf(e)}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="entry" aria-live="polite">
          <p className="entry-h"><b>Entry {entry.n}</b><span className="muted num">{stamp(entry.at)}</span><span className="num">{resultOf(entry)}</span></p>
          {messageOf(entry) ? <p>{messageOf(entry)}</p> : <p className="muted">Jira sent no message with this entry.</p>}
          <div className="keys">
            <button type="button" className="btn small" disabled={at <= 0} onClick={() => setAt(at - 1)}>Previous</button>
            <button type="button" className="btn small" disabled={at >= entries.length - 1} onClick={() => setAt(at + 1)}>Next</button>
          </div>
          <details>
            <summary>Raw entry as JSON</summary>
            <pre tabIndex={0} aria-label={`Entry ${entry.n} as JSON`}>{JSON.stringify(entry, null, 2)}</pre>
          </details>
        </div>
      </section>
    </div>
  );
}
