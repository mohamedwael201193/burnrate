import './issues.css';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { needsPerson } from '../../../src/budget.js';
import { BurnCurve, Chip, Display, EventMeta, Glyph, Journey, KIND, KIND_GLYPH, Lamps, Meter, Printer, Reading, SampleBadge, StopBanner, costUnknown, eventAmount, gateLastText, gateText, hasSample, pctText, plural, receipt, usd, when } from '../../shared/lib.jsx';
import { byUse, openIssue, sum, waiting } from './data.jsx';
import { DecisionDock } from './Queue.jsx';
import { CsvButton, WhatIf, pace } from './Insights.jsx';
import { Drawer, Head, Pills } from './Ui.jsx';
import { href } from './router.js';
import { IS_WEB } from './web.js';

const GROUPS = [['over', 'Over the limit'], ['at-risk', 'At risk'], ['within', 'Within budget'], ['unconfigured', 'No budget set']];
const rank = (x) => GROUPS.findIndex(([v]) => v === x.verdict);

// The issue a row of this list opened. Closing that one goes back in history, so Back does not reopen it.
let opened = null;

export default function Issues({ d, sub, refresh }) {
  const [filter, setFilter] = useState('all');
  const rows = byUse(d.ledgers).sort((a, b) => rank(a) - rank(b));
  const asking = rows.filter((x) => x.pendingIncreases > 0);
  const filters = [
    { id: 'all', label: 'All', count: rows.length },
    ...(asking.length ? [{ id: 'waiting', label: 'Waiting for you', count: asking.length }] : []),
    ...GROUPS.map(([id, label]) => ({ id, label, count: rows.filter((x) => x.verdict === id).length })).filter((f) => f.count),
  ];
  const on = filters.some((f) => f.id === filter) ? filter : 'all'; // a filter can empty after an approval
  const shown = on === 'all' ? rows : on === 'waiting' ? asking : rows.filter((x) => x.verdict === on);
  const open = sub && rows.find((x) => x.issueKey === sub.toUpperCase());

  useEffect(() => { if (!sub) opened = null; }, [sub]);
  const close = () => {
    if (opened === sub) window.history.back();
    else window.location.replace(href('issues'));
  };

  return (
    <div className="iss">
      <Head title="Issues" action={<CsvButton d={d} />}>
        {rows.length ? (
          <span className="num">
            {usd(sum(rows, 'spentUsd'))} spent of {usd(sum(rows, 'budgetUsd'))} across {plural(rows.length, 'issue')}{' '}
            {rows.some(hasSample) && <SampleBadge amount={sum(rows, 'sampleSpendUsd')} />}
          </span>
        ) : 'No issues tracked yet.'}
      </Head>
      {rows.length ? (
        <>
          <Pills kind="filter" label="Filter issues" items={filters} value={on} onChange={setFilter} />
          <div className="iss-table">
            <div className="iss-cols" aria-hidden="true"><span>Issue</span><span>Title</span><span>Status</span><span>Meter</span><span>Spent of budget</span><span>Used</span></div>
            <ul aria-label="Issues by share of budget used">
              {shown.map((x) => <li key={x.issueKey}><Row x={x} /></li>)}
            </ul>
          </div>
        </>
      ) : (
        <section className="card iss-empty">
          <p>Spend appears here once Claude Code reports it.</p>
          <a className="btn" href={href('setup')}>Open Setup</a>
        </section>
      )}
      {/* on the body: the view's entry animation would otherwise hold the fixed drawer inside the page */}
      {sub && createPortal(
        open
          ? <Detail key={open.issueKey} x={open} d={d} refresh={refresh} onClose={close} />
          : <Unknown key={sub} k={sub} onClose={close} />,
        document.body,
      )}
    </div>
  );
}

function Row({ x }) {
  const unknown = costUnknown(x) && !(x.reservedUsd > 0);
  return (
    <a className="iss-row" href={href('issues', x.issueKey)} onClick={() => { opened = x.issueKey; }}>
      <span className="iss-key"><b className="mono">{x.issueKey}</b><SampleBadge x={x} /></span>
      <span className="iss-title">
        <span>{x.title}</span>
        {(x.pendingIncreases > 0 || needsPerson(x)) && (
          <span className="iss-needs">
            {x.pendingIncreases > 0 && <span className="wait">{plural(x.pendingIncreases, 'request')} waiting</span>}
            {needsPerson(x) && <span className="wait">Needs confirmation</span>}
          </span>
        )}
      </span>
      <span className="iss-status">{x.status}</span>
      <span className="iss-meter" aria-hidden="true"><Meter {...x} size="sm" /></span>
      <span className="iss-money num">
        {unknown ? 'No cost yet' : <b>{usd(x.spentUsd)}</b>}
        <span>{x.budgetUsd > 0 ? ` of ${usd(x.budgetUsd)}` : ', no budget'}</span>
      </span>
      <b className={`iss-pct num ${x.verdict}`}>{!unknown && x.budgetUsd > 0 ? pctText(x) : ''}</b>
    </a>
  );
}

