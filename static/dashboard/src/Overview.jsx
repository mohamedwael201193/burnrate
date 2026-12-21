import React, { useState } from 'react';
import { Fuse, Glyph, KIND, KIND_GLYPH, Ruler, SampleBadge, Seismo, Slip, Stage, clock, slipRows, sourceTag } from '../../shared/lib.jsx';
import { useMedia } from '../../shared/motion.jsx';
import { byUse, decisions, focalKey, headline, KeyLink, waiting } from './data.jsx';
import { DecisionDock } from './Queue.jsx';
import Wall from './Wall.jsx';

const OTHERS = 4;

export default function Overview({ d, at, stale, goSetup, goIssues, refresh }) {
  const [receipt, setReceipt] = useState(null); // resolver answer of the last approval
  const [rejected, setRejected] = useState(null);
  const phone = useMedia('(max-width: 899px)');
  const E = d.events || [];
  const rows = byUse(d.ledgers);
  const tag = sourceTag(at, stale);

  const [sample, setSample] = useState(false);
  if (!rows.length) {
    return (
      <Stage tag={tag} className="empty">
        <h1>No fuse is lit</h1>
        <p className="muted">Set a budget on an issue, then connect Claude Code.</p>
        <div><Ruler /><Fuse budgetUsd={0} spentUsd={0} size="focal" /></div>
        <p className="muted">Budget set, then reserved by the agent, then real spend, then the Done gate, then a person approves.</p>
        <p>
          <button type="button" className="btn primary" onClick={goSetup}>Connect Claude Code</button>{' '}
          <button type="button" className="btn" aria-expanded={sample} onClick={() => setSample(!sample)}>
            {sample ? 'Hide sample' : 'Load sample'}
          </button>
        </p>
        {sample && <SamplePreview />}
      </Stage>
    );
  }

  const items = waiting(rows, E, d);
  const key = receipt?.issueKey ?? focalKey(rows, items);
  const focal = rows.find((x) => x.issueKey === key) || rows[0];
  const lanes = [focal, ...rows.filter((x) => x !== focal).slice(0, OTHERS)];
  const own = items.find((i) => i.issueKey === focal.issueKey);
  const asks = own?.asks || [];
  const [title, sub] = headline(rows, focal, asks.length);
  const elsewhere = items.reduce((s, i) => s + i.count, 0) - (asks.length ? 1 : 0);
  const unattached = focal.verdict === 'over' && focal.doneGate !== 'attached' && asks.length > 0;
  const capped = (d.projects || []).filter((p) => p.alert80 || p.overCap);
  const pendingIds = new Set(items.flatMap((i) => i.asks.map((a) => a.id)));
  const log = decisions(E, pendingIds);

  let dock = null;
  if (receipt) {
    dock = (
      <div className="receipt">
        <Slip title="Increase approved" rows={slipRows(receipt)} partial={receipt.partial} />
        <div className="slip-foot"><button type="button" className="link" onClick={() => setReceipt(null)}>Dismiss receipt</button></div>
      </div>
    );
  } else if (asks.length) {
    dock = (
      <DecisionDock
        key={asks[0].id}
        issueKey={focal.issueKey}
        request={asks[0]}
        refresh={refresh}
        onApproved={(out) => { setRejected(null); setReceipt(out); }}
        onRejected={setRejected}
        more={elsewhere > 0 && <button type="button" className="link" onClick={() => goIssues()}>{elsewhere} more waiting</button>}
      />
    );
  }

  return (
    <>
      <Stage tag={tag} beam={focal.verdict === 'over' && !receipt} className="overview">
        <header className="stage-head">
          <h1>{title}</h1>
          <p className="muted">{sub}</p>
        </header>
        <Wall rows={lanes} onOpen={goIssues} after={phone ? dock : null} />
        {!phone && dock}
        {(rejected || unattached || capped.length > 0 || rows.length > lanes.length) && (
          <div className="stage-foot">
            {rejected && <p role="status">{rejected}</p>}
            {unattached && <p className="muted">Done gate not attached yet. An admin must attach the Burnrate validator to Done.</p>}
            {capped.length > 0 && (
              <p>
                Project cap {capped.some((p) => p.overCap) ? 'passed' : 'past 80%'} on {capped.map((p) => p.projectKey).join(', ')}.{' '}
                <button type="button" className="link" onClick={goSetup}>Open Setup</button>
              </p>
            )}
            {rows.length > lanes.length && <button type="button" className="link" onClick={() => goIssues()}>All {rows.length} issues</button>}
          </div>
        )}
      </Stage>

      <div className="bench">
        <section>
          <h2>Every request</h2>
          <Seismo events={E} ledgers={d.ledgers} height={120} />
        </section>
        <section>
          <h2>Decisions</h2>
          {!log.length && <p className="muted">No reservation or approval yet.</p>}
          <ul className="log">
            {log.map((e, i) => (
              <li key={`${e.at}-${i}`}>
                <span className="num muted">{clock(e.at)}</span>
                <Glyph name={KIND_GLYPH[e.kind]} size={16} />
                <span>{KIND[e.kind] || e.kind} on <KeyLink k={e.issueKey} /></span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}


// One-click labelled sample for a cold install: the same three-issue scenario
// scripts/seed-sample.mjs seeds ($2.00/$2.37/+$1.00 over, $5.00/$1.84 within,
// $1.00/$0.62 within), rendered locally. Preview only — nothing is written to
// Jira or the ledger; seeding real issues stays an explicit admin script run.
const SAMPLE_ROWS = [
  { issueKey: 'BURN-1', title: 'Sample: over budget, +$1.00 increase pending', budgetUsd: 2, spentUsd: 2.37, reservedUsd: 0, verdict: 'over', sampleSpendUsd: 2.37, hasSampleSpend: true },
  { issueKey: 'BURN-2', title: 'Sample: within budget', budgetUsd: 5, spentUsd: 1.84, reservedUsd: 0, verdict: 'within', sampleSpendUsd: 1.84, hasSampleSpend: true },
  { issueKey: 'BURN-3', title: 'Sample: within budget', budgetUsd: 1, spentUsd: 0.62, reservedUsd: 0, verdict: 'within', sampleSpendUsd: 0.62, hasSampleSpend: true },
];
function SamplePreview() {
  return (
    <div>
      <p><SampleBadge amount={4.83} /> <span className="muted">Sample preview — not recorded spend, nothing written. Expected: BURN-1 over its $2.00 budget at $2.37 with a +$1.00 request pending; BURN-2 $1.84 of $5.00; BURN-3 $0.62 of $1.00. To seed these numbers onto real issues, an admin runs scripts/seed-sample.mjs.</span></p>
      <Wall rows={SAMPLE_ROWS} onOpen={() => {}} />
    </div>
  );
}
