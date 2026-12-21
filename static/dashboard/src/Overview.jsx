import React, { useState } from 'react';
import { BurnCurve, Fuse, FuseLegend, Glyph, Num, gateLeft, pctText, plural, sharedScale, usd } from '../../shared/lib.jsx';
import { byUse, openIssue, sum, waiting } from './data.jsx';
import { RequestQueue } from './Queue.jsx';
import { Alert80, CsvButton, Insights } from './Insights.jsx';

const TOP = 8;

export default function Overview({ d, steps, goSetup, goIssues, refresh }) {
  const L = d.ledgers;
  const E = d.events || [];
  const target = L.find((x) => x.pendingIncreases > 0);
  return (
    <>
      <header className="hero">
        <div>
          <h1>{statement(L)}</h1>
          <Totals L={L} />
        </div>
        <div className="hero-actions">
          {target && (
            <button type="button" className="btn primary" onClick={() => goIssues(target.issueKey)}>Review request on {target.issueKey}</button>
          )}
          {!L.length && <button type="button" className="btn primary" onClick={goSetup}>Connect Claude Code</button>}
          {L.length > 0 && <CsvButton d={d} />}
        </div>
      </header>

      <Alert80 d={d} />

      {L.length > 0 && (
        <>
          <Board L={L} goIssues={goIssues} />
          <div className="cols">
            <section className="col-curve">
              <h2>Burn curve</h2>
              <p className="lead">Cumulative recorded spend on these issues. Built only from spend events reported by Claude Code.</p>
              <BurnCurve
                events={E}
                budgetUsd={sum(L, 'budgetUsd')}
                totalSpentUsd={sum(L, 'spentUsd')}
                height={210}
                name="Cumulative recorded spend across issues"
                quietTotals
              />
            </section>
            <Waiting items={waiting(byUse(L), E, d)} goIssues={goIssues} refresh={refresh} />
          </div>
          <Insights d={d} refresh={refresh} />
        </>
      )}

      <Journey steps={steps} />
    </>
  );
}

function statement(L) {
  const n = L.length;
  const over = L.filter((x) => x.verdict === 'over').length;
  if (!n) return 'No issue has an AI budget yet';
  if (n === 1) return over ? 'The one tracked issue is past its budget' : 'The one tracked issue is inside its budget';
  if (!over) return `All ${n} issues are inside budget`;
  if (over === n) return `All ${n} issues are past their budget`;
  return `${over} of ${n} issues ${over === 1 ? 'is past its budget' : 'are past their budget'}`;
}

function Totals({ L }) {
  if (!L.length) {
    return (
      <p>
        Nothing is listed until a real Claude Code session reports spend or someone sets a budget in the Burnrate panel on an issue.
        Setup has the exact environment variables.
      </p>
    );
  }
  const risk = L.filter((x) => x.verdict === 'at-risk').length;
  const riskText = risk > 0 && ` ${plural(risk, 'issue')} would pass ${risk === 1 ? 'its' : 'their'} budget if the open reservations are spent.`;
  // With a single issue the board row already carries both amounts.
  if (L.length === 1) return <p>Real Claude Code spend, measured against the budget on the issue.{riskText}</p>;
  return (
    <p>
      <Num className="strong" value={sum(L, 'spentUsd')} fmt={usd} /> spent of <Num value={sum(L, 'budgetUsd')} fmt={usd} /> total budget.{riskText}
    </p>
  );
}

// The focal point: every fuse on one scale, so all gates stand on one line and the issues past it are obvious.
function Board({ L, goIssues }) {
  const rows = byUse(L);
  const top = rows.slice(0, TOP);
  const scale = sharedScale(top);
  const unattached = top.filter((x) => x.verdict === 'over' && x.doneGate !== 'attached');
  return (
    <section className="board" aria-label="Issues against their budget" style={{ '--gate': gateLeft(scale) }}>
      <div className="board-head">
        <h2>Burn board</h2>
        <div className="gate-head"><span>Done gate, 100% of budget</span></div>
      </div>
      <ul>
        {top.map((x, i) => (
          <li key={x.issueKey}>
            <a className="row" href={`/browse/${x.issueKey}`} onClick={openIssue(x.issueKey)}>
              <span className="row-issue">
                <span className="row-key"><span className="key">{x.issueKey}</span>{x.status && <span className="muted">{x.status}</span>}</span>
                {x.title && <span className="row-title">{x.title}</span>}
              </span>
              <span className="row-fuse"><Fuse {...x} size="row" scaleMax={scale} i={i} /></span>
              <span className={`row-num num ${x.verdict}`}>
                <b>{pctText(x)}</b>
                <span>{usd(x.spentUsd)} of {usd(x.budgetUsd)}</span>
                {x.reservedUsd > 0 && <span>{usd(x.reservedUsd)} reserved</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <FuseLegend />
      {(rows.length > TOP || unattached.length > 0) && (
        <div className="board-foot">
          {unattached.length > 0 && (
            <p>
              Done gate: not attached yet on {unattached.map((x) => x.issueKey).join(', ')}. An admin must attach the Burnrate validator to Done.
            </p>
          )}
          {rows.length > TOP && (
            <button type="button" className="link" onClick={() => goIssues()}>All {rows.length} issues</button>
          )}
        </div>
      )}
    </section>
  );
}

function Waiting({ items, goIssues, refresh }) {
  const shown = items.slice(0, 4);
  const [done, setDone] = useState(null); // survives the decided row leaving the queue
  return (
    <section className="col-wait">
      <h2>Waiting for a person</h2>
      {done && <p className="q-msg" role="status">{done}</p>}
      {!items.length && <p className="lead">No agent is waiting for an approval. Requests for more budget show up here, and a person decides them here.</p>}
      <ul className="asks">
        {shown.map((x) => (
          <li key={x.issueKey}>
            <Glyph name="ask" />
            <div>
              <p><b>{x.issueKey}</b> has {plural(x.count, 'open request')}</p>
              {x.asks.length > 0 ? (
                <RequestQueue issueKey={x.issueKey} requests={x.asks} refresh={refresh} onDone={setDone} />
              ) : (
                <button type="button" className="link" onClick={() => goIssues(x.issueKey)}>Open {x.issueKey} in Issues to decide</button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {items.length > shown.length && <button type="button" className="link" onClick={() => goIssues()}>{items.length - shown.length} more in Issues</button>}
    </section>
  );
}

const STATE = { done: 'Done', now: 'Now', todo: 'Not yet' };
const STEP_GLYPH = ['budget', 'reserve', 'spend', 'lock', 'approve'];

function Journey({ steps }) {
  return (
    <section className="path">
      <h2>From budget to Done</h2>
      <ol aria-label="Budget journey">
        {steps.map((x, i) => (
          <li key={x.t} className={x.state} aria-current={x.state === 'now' ? 'step' : undefined} title={x.d}>
            <span className="node"><Glyph name={STEP_GLYPH[i]} /></span>
            <span className="path-t">{x.t}</span>
            <span className="path-s">{STATE[x.state]}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
