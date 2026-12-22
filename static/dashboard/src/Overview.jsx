import React, { useState } from 'react';
import { Fuse, Glyph, KIND, KIND_GLYPH, Ruler, Seismo, Slip, Stage, StopBanner, clock, slipRows, sourceTag, usd, when } from '../../shared/lib.jsx';
import { useMedia } from '../../shared/motion.jsx';
import { byUse, decisions, focalKey, headline, KeyLink, waiting } from './data.jsx';
import { DecisionDock } from './Queue.jsx';
import Wall from './Wall.jsx';
import { SampleControls } from './Sample.jsx';

const OTHERS = 4;

export default function Overview({ d, at, stale, goSetup, goIssues, refresh }) {
  const [receipt, setReceipt] = useState(null); // resolver answer of the last approval
  const [rejected, setRejected] = useState(null);
  const phone = useMedia('(max-width: 899px)');
  const E = d.events || [];
  const rows = byUse(d.ledgers);
  const tag = sourceTag(at, stale);

  if (!rows.length) {
    return (
      <Stage tag={tag} className="empty">
        <h1>No fuse is lit</h1>
        <p className="muted">Set a budget on an issue, then connect Claude Code.</p>
        <div><Ruler /><Fuse budgetUsd={0} spentUsd={0} size="focal" /></div>
        <p className="muted">Budget set, then reserved by the agent, then real spend, then the Done gate, then a person approves.</p>
        <p>
          <button type="button" className="btn primary" onClick={goSetup}>Connect Claude Code</button>
        </p>
        <SampleControls d={d} refresh={refresh} />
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
  const stopped = rows.filter((x) => x.lastStop).sort((a, b) => String(b.lastStop.at).localeCompare(String(a.lastStop.at)))[0];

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
        unblock={focal.cheapestUnblock}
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
        {stopped && <StopBanner x={stopped} issueKey={stopped.issueKey} usd={usd} when={when} />}
        {!phone && dock}
        {(rejected || unattached || capped.length > 0 || rows.length > lanes.length) && (
          <div className="stage-foot">
            {rejected && <p role="status">{rejected}</p>}
            {unattached && <p className="muted">Done gate has not run here yet: an admin adds the Burnrate validator to Done once (Setup).</p>}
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

      {(d.sample?.seededIssueKeys?.length > 0 || rows.some((x) => x.sampleSeeded)) && (
        <section><h2>Sample data</h2><SampleControls d={d} refresh={refresh} /></section>
      )}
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


