import React, { useState } from 'react';
import { needsPerson } from '../../../src/budget.js';
import { Display, Glyph, Journey, KIND, KIND_GLYPH, Chip, Lamps, Meter, Printer, Reading, SampleBadge, Seismo, StopBanner, clock, gateLastText, pctText, receipt, usd, when } from '../../shared/lib.jsx';
import { byUse, decisions, focalKey, headline, KeyLink, waiting } from './data.jsx';
import { DecisionDock } from './Queue.jsx';
import { SampleControls } from './Sample.jsx';
import Demo from './Demo.jsx';
import { Totals } from './Insights.jsx';

const OTHERS = 5;

export default function Overview({ d, goSetup, goIssues, refresh }) {
  const [printed, setPrinted] = useState(null); // resolver answer of the last approval
  const [rejected, setRejected] = useState(null);
  const E = d.events || [];
  const rows = byUse(d.ledgers);

  if (!rows.length) {
    return (
      <>
        <header className="page-head"><h1>No ticket is on the meter yet</h1><p>Set a budget on an issue, connect Claude Code, and its cost runs here.</p></header>
        <Demo d={d} refresh={refresh} />
        <div className="duo">
          <Display>
            <div className="dp-read"><p className="dp-big none">Waiting for a first budget</p></div>
            <div className="dp-meter"><Meter budgetUsd={0} spentUsd={0} size="lg" /></div>
            <p><button type="button" className="btn primary" onClick={goSetup}>Connect Claude Code</button></p>
          </Display>
          <section className="card"><h2>Or see it work first</h2><SampleControls d={d} refresh={refresh} /></section>
        </div>
      </>
    );
  }

  const items = waiting(rows, E, d);
  const key = printed?.issueKey ?? focalKey(rows, items);
  const focal = rows.find((x) => x.issueKey === key) || rows[0];
  const others = rows.filter((x) => x !== focal).slice(0, OTHERS);
  const own = items.find((i) => i.issueKey === focal.issueKey);
  const asks = own?.asks || [];
  const [title, sub] = headline(rows, focal, asks.length);
  const elsewhere = items.reduce((s, i) => s + i.count, 0) - (asks.length ? 1 : 0);
  const capped = (d.projects || []).filter((p) => p.alert80 || p.overCap);
  const pendingIds = new Set(items.flatMap((i) => i.asks.map((a) => a.id)));
  const log = decisions(E, pendingIds);
  const stopped = rows.filter((x) => x.lastStop).sort((a, b) => String(b.lastStop.at).localeCompare(String(a.lastStop.at)))[0];
  const seeded = d.sample?.seededIssueKeys?.length > 0 || rows.some((x) => x.sampleSeeded);

  return (
    <>
      <header className="page-head"><h1>{title}</h1><p>{sub}</p></header>
      {capped.length > 0 && (
        <p className="strip">
          <span>Project cap {capped.some((p) => p.overCap) ? 'passed' : 'past 80%'} on <b>{capped.map((p) => p.projectKey).join(', ')}</b>.</span>
          <button type="button" className="link" onClick={goSetup}>Open Setup</button>
        </p>
      )}

      <div className="duo">
        <Display aria-label={`Meter for ${focal.issueKey}`}>
          <div className="dp-top">
            <button type="button" className="dp-key keylink" onClick={() => goIssues(focal.issueKey)}>{focal.issueKey}</button>
            <SampleBadge x={focal} />
            <Chip verdict={focal.verdict} />
          </div>
          {focal.title && <p className="dp-title">{focal.title}</p>}
          <Reading x={focal} usd={usd} />
          <Lamps x={focal} usd={usd} />
          {focal.doneGate !== 'attached' && <p className="muted small">{gateLastText(focal)}</p>}
        </Display>

        <section className={`card decide${printed ? ' printing' : ''}`} aria-label="Decision">
          {printed ? (
            <Printer key={printed.approved?.id || printed.updatedAt} {...receipt(printed)} onDismiss={() => setPrinted(null)} />
          ) : asks.length ? (
            <>
              <div className="card-h"><h2>The agent asks, you decide</h2>{elsewhere > 0 && <button type="button" className="link" onClick={() => goIssues()}>{elsewhere} more waiting</button>}</div>
              <DecisionDock
                key={asks[0].id}
                issueKey={focal.issueKey}
                request={asks[0]}
                unblock={focal.cheapestUnblock}
                refresh={refresh}
                onApproved={(out) => { setRejected(null); setPrinted(out); }}
                onRejected={setRejected}
              />
            </>
          ) : (
            <div className="calm">
              <Glyph name="approve" size={32} />
              <h2>Nothing is waiting for you</h2>
              <p className="muted">When an agent asks for more, it lands here. No agent tool can approve it.</p>
              {rejected && <p role="status">{rejected}</p>}
            </div>
          )}
        </section>
      </div>

      <Demo d={d} refresh={refresh} />

      {stopped && <StopBanner x={stopped} issueKey={stopped.issueKey} usd={usd} when={when} />}

      <section className="card">
        <div className="card-h"><h2>Where {focal.issueKey} stands</h2></div>
        <Journey x={focal} events={E} truncated={E.length >= 200} when={when} />
      </section>

      {seeded && <section className="card"><h2>Try the gates on sample data</h2><SampleControls d={d} refresh={refresh} /></section>}

      <div className="duo">
        <div className="stack">
          {others.length > 0 && (
            <section className="card">
              <div className="card-h"><h2>Other tickets on the meter</h2><button type="button" className="link" onClick={() => goIssues()}>All {rows.length} issues</button></div>
              <ul className="fleet">
                {others.map((x) => (
                  <li key={x.issueKey}>
                    <button type="button" onClick={() => goIssues(x.issueKey)}>
                      <span className="fleet-k"><b className="mono">{x.issueKey}</b><SampleBadge x={x} /><b className={`num ${x.verdict}`}>{pctText(x)}</b></span>
                      <span className="fleet-t">{x.title}</span>
                      <Meter {...x} size="sm" />
                      {needsPerson(x) && <span className="wait">Needs confirmation</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="card">
            <div className="card-h"><h2>Every request</h2></div>
            <Seismo events={E} ledgers={d.ledgers} height={150} />
          </section>
        </div>
        <div className="stack">
          <Totals t={d.receipts} o={d.outcomes} />
          <section className="card">
            <div className="card-h"><h2>Decisions</h2></div>
            {!log.length && <p className="muted">No reservation or approval yet.</p>}
            <ul className="log">
              {log.map((e, i) => (
                <li key={`${e.at}-${i}`}>
                  <Glyph name={KIND_GLYPH[e.kind]} size={18} />
                  <span>{KIND[e.kind] || e.kind} on <KeyLink k={e.issueKey} /></span>
                  <span className="num muted">{when(e.at)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
