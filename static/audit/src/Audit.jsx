import React, { useCallback, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import { fmtUsd } from '../../../src/budget.js';
import { useLive } from '../../shared/motion.jsx';
import { IssueLink, More, Sample, State, budgetText, time } from '../../shared/Surface.jsx';

// Confluence macro. Read-only, and read again on every view: the page stores the project key, never a figure.
export default function Audit() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const load = useCallback(async () => {
    try {
      const { extension } = await view.getContext();
      const { projectKey, sprint } = extension?.config || {};
      const out = await invoke('getAudit', { projectKey, sprint });
      if (!out?.ok) throw new Error(out?.error || 'Burnrate did not answer.');
      setD(out);
      setErr(null);
    } catch (e) { setErr(String(e?.message || e)); }
  }, []);
  useLive(load, 120000);

  if (!d) return <div className="sf" aria-busy={!err}>{err ? <p role="alert">{err}</p> : <p className="muted">Reading the ledger</p>}</div>;
  const t = d.totals;
  return (
    <div className="sf">
      {err && <p className="err" role="alert">Could not refresh: {err}</p>}
      <div className="sf-top">
        <h2>AI budget audit: {d.projectKey}{d.sprint ? `, ${d.sprint}` : ''}</h2>
        <span className="muted">{d.hasSample && <Sample />} Read {time(d.at)}</span>
      </div>
      <p>
        <b className="num">{fmtUsd(t.spentUsd)}</b> spent of {fmtUsd(t.budgetUsd)} budgeted on {t.issues} {t.issues === 1 ? 'issue' : 'issues'}
        {t.capUsd !== null && <>, against a project cap of {fmtUsd(t.capUsd)}</>}
        {t.heldUsd > 0 && <>, with {fmtUsd(t.heldUsd)} on hold</>}.
        {' '}{t.waiting ? `${t.waiting} open ${t.waiting === 1 ? 'issue' : 'issues'} could not move to Done now.` : 'No open issue is blocked.'}
      </p>
      <section className="sf-part">
        <h2>Spend</h2>
        <div className="sf-scroll" tabIndex={0} role="region" aria-label="Spend by issue">
          <table>
            <thead><tr><th>Issue</th><th>Title</th><th>Jira status</th><th className="r">Spent</th><th>Burnrate at Done</th></tr></thead>
            <tbody>
              {d.issues.map((i) => (
                <tr key={i.issueKey}><td><IssueLink issueKey={i.issueKey} /></td><td>{i.title}</td><td>{i.status}</td><td className="r num">{budgetText(i)}</td><td><State of={i.burnrate} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {!d.issues.length && <p className="muted">No issue you can see here has a Burnrate record.</p>}
        <More shown={d.issues.length} total={d.issuesTotal} />
      </section>
      <section className="sf-part">
        <h2>Decisions</h2>
        <div className="sf-scroll" tabIndex={0} role="region" aria-label="Requests, approvals and confirmations">
          <table>
            <thead><tr><th>When</th><th>Issue</th><th>What</th></tr></thead>
            <tbody>
              {d.log.map((e, i) => <tr key={`${e.at}${e.issueKey}${i}`}><td className="num">{time(e.at)}</td><td><IssueLink issueKey={e.issueKey} /></td><td>{e.text}{e.sample ? ' (sample)' : ''}</td></tr>)}
            </tbody>
          </table>
        </div>
        {!d.log.length && <p className="muted">No budget has been set, asked for or approved yet.</p>}
        <More shown={d.log.length} total={d.logTotal} />
      </section>
      <p className="muted small">You see only the issues Jira lets you see, so another reader’s totals can differ. Each issue keeps its latest 200 events.</p>
    </div>
  );
}
