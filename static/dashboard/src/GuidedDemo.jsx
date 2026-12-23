import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { Display, Glyph, IS_SHIM, Listbox, SampleBadge, clock, usd } from '../../shared/lib.jsx';
import { useProjects } from './Gate.jsx';
import { href } from './router.js';
import { IS_WEB } from './web.js';

// The guided demo (src/demo.js). One press makes a SAMPLE ticket, attaches the Done gate and asks Jira to close the ticket.
// The refusal shown is Jira's own answer to that request. Counting the missing cost moves it again, and the last press
// deletes the ticket and takes the gate off. A stage is ticked only by an answer from a resolver.
const ACTS = ['Make a SAMPLE ticket', 'Attach the gate', 'Ask Jira to close it', 'Count the missing cost', 'Ask again'];
let kept = null; // {demo, answers}: Jira's words outlive a change of view

export default function GuidedDemo({ d, refresh, run: autoRun }) {
  const { projects, projectKey, setProjectKey, gone, reason } = useProjects(true);
  const [saved] = useState(() => (kept && kept.demo.issueKey === d.sample?.demoIssueKey ? kept : null));
  const [demo, setDemo] = useState(saved?.demo || null); // the last answer about the ticket: {issueKey, reportedUsd, verifiedUsd, gapUsd, ...}
  const [answers, setAnswers] = useState(saved?.answers || []); // what Jira said, oldest first
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [shared, setShared] = useState(false);
  const [removed, setRemoved] = useState(null);
  useEffect(() => { kept = demo ? { demo, answers } : null; }, [demo, answers]);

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
    setDemo((was) => ({ ...out, gateAdded: was?.gateAdded, counted: was?.counted })); // the move's answer does not repeat these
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
    const out = await ask('confirmForIssue', { issueKey: now.issueKey, amountUsd: now.gapUsd, note: 'Guided demo: counted the cost the provider billed' });
    setDemo({ ...now, reportedUsd: out.spentUsd ?? now.verifiedUsd, gapUsd: out.gapUsd ?? 0, counted: now.gapUsd });
    await move(now.issueKey);
  });
  const again = () => run('move', () => move(now.issueKey));
  const end = () => run('end', async () => {
    const out = await ask('endDemo', { issueKey: now.issueKey });
    setDemo(null);
    setAnswers([]);
    setRemoved(`${out.issueKey} is deleted${out.gateRemoved ? ' and the Done gate is off again' : '. The Done gate was there before the demo, so it stays'}.`);
  });

  // The link that says "run": the address drops the word first, so neither a reload nor coming back starts it twice.
  const ran = useRef(false);
  useEffect(() => {
    if (!autoRun) { ran.current = false; return; }
    if (ran.current || !projectKey) return;
    ran.current = true;
    window.location.replace(href('gates'));
    if (IS_WEB && !now) start();
  }, [autoRun, projectKey]);

  if (gone && !now) {
    return (
      <section className="card demo" aria-label="Guided demo">
        <h2>The guided demo cannot run here</h2>
        <p className="muted">{reason || 'This backend has no Jira to ask.'}</p>
      </section>
    );
  }

  const moved = answers.find((a) => a.moved);
  const refused = answers.find((a) => !a.moved);
  const counted = !!now && !(now.gapUsd > 0);
  const done = [!!now, !!now, !!refused, counted, !!moved];
  const working = busy === 'start' ? (now ? [2] : [0, 1, 2]) : busy === 'count' ? (counted ? [4] : [3]) : busy === 'move' ? [counted ? 4 : 2] : [];
  const next = done.indexOf(false);
  const said = [
    now?.issueKey,
    now && (demo?.gateAdded === true ? 'Added to Done' : demo?.gateAdded === false ? 'Already on Done' : 'On Done'),
    refused && (IS_SHIM ? 'Refused' : `Refused, HTTP ${refused.status}`),
    counted && (demo?.counted ? `${usd(demo.counted)} counted` : 'Counted'),
    moved && `Moved to ${moved.to}`,
  ];

  return (
    <section className="demo" aria-label="Guided demo">
      <ol className="stages">
        {ACTS.map((name, i) => (
          <li key={name} className={`${done[i] ? 'done' : ''}${working.includes(i) ? ' working' : i === next ? ' next' : ''}`} aria-current={i === next ? 'step' : undefined}>
            <i aria-hidden="true">{done[i] ? <Glyph name="check" size={18} /> : i + 1}</i>
            <b>{name}<span className="sr">{done[i] ? ', done' : ''}</span></b>
            <span>{working.includes(i) ? 'Asking' : said[i] || 'Not yet'}</span>
          </li>
        ))}
      </ol>

      <Display className="board">
        <div className="board-h">
          <h2>{now ? `Jira’s answer on ${now.issueKey}` : 'Watch Jira refuse a ticket whose agent under-reported'}</h2>
          <SampleBadge />
        </div>
        <dl className="figs num">
          <div><dt>{now && !(now.gapUsd > 0) ? 'Reported and counted' : 'Agent reported'}</dt><dd>{now ? usd(now.reportedUsd) : <span className="unlit">Not yet</span>}</dd></div>
          <div><dt>Provider billed</dt><dd>{now ? usd(now.verifiedUsd) : <span className="unlit">Not yet</span>}</dd></div>
          <div className={!now ? '' : now.gapUsd > 0 ? 'stop' : 'go'}><dt>Not accounted for</dt><dd>{now ? usd(now.gapUsd) : <span className="unlit">Not yet</span>}</dd></div>
        </dl>
        {!now && (
          <p className="muted">One click makes a SAMPLE ticket, puts the Done gate on its workflow and asks Jira to close it. The agent said {usd(0.01)}. The provider billed {usd(4.5)}.
            {IS_SHIM ? ' Here the page stands in for Jira.' : ' Until you remove the demo, other tickets of that type need a spend receipt at Done too. Needs a Jira admin.'}</p>
        )}
        <div className="keys">
          {!now && (
            <>
              <button type="button" className="btn primary big" disabled={!!busy || !projectKey} onClick={() => start()}>{busy === 'start' ? 'Asking Jira to close it' : 'Run the demo'}</button>
              {projects?.length > 1 && <Listbox label="Project" value={projectKey} options={projects.map((p) => ({ value: p.key, label: p.key, hint: p.name }))} disabled={!!busy} onChange={setProjectKey} />}
              {shared && <button type="button" className="btn" disabled={!!busy} onClick={() => start(true)}>Use the shared workflow anyway</button>}
              {!projectKey && <span className="muted">Reading projects</span>}
            </>
          )}
          {now && (
            <>
              {now.gapUsd > 0
                ? <button type="button" className="btn primary big" disabled={!!busy} onClick={count}>{busy === 'count' ? 'Counting it' : `Count the ${usd(now.gapUsd)} and move it again`}</button>
                : !answers.at(-1)?.moved && <button type="button" className="btn primary big" disabled={!!busy} onClick={again}>Move it to Done</button>}
              {now.gapUsd > 0 && !answers.length && <button type="button" className="btn" disabled={!!busy} onClick={again}>Ask Jira to close it</button>}
              <button type="button" className="btn" disabled={!!busy} onClick={end}>{busy === 'end' ? 'Removing' : 'Remove the demo'}</button>
            </>
          )}
        </div>
      </Display>

      {removed && <p className="strip" role="status">{removed}</p>}
      {error && <p className="strip bad" role="alert">{error}</p>}
      {now && (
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
          {!answers.length && <li className="none"><span /><p className="muted">No answer on screen yet. Ask Jira to close it.</p></li>}
        </ol>
      )}
    </section>
  );
}
