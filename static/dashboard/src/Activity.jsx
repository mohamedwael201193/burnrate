import './activity.css';
import React, { useState } from 'react';
import { EventMeta, Glyph, KIND, KIND_GLYPH, Seismo, clock, day, eventAmount, usd } from '../../shared/lib.jsx';
import { KeyLink } from './data.jsx';
import { Totals } from './Insights.jsx';
import { Head, Pills } from './Ui.jsx';
import { go, href } from './router.js';

// The kinds a person looks for come first: stops, decisions, confirmations and the provider's receipts.
const ORDER = ['stop', 'approve', 'reject', 'confirm', 'provider', 'increase-request', 'held', 'spend', 'reserve', 'release', 'expire', 'ticket', 'budget'];

// Consecutive spend events of one issue become one row; everything else stays as it is. `events` is newest first.
export function groupEvents(events) {
  const out = [];
  for (const e of events) {
    const last = out[out.length - 1];
    if (e.kind === 'spend' && last?.kind === 'spend' && last.issueKey === e.issueKey) last.items.push(e);
    else out.push({ kind: e.kind, issueKey: e.issueKey, items: [e] });
  }
  return out;
}

const PAGE = 6;

export default function Activity({ d, sub }) {
  const [kind, setKind] = useState('all'); // kept here so a look at the totals does not lose the filter
  const tab = sub === 'totals' ? 'totals' : 'feed';
  return (
    <div className="acts">
      <Head title="Activity & Ledger">This history is signed with HMAC and carries a counter that only goes up, so a changed or older record is refused.</Head>
      <Pills label="Activity or totals" items={[{ id: 'feed', label: 'Feed' }, { id: 'totals', label: 'Totals' }]} value={tab} onChange={(id) => go('activity', id === 'totals' ? id : null)} />
      <div className="acts-panel" role="tabpanel" aria-label={tab === 'totals' ? 'Totals' : 'Feed'}>
        {tab === 'totals' ? <Ledger d={d} /> : <Feed d={d} kind={kind} setKind={setKind} />}
      </div>
    </div>
  );
}

function Ledger({ d }) {
  if (!d.receipts?.real || !d.receipts?.sample) return <section className="card"><p className="muted">No totals yet.</p></section>;
  return <div className="acts-tape"><Totals t={d.receipts} o={d.outcomes} /></div>;
}

function Feed({ d, kind, setKind }) {
  const [page, setPage] = useState(0);
  const E = d.events || [];
  if (!E.length) {
    return (
      <section className="card acts-empty">
        <p>No events yet. Spend, reservations, increase requests and approvals from real sessions are listed here, newest first.</p>
        <a className="btn" href={href('setup')}>Open Setup</a>
      </section>
    );
  }
  const counts = E.reduce((m, e) => ({ ...m, [e.kind]: (m[e.kind] || 0) + 1 }), {});
  const kinds = [...ORDER.filter((k) => counts[k]), ...Object.keys(counts).filter((k) => !ORDER.includes(k))];
  const active = kind !== 'all' && !counts[kind] ? 'all' : kind; // the chosen kind may leave the feed after a refresh
  const shown = active === 'all' ? E : E.filter((e) => e.kind === active);
  const groups = groupEvents(shown);
  const pages = Math.ceil(groups.length / PAGE);
  const at = Math.min(page, pages - 1); // a refresh may leave fewer pages
  const chart = active === 'all' || active === 'spend'; // only spend has a cost to draw
  return (
    <>
      <Pills
        kind="filter" label="Filter by kind" value={active} onChange={(k) => { setKind(k); setPage(0); }}
        items={[{ id: 'all', label: 'All', count: E.length }, ...kinds.map((k) => ({ id: k, label: KIND[k] || k, count: counts[k] }))]}
      />
      <div className={chart ? 'acts-duo' : undefined}>
        <section className="card feed">
          <ol aria-label="Events, newest first">
            {groups.slice(at * PAGE, at * PAGE + PAGE).map((g) => {
              const oldest = g.items[g.items.length - 1];
              return <Row key={`${g.kind}-${g.issueKey}-${oldest.at}-${oldest.requestId || oldest.id || ''}`} g={g} />;
            })}
          </ol>
          {pages > 1 && (
            <nav className="pager" aria-label="Pages of events">
              <button type="button" className="btn small" disabled={at === 0} onClick={() => setPage(at - 1)}>Newer</button>
              <span className="num" role="status">{at + 1} of {pages}</span>
              <button type="button" className="btn small" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Older</button>
            </nav>
          )}
        </section>
        {chart && (
          <section className="card acts-chart" aria-label="Cost of each request">
            <h2>Cost of each request</h2>
            <Seismo events={shown} all={E} ledgers={d.ledgers} height={132} />
          </section>
        )}
      </div>
      {E.length >= 200 && <p className="muted">These are the latest 200 events across all issues.</p>}
    </>
  );
}

function Row({ g }) {
  const [open, setOpen] = useState(false);
  const [first] = g.items;
  const last = g.items[g.items.length - 1];
  const many = g.items.length > 1;
  const total = g.items.reduce((s, e) => s + (Number(e.deltaUsd) || 0), 0);
  return (
    <li className="feed-row">
      <span className="feed-time num"><span>{clock(first.at)}</span><span className="muted">{day(first.at)}</span></span>
      <Glyph name={KIND_GLYPH[g.kind]} size={16} />
      <div className="feed-what">
        <p><Sentence g={g} /></p>
        {many ? (
          <button type="button" className="link more" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Glyph name="chevron" size={16} />{open ? 'Hide requests' : `Show each request since ${clock(last.at)}`}
          </button>
        ) : (
          <p className="meta">
            {first.kind === 'approve' && first.approverIsAdmin && <b className="by-admin">{first.selfApproved ? 'By a project admin, on their own request' : 'By a project admin'}</b>}
            <EventMeta e={first} />
          </p>
        )}
      </div>
      <span className="amt num">{many ? `+${usd(total)}` : eventAmount(first)}</span>
      {many && open && (
        <ul className="requests">
          {g.items.map((e, i) => (
            <li key={e.requestId || i}>
              <span className="num">{clock(e.at)}</span>
              <span className="meta"><EventMeta e={e} /></span>
              <span className="amt num">{eventAmount(e)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Sentence({ g }) {
  const key = <KeyLink k={g.issueKey} />;
  const n = g.items.length;
  switch (g.kind) {
    case 'spend': return <>{n > 1 ? `${n} requests` : 'Request'} on {key}</>;
    case 'reserve': return <>Budget reserved on {key}</>;
    case 'release': return <>Reservation released on {key}</>;
    case 'expire': return <>Reservation expired on {key}</>;
    case 'increase-request': return <>Increase asked on {key}</>;
    case 'approve': return <>Increase approved on {key}</>;
    case 'reject': return <>Increase rejected on {key}</>;
    case 'budget': return <>Budget set on {key}</>;
    case 'stop': return <>Agent stopped on {key}</>;
    case 'ticket': return <>Ticket redeemed on {key}</>;
    case 'held': return <>Spend held on {key}</>;
    case 'confirm': return <>Spend confirmed on {key}</>;
    case 'provider': return <>Provider receipt for {key}</>;
    case 'sample-clear': return <>Sample cleared on {key}</>;
    default: return <>{g.kind} on {key}</>;
  }
}
