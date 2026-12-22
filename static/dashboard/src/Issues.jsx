import React, { useState } from 'react';
import { BurnCurve, Chip, EventMeta, Fuse, Glyph, KIND, KIND_GLYPH, Num, Ruler, SampleBadge, Slip, Stage, StopBanner, eventAmount, gateLastText, gateText, pctText, plural, slipRows, sourceTag, usd, when } from '../../shared/lib.jsx';
import { useMedia } from '../../shared/motion.jsx';
import { byUse, openIssue, sum, waiting } from './data.jsx';
import { DecisionDock } from './Queue.jsx';
import { CsvButton, pace } from './Insights.jsx';

const RECENT = 6;
const GROUPS = [['over', 'Past the gate'], ['at-risk', 'At risk'], ['within', 'Within budget'], ['unconfigured', 'No budget set']];

export default function Issues({ d, at, stale, selected, select, refresh }) {
  const inline = useMedia('(max-width: 1079px)');
  const rows = byUse(d.ledgers);
  if (!rows.length) {
    return (
      <>
        <header className="page-head"><h1>Issues</h1></header>
        <p className="muted">No issues tracked yet. Spend appears here once Claude Code reports it (see Setup).</p>
      </>
    );
  }
  // null: nothing chosen yet, so the worst issue is open. '': closed by the user (narrow only).
  const current = inline && selected === '' ? null : rows.find((x) => x.issueKey === selected) || rows[0];
  const pick = (key) => select(inline && key === current?.issueKey ? '' : key);
  const tag = sourceTag(at, stale);
  // One flat list, so a row that changes group after an approval is moved, not remounted.
  const flat = GROUPS.flatMap(([v, name]) => {
    const in_ = rows.filter((x) => x.verdict === v);
    return in_.length ? [{ head: name }, ...in_.map((x) => ({ x }))] : [];
  });
  const detail = (x, heading) => <Detail key={x.issueKey} x={x} d={d} tag={tag} refresh={refresh} pin={() => select(x.issueKey)} heading={heading} />;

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
          {flat.map((r, i) => (r.head ? <li key={r.head} className="group">{r.head}</li> : (
            <li key={r.x.issueKey} className={r.x.issueKey === current?.issueKey ? 'on' : ''}>
              <button type="button" onClick={() => pick(r.x.issueKey)} aria-expanded={inline ? r.x.issueKey === current?.issueKey : undefined} aria-current={!inline && r.x.issueKey === current?.issueKey ? 'true' : undefined}>
                <span className="list-top"><span className="mono b">{r.x.issueKey}</span><SampleBadge x={r.x} /><span className={`num b ${r.x.verdict}`}>{pctText(r.x)}</span></span>
                <span className="list-title">{r.x.title}</span>
                {r.x.pendingIncreases > 0 && <span className="wait">{plural(r.x.pendingIncreases, 'increase request')} waiting</span>}
                <Fuse {...r.x} size="sm" i={i} />
              </button>
              {inline && r.x.issueKey === current?.issueKey && detail(r.x, false)}
            </li>
          )))}
        </ul>
        {!inline && current && detail(current, true)}
      </div>
    </>
  );
}

