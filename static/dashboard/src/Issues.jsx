import React, { useState } from 'react';
import { BurnCurve, Chip, EventMeta, Fuse, FuseLegend, Glyph, KIND, KIND_GLYPH, Num, eventAmount, pctText, plural, sharedScale, usd, when } from '../../shared/lib.jsx';
import { useMedia } from '../../shared/motion.jsx';
import { byUse, openIssue, waiting } from './data.jsx';
import { RequestQueue } from './Queue.jsx';
import { CsvButton } from './Insights.jsx';

const RECENT = 6;

export default function Issues({ d, selected, select, refresh }) {
  const inline = useMedia('(max-width: 1079px)');
  const rows = byUse(d.ledgers);
  if (!rows.length) {
    return (
      <>
        <header className="page-head"><h1>Issues</h1></header>
        <p className="lead">No issues tracked yet. Spend appears here once Claude Code reports it (see Setup).</p>
      </>
    );
  }
  // null: nothing chosen yet, so the worst issue is open. '': closed by the user (phones only).
  const current = inline && selected === '' ? null : rows.find((x) => x.issueKey === selected) || rows[0];
  const scale = sharedScale(rows);
  const pick = (key) => select(inline && key === current?.issueKey ? '' : key);

  return (
    <>
      <header className="page-head with-action">
        <div>
          <h1>Issues</h1>
          <p>{plural(rows.length, 'issue')} with an AI budget, most used first.</p>
        </div>
        <CsvButton d={d} />
      </header>
      <div className="split">
        <ul className="list" aria-label="Issues by share of budget used">
          {rows.map((x, i) => {
            const on = x.issueKey === current?.issueKey;
            return (
              <li key={x.issueKey} className={on ? 'on' : ''}>
                <button type="button" onClick={() => pick(x.issueKey)} aria-expanded={inline ? on : undefined} aria-current={!inline && on ? 'true' : undefined}>
                  <span className="list-top"><span className="key">{x.issueKey}</span><Chip verdict={x.verdict} /></span>
                  <span className="row-title">{x.title}</span>
                  {x.pendingIncreases > 0 && (
                    <span className="wait-badge">{plural(x.pendingIncreases, 'increase request')} waiting</span>
                  )}
                  <Fuse {...x} size="sm" scaleMax={scale} i={i} />
                </button>
                {inline && on && <Detail x={x} d={d} refresh={refresh} />}
              </li>
            );
          })}
        </ul>
        {!inline && current && <Detail key={current.issueKey} x={current} d={d} refresh={refresh} heading />}
      </div>
    </>
  );
}

function Detail({ x, d, refresh, heading = false }) {
  const events = d.events || [];
  const own = events.filter((e) => e.issueKey === x.issueKey);
  const asks = waiting([x], events, d)[0]?.asks || [];
  const [done, setDone] = useState(null);
  return (
    <article className="detail" aria-label={`${x.issueKey} budget`}>
      {heading && (
        <header className="detail-head">
          <h2>{x.title || x.issueKey}</h2>
          <p className="muted">{x.issueKey}{x.status ? `, ${x.status}` : ''}</p>
        </header>
      )}

      <div>
        <p className="spent">
          <Num className="spent-n" value={x.spentUsd} fmt={usd} />
          <span className={`spent-p num ${x.verdict}`}>{x.budgetUsd > 0 ? `${pctText(x)} of budget` : 'No budget to spend from'}</span>
        </p>
        <Fuse {...x} size="lg" />
        <FuseLegend />
      </div>

      <GateLine x={x} />

      {(asks.length > 0 || done) && (
        <section aria-label={`Increase requests on ${x.issueKey}`}>
          <h3>Increase requests</h3>
          {done && <p className="q-msg" role="status">{done}</p>}
          <RequestQueue issueKey={x.issueKey} requests={asks} refresh={refresh} onDone={setDone} />
        </section>
      )}

      <dl className="facts num">
        <div><dt>Budget</dt><dd><Num value={x.budgetUsd} fmt={usd} /></dd></div>
        <div><dt>Reserved</dt><dd><Num value={x.reservedUsd} fmt={usd} /></dd></div>
        <div><dt>Remaining</dt><dd className={x.remainingUsd < 0 ? 'err' : ''}><Num value={x.remainingUsd} fmt={usd} /></dd></div>
      </dl>

      <div>
        <button type="button" className="btn" onClick={openIssue(x.issueKey)}>Open {x.issueKey} in Jira<Glyph name="arrow" size={16} /></button>
      </div>

      <section>
        <h3>Spend over time</h3>
        <BurnCurve events={own} budgetUsd={x.budgetUsd} totalSpentUsd={x.spentUsd} height={170} name={`Cumulative recorded spend on ${x.issueKey}`} />
      </section>

      <section>
        <h3>Recent events</h3>
        {own.length === 0 && <p className="lead">None of the latest events across all issues belong to this one.</p>}
        <ul className="events">
          {own.slice(0, RECENT).map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <Glyph name={KIND_GLYPH[e.kind]} />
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

// Same facts and wording as the issue panel, from the same ledger fields.
function GateLine({ x }) {
  const pending = x.pendingIncreases > 0 && ` ${plural(x.pendingIncreases, 'increase request')} waiting for a human below.`;
  if (x.verdict === 'over') {
    return (
      <p className="gate-line over">
        {x.doneGate === 'attached'
          ? 'Done is blocked: spend is over budget. A human must approve an increase.'
          : 'Over budget. Done gate: not attached yet — an admin must attach the Burnrate validator to Done.'}
        {pending}
      </p>
    );
  }
  if (x.verdict === 'at-risk') {
    return <p className="gate-line at-risk">Reservations plus spend exceed the budget. Spend so far is still within it.{pending}</p>;
  }
  return pending ? <p className="gate-line">{pending.trim()}</p> : null;
}
