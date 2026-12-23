import React, { useCallback, useState } from 'react';
import { invoke } from '@forge/bridge';
import { fmtUsd } from '../../../src/budget.js';
import Meter from '../../shared/Meter.jsx';
import { useLive } from '../../shared/motion.jsx';
import { IssueLink, More, Sample, State, budgetText, time } from '../../shared/Surface.jsx';

// Jira dashboard gadget. Read-only: a person approves or confirms on the issue, where the whole record is in view.
export default function Gadget() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const load = useCallback(async () => {
    try {
      const out = await invoke('getGadget');
      if (!out?.ok) throw new Error(out?.error || 'Burnrate did not answer.');
      setD(out);
      setErr(null);
    } catch (e) { setErr(String(e?.message || e)); }
  }, []);
  useLive(load, 60000);

  if (!d) return <div className="sf" aria-busy={!err}>{err ? <p className="err" role="alert">{err}</p> : <p className="muted">Reading the meters</p>}</div>;
  return (
    <div className="sf">
      {err && <p className="err" role="alert">Could not refresh: {err}</p>}
      <section className="sf-part">
        <div className="sf-top"><h2>Spend by project</h2>{d.hasSample && <Sample />}</div>
        {!d.projects.length && <p className="muted">No AI budget or spend on any issue you can see yet.</p>}
        <ul className="sf-list">
          {d.projects.map((p) => (
            <li key={p.projectKey}>
              <b className="mono">{p.projectKey}</b>
              <span className="num">{p.capUsd === null ? `${fmtUsd(p.spentUsd)}, no cap` : `${fmtUsd(p.spentUsd)} of ${fmtUsd(p.capUsd)} cap`}</span>
              {p.capUsd !== null && <p><Meter budgetUsd={p.capUsd} spentUsd={p.spentUsd + p.heldUsd} reservedUsd={p.reservedUsd} verdict={p.overCap ? 'over' : 'within'} size="sm" /></p>}
            </li>
          ))}
        </ul>
      </section>
      <section className="sf-part">
        <h2>Done would be refused{d.blockedTotal ? ` (${d.blockedTotal})` : ''}</h2>
        {!d.blocked.length && <p className="muted">No open issue is blocked.</p>}
        <ul className="sf-list">
          {d.blocked.map((i) => (
            <li key={i.issueKey}>
              <span className="sf-name"><IssueLink issueKey={i.issueKey} /> {i.title}</span>
              <State of={i.burnrate} />
              <p className="muted num">{budgetText(i)}</p>
            </li>
          ))}
        </ul>
        <More shown={d.blocked.length} total={d.blockedTotal} />
      </section>
      <section className="sf-part">
        <h2>Waiting for approval{d.pendingTotal ? ` (${d.pendingTotal})` : ''}</h2>
        {!d.pending.length && <p className="muted">No agent is asking for more.</p>}
        <ul className="sf-list">
          {d.pending.map((r) => (
            <li key={`${r.issueKey}${r.at}${r.amountUsd}`}>
              <span className="sf-name"><IssueLink issueKey={r.issueKey} /> {r.title}</span>
              <b className="num">+{fmtUsd(r.amountUsd)}</b>
              <p className="muted">Asked {time(r.at)}</p>
            </li>
          ))}
        </ul>
        <More shown={d.pending.length} total={d.pendingTotal} />
      </section>
      <p className="muted small">Only issues you can see. Approve or confirm in the Burnrate panel on the issue.</p>
    </div>
  );
}