function Unknown({ k, onClose }) {
  return (
    <Drawer title={k} onClose={onClose}>
      <div className="iss-unknown">
        <h3><span className="mono">{k}</span> is not on the meter</h3>
        <p>No budget or cost is recorded for it among the issues you can see.</p>
        <a className="btn" href={href('issues')} onClick={(e) => { e.preventDefault(); onClose(); }}>Show all issues</a>
      </div>
    </Drawer>
  );
}

const TABS = [{ id: 'progress', label: 'Progress' }, { id: 'spend', label: 'Spend' }, { id: 'events', label: 'Events' }];

function Detail({ x, d, refresh, onClose }) {
  const events = d.events || [];
  const own = events.filter((e) => e.issueKey === x.issueKey);
  const item = waiting([x], events, d)[0];
  const asks = item?.asks || [];
  const [tab, setTab] = useState('progress');
  const [printed, setPrinted] = useState(null);
  const [rejected, setRejected] = useState(null);
  const p = pace(x, own);

  // The pressed key disappears with the decision. Keep focus inside the drawer and the answer in sight.
  const top = useRef(null);
  const answer = useRef(null);
  const decided = useRef(false);
  useEffect(() => {
    if (!decided.current) return;
    top.current.focus({ preventScroll: true });
    answer.current?.scrollIntoView({ block: 'nearest' });
  }, [printed, rejected]);

  return (
    <Drawer
      title={`${x.issueKey} budget`}
      onClose={onClose}
      head={(
        <div className="iss-head">
          <h2><span className="mono">{x.issueKey}</span> {x.title}</h2>
          {!IS_WEB && <button type="button" className="btn small" onClick={openIssue(x.issueKey)}>Open in Jira<Glyph name="arrow" size={16} /></button>}
        </div>
      )}
    >
      <div className="iss-detail" ref={top} tabIndex={-1}>
        <Display>
          <div className="dp-top">
            {x.status && <span className="dp-key">{x.status}</span>}<SampleBadge x={x} /><Chip verdict={x.verdict} />
          </div>
          <Reading x={x} usd={usd} />
          <Lamps x={x} usd={usd} />
          <p className="muted small">{gateText(x)} {gateLastText(x)}</p>
        </Display>
        {rejected && <p className="strip" role="status">{rejected}</p>}
        {printed ? (
          <section className="card" ref={answer}><Printer key={printed.approved?.id || printed.updatedAt} {...receipt(printed)} onDismiss={() => setPrinted(null)} /></section>
        ) : asks.length > 0 && (
          <section className="card">
            <div className="card-h"><h2>The agent asks, you decide</h2></div>
            <DecisionDock
              key={asks[0].id}
              issueKey={x.issueKey}
              request={asks[0]}
              unblock={x.cheapestUnblock}
              refresh={refresh}
              onApproved={(out) => { decided.current = true; setRejected(null); setPrinted(out); }}
              onRejected={(text) => { decided.current = true; setRejected(text); }}
              more={item.count > 1 && <p className="muted">{item.count - 1} more waiting after this one.</p>}
            />
          </section>
        )}
        <Pills items={TABS} value={tab} onChange={setTab} label={`More about ${x.issueKey}`} />
        <div className="iss-panel" role="tabpanel" aria-label={TABS.find((t) => t.id === tab).label} tabIndex={0}>
          {tab === 'progress' && (
            <>
              <StopBanner x={x} usd={usd} when={when} />
              {needsPerson(x) && <p className="strip"><span><b>Needs confirmation.</b> A project admin opens the Burnrate panel on {x.issueKey} and chooses Confirm spend.</span></p>}
              <section className="card">
                <Journey x={x} events={own} truncated={events.length >= 200} when={when} />
                {p && <p>{p}</p>}
              </section>
            </>
          )}
          {tab === 'spend' && (
            <>
              <section className="card">
                <div className="card-h"><h2>Spend over time</h2></div>
                <BurnCurve events={own} budgetUsd={x.budgetUsd} totalSpentUsd={x.spentUsd} height={200} name={`Cumulative recorded spend on ${x.issueKey}`} hideEnd />
              </section>
              <WhatIf x={x} events={own} />
            </>
          )}
          {tab === 'events' && (
            <section className="card">
              {own.length === 0 ? <p className="muted">None of the latest events across all issues belong to this one.</p> : (
                <ul className="iss-events">
                  {own.map((e, i) => (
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
              )}
            </section>
          )}
        </div>
      </div>
    </Drawer>
  );
}
