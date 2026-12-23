import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { Glyph, IS_SHIM, SampleBadge, clock, usd } from '../../shared/lib.jsx';
import { useProjects } from './Gate.jsx';

// The guided demo (src/demo.js). One press makes a SAMPLE ticket, attaches the Done gate and asks Jira to close the ticket.
// The refusal shown is Jira's own answer to that request. Counting the missing cost moves it again, and the last press
// deletes the ticket and takes the gate off.
const AUTO = IS_SHIM && window.location.hash === '#demo'; // the landing page links straight to the refusal
export default function Demo({ d, refresh }) {
  const { projects, projectKey, setProjectKey, gone } = useProjects(true);
  const [demo, setDemo] = useState(null); // the last answer about the ticket: {issueKey, reportedUsd, verifiedUsd, gapUsd, ...}
  const [answers, setAnswers] = useState([]); // what Jira said, oldest first
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [shared, setShared] = useState(false);
  const [removed, setRemoved] = useState(null);

  // After a reload the ticket is still there: pick it up from the ledger.
  const row = (d.ledgers || []).find((x) => x.issueKey === d.sample?.demoIssueKey);
  const now = demo || (row && { issueKey: row.issueKey, reportedUsd: row.gapUsd > 0 ? row.verified.usd - row.gapUsd : row.spentUsd, verifiedUsd: row.verified?.usd, gapUsd: row.gapUsd });

  const run = async (name, fn) => {
    setBusy(name);
    setError(null);
    try { await fn(); await refresh?.(); } catch (e) { setError(String(e?.message || e)); }
    setBusy(null);
  };
  const ask = async (name, payload) => {
    const out = await invoke(name, payload);
    if (!out?.ok) { setShared(out?.shared !== undefined); throw new Error(out?.reason || 'That did not work.'); }
    return out;
  };
  const move = async (issueKey) => {
    const out = await ask('moveDemo', { issueKey });
    setDemo(out);
    setAnswers((a) => [...a, out.jira]);
  };
  const start = (allowShared = false) => run('start', async () => {
    setRemoved(null);
    setAnswers([]);
    const made = await ask('startDemo', { projectKey, allowShared });
    setShared(false);
    setDemo(made);
    await move(made.issueKey);
  });
  const count = () => run('count', async () => {
    await ask('confirmForIssue', { issueKey: now.issueKey, amountUsd: now.gapUsd, note: 'Guided demo: counted the cost the provider billed' });
    await move(now.issueKey);
  });
  const end = () => run('end', async () => {
    const out = await ask('endDemo', { issueKey: now.issueKey });
    setDemo(null);
    setAnswers([]);
    setRemoved(`${out.issueKey} is deleted${out.gateRemoved ? ' and the Done gate is off again' : '. The Done gate was there before the demo, so it stays'}.`);
  });

  const auto = useRef(AUTO);
  useEffect(() => { if (auto.current && projectKey && !now) { auto.current = false; start(); } }, [projectKey]);

  if (gone && !now) return null; // this backend has no Jira to ask
  return (
    <section className="card demo" aria-label="Guided demo">
      <div className="card-h"><h2>{now ? `Jira’s answer on ${now.issueKey}` : 'Watch Jira refuse a ticket whose agent under-reported'}</h2><SampleBadge /></div>
      {!now && (
        <>
          <p className="muted">One click makes a SAMPLE ticket, puts the Done gate on its workflow and asks Jira to close it. The agent said {usd(0.01)}. The provider billed {usd(4.5)}.
            {IS_SHIM ? ' Here the page stands in for Jira.' : ' Until you remove the demo, other tickets of that type need a spend receipt at Done too. Needs a Jira admin.'}</p>
          <div className="keys">
            {projects?.length > 1 && (
              <label className="pick"><span className="sr">Project</span>
                <select value={projectKey || ''} disabled={!!busy} onChange={(e) => setProjectKey(e.target.value)}>{projects.map((p) => <option key={p.key} value={p.key}>{p.key} {p.name}</option>)}</select>
              </label>
            )}
            <button type="button" className="btn primary" disabled={!!busy || !projectKey} onClick={() => start()}>{busy === 'start' ? 'Asking Jira to close it' : 'Run the demo'}</button>
            {shared && <button type="button" className="btn" disabled={!!busy} onClick={() => start(true)}>Use the shared workflow anyway</button>}
          </div>
        </>
      )}
      {now && (
        <>
          <dl className="versus num">
            <div><dt>{now.gapUsd > 0 ? 'Agent reported' : 'Reported and counted'}</dt><dd>{usd(now.reportedUsd)}</dd></div>
            <div><dt>Provider billed</dt><dd>{usd(now.verifiedUsd)}</dd></div>
            <div className={now.gapUsd > 0 ? 'stop' : 'go'}><dt>Not accounted for</dt><dd>{usd(now.gapUsd)}</dd></div>
          </dl>
          <ol className="said" role="log" aria-label="What Jira answered">
            {answers.map((a) => (
              <li key={a.at} className={a.moved ? 'go' : 'stop'}>
                <Glyph name={a.moved ? 'check' : 'lock'} size={20} />
                <div>
                  <p><b>{a.moved ? `Moved to ${a.to}` : `Refused to move to ${a.to}`}</b> <span className="muted num">{IS_SHIM ? 'demo page' : `Jira, HTTP ${a.status}`}, {clock(a.at)}</span></p>
                  {a.message && <p>{a.message}</p>}
                </div>
              </li>
            ))}
          </ol>
          <div className="keys">
            {now.gapUsd > 0
              ? <button type="button" className="btn primary" disabled={!!busy} onClick={count}>{busy === 'count' ? 'Counting it' : `Count the ${usd(now.gapUsd)} and move it again`}</button>
              : !answers.at(-1)?.moved && <button type="button" className="btn primary" disabled={!!busy} onClick={() => run('move', () => move(now.issueKey))}>Move it to Done</button>}
            {now.gapUsd > 0 && !answers.length && <button type="button" className="btn" disabled={!!busy} onClick={() => run('move', () => move(now.issueKey))}>Ask Jira to close it</button>}
            <button type="button" className="btn" disabled={!!busy} onClick={end}>{busy === 'end' ? 'Removing' : 'Remove the demo'}</button>
          </div>
        </>
      )}
      {removed && <p role="status">{removed}</p>}
      {error && <p className="err" role="alert">{error}</p>}
    </section>
  );
}