function Detail({ x, d, tag, refresh, pin, heading }) {
  const events = d.events || [];
  const own = events.filter((e) => e.issueKey === x.issueKey);
  const item = waiting([x], events, d)[0];
  const asks = item?.asks || [];
  const [receipt, setReceipt] = useState(null);
  const [rejected, setRejected] = useState(null);
  const p = pace(x, own);
  return (
    <article className="detail" aria-label={`${x.issueKey} budget`}>
      <Stage tag={tag} beam={x.verdict === 'over' && !receipt}>
        <header className="stage-head">
          {heading && <h2>{x.title || x.issueKey}</h2>}
          <p className="detail-key"><span className="mono">{x.issueKey}{x.status ? `, ${x.status}` : ''}</span><SampleBadge x={x} /><Chip verdict={x.verdict} /></p>
        </header>
        <div><Ruler /><Fuse {...x} size="lg" /></div>
        <p>{gateText(x)}{gateLastText(x) ? ` ${gateLastText(x)}` : ''}</p>
        <StopBanner x={x} usd={usd} when={when} />
        <dl className="facts num">
          <div><dt>Spent</dt><dd><Num value={x.spentUsd} fmt={usd} /></dd></div>
          <div><dt>Budget</dt><dd><Num value={x.budgetUsd} fmt={usd} /></dd></div>
          <div><dt>Reserved</dt><dd><Num value={x.reservedUsd} fmt={usd} /></dd></div>
          <div><dt>Remaining</dt><dd className={x.remainingUsd < 0 ? 'err' : ''}><Num value={x.remainingUsd} fmt={usd} /></dd></div>
        </dl>
        {rejected && <p role="status">{rejected}</p>}
        {receipt ? (
          <div className="receipt">
            <Slip title="Increase approved" rows={slipRows(receipt)} partial={receipt.partial} />
            <div className="slip-foot"><button type="button" className="link" onClick={() => setReceipt(null)}>Dismiss receipt</button></div>
          </div>
        ) : asks.length > 0 && (
          <DecisionDock
            key={asks[0].id}
            issueKey={x.issueKey}
            request={asks[0]}
            unblock={x.cheapestUnblock}
            refresh={refresh}
            onApproved={(out) => { pin(); setRejected(null); setReceipt(out); }}
            onRejected={setRejected}
            more={item.count > 1 && <p className="muted">{item.count - 1} more waiting after this one.</p>}
          />
        )}
      </Stage>

      <Passage x={x} events={own} truncated={events.length >= 200} />
      {p && <p>{p}</p>}

      <section>
        <h3>Spend over time</h3>
        <BurnCurve events={own} budgetUsd={x.budgetUsd} totalSpentUsd={x.spentUsd} height={170} name={`Cumulative recorded spend on ${x.issueKey}`} hideEnd />
      </section>

      <section>
        <h3>Recent events</h3>
        {own.length === 0 && <p className="muted">None of the latest events across all issues belong to this one.</p>}
        <ul className="events">
          {own.slice(0, RECENT).map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <Glyph name={KIND_GLYPH[e.kind]} size={16} />
              <div>
                <p className="ev-top"><b>{KIND[e.kind] || e.kind}</b><span className="muted num">{when(e.at)}</span></p>
                <p className="meta"><EventMeta e={e} /></p>
              </div>
              <span className="amt num">{eventAmount(e)}</span>
            </li>
          ))}
        </ul>
      </section>

      <p><button type="button" className="btn" onClick={openIssue(x.issueKey)}>Open in Jira<Glyph name="arrow" size={16} /></button></p>
    </article>
  );
}

// Five stops with real timestamps. A stop without an event says so; nothing is inferred.
function Passage({ x, events, truncated }) {
  const oldest = (kind) => [...events].reverse().find((e) => e.kind === kind)?.at;
  const latest = (kind) => events.find((e) => e.kind === kind)?.at;
  const none = truncated ? 'not in recent events' : 'not yet';
  const stops = [
    ['Budget set', oldest('budget')],
    ['Reserved', oldest('reserve')],
    ['First spend', oldest('spend')],
    ['Crossed', x.overBudgetAt, x.verdict !== 'over' && latest('approve') ? 'not recorded' : 'not yet'],
    ['Approved', latest('approve')],
  ];
  return (
    <ol className="passage" aria-label="Passage of this budget">
      {stops.map(([name, at, missing]) => (
        <li key={name} className={at ? 'done' : ''}>
          <span>{name}</span>
          <span className="muted num">{at ? when(at) : missing || none}</span>
        </li>
      ))}
    </ol>
  );
}
