import React, { useState } from 'react';
import { needsPerson } from '../../../src/budget.js';
import { BurnCurve, Chip, Display, EventMeta, Glyph, Journey, KIND, KIND_GLYPH, Lamps, Meter, Printer, Reading, SampleBadge, StopBanner, eventAmount, gateLastText, gateText, pctText, plural, receipt, usd, when } from '../../shared/lib.jsx';
import { useMedia } from '../../shared/motion.jsx';
import { byUse, openIssue, sum, waiting } from './data.jsx';
import { DecisionDock } from './Queue.jsx';
import { CsvButton, WhatIf, pace } from './Insights.jsx';

const RECENT = 6;
const GROUPS = [['over', 'Over the limit'], ['at-risk', 'At risk'], ['within', 'Within budget'], ['unconfigured', 'No budget set']];

export default function Issues({ d, selected, select, refresh }) {
  const inline = useMedia('(max-width: 899px)');
  const rows = byUse(d.ledgers);
  if (!rows.length) {
    return (
      <header className="page-head"><h1>Issues</h1><p>No issues tracked yet. Spend appears here once Claude Code reports it (see Setup).</p></header>
    );
  }
  // null: nothing chosen yet, so the worst issue is open. '': closed by the user (narrow only).
  const current = inline && selected === '' ? null : rows.find((x) => x.issueKey === selected) || rows[0];
  const pick = (key) => select(inline && key === current?.issueKey ? '' : key);
  // One flat list, so a row that changes group after an approval is moved, not remounted.
  const flat = GROUPS.flatMap(([v, name]) => {
    const in_ = rows.filter((x) => x.verdict === v);
    return in_.length ? [{ head: name }, ...in_.map((x) => ({ x }))] : [];
  });
  const detail = (x) => <Detail key={x.issueKey} x={x} d={d} refresh={refresh} pin={() => select(x.issueKey)} />;

  return (
    <>
      <header className="page-head with-action">
        <div>
          <h1>Issues</h1>
          <p className="num">{usd(sum(rows, 'spentUsd'))} spent of {usd(sum(rows, 'budgetUsd'))} across {plural(rows.length, 'issue')}</p>
        </div>
        <CsvButton d={d} />
      </header>
      <div className="split">
        <ul className="list" aria-label="Issues by share of budget used">
          {flat.map((r) => (r.head ? <li key={r.head} className="group">{r.head}</li> : (
            <li key={r.x.issueKey} className={r.x.issueKey === current?.issueKey ? 'on' : ''}>
              <button type="button" onClick={() => pick(r.x.issueKey)} aria-expanded={inline ? r.x.issueKey === current?.issueKey : undefined} aria-current={!inline && r.x.issueKey === current?.issueKey ? 'true' : undefined}>
                <span className="fleet-k"><b className="mono">{r.x.issueKey}</b><SampleBadge x={r.x} /><b className={`num ${r.x.verdict}`}>{pctText(r.x)}</b></span>
                <span className="fleet-t">{r.x.title}</span>
                <Meter {...r.x} size="sm" />
                {needsPerson(r.x) && <span className="wait">Needs confirmation</span>}
                {r.x.pendingIncreases > 0 && <span className="wait">{plural(r.x.pendingIncreases, 'request')} waiting</span>}
              </button>
              {inline && r.x.issueKey === current?.issueKey && detail(r.x)}
            </li>
          )))}
        </ul>
        {!inline && current && detail(current)}
      </div>
    </>
  );
}

function Detail({ x, d, refresh, pin }) {
  const events = d.events || [];
  const own = events.filter((e) => e.issueKey === x.issueKey);
  const item = waiting([x], events, d)[0];
  const asks = item?.asks || [];
  const [printed, setPrinted] = useState(null);
  const [rejected, setRejected] = useState(null);
  const p = pace(x, own);
  return (
    <article className="detail" aria-label={`${x.issueKey} budget`}>
      <Display>
        <div className="dp-top">
          <span className="dp-key">{x.issueKey}{x.status ? `, ${x.status}` : ''}</span><SampleBadge x={x} /><Chip verdict={x.verdict} />
        </div>
        {x.title && <h2>{x.title}</h2>}
        <Reading x={x} usd={usd} />
        <Lamps x={x} usd={usd} />
        <p className="muted small">{gateText(x)} {gateLastText(x)}</p>
      </Display>
      <StopBanner x={x} usd={usd} when={when} />
      {needsPerson(x) && <p className="strip"><span><b>Needs confirmation.</b> A project admin opens the Burnrate panel on {x.issueKey} and chooses Confirm spend.</span></p>}
      {rejected && <p role="status">{rejected}</p>}
      {printed ? (
        <section className="card printing"><Printer key={printed.approved?.id || printed.updatedAt} {...receipt(printed)} onDismiss={() => setPrinted(null)} /></section>
      ) : asks.length > 0 && (
        <section className="card">
          <div className="card-h"><h2>The agent asks, you decide</h2></div>
          <DecisionDock
            key={asks[0].id}
            issueKey={x.issueKey}
            request={asks[0]}
            unblock={x.cheapestUnblock}
            refresh={refresh}
            onApproved={(out) => { pin(); setRejected(null); setPrinted(out); }}
            onRejected={setRejected}
            more={item.count > 1 && <p className="muted">{item.count - 1} more waiting after this one.</p>}
          />
        </section>
      )}
      <section className="card">
        <div className="card-h"><h2>Progress</h2></div>
        <Journey x={x} events={own} truncated={events.length >= 200} when={when} />
        {p && <p>{p}</p>}
      </section>
      <section className="card">
        <div className="card-h"><h2>Spend over time</h2></div>
        <BurnCurve events={own} budgetUsd={x.budgetUsd} totalSpentUsd={x.spentUsd} height={200} name={`Cumulative recorded spend on ${x.issueKey}`} hideEnd />
      </section>
      <WhatIf x={x} events={own} />
      <section className="card">
        <div className="card-h"><h2>Recent events</h2><button type="button" className="btn small" onClick={openIssue(x.issueKey)}>Open in Jira<Glyph name="arrow" size={16} /></button></div>
        {own.length === 0 && <p className="muted">None of the latest events across all issues belong to this one.</p>}
        <ul className="events">
          {own.slice(0, RECENT).map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <Glyph name={KIND_GLYPH[e.kind]} size={18} />
              <div>
                <p className="ev-top"><b>{KIND[e.kind] || e.kind}</b><span className="muted num">{when(e.at)}</span></p>
                <p className="meta"><EventMeta e={e} /></p>
              </div>
              <span className="amt num">{eventAmount(e)}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
