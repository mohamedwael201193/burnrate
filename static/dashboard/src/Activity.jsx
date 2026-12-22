import React, { useState } from 'react';
import { EventMeta, Glyph, KIND, KIND_GLYPH, Seismo, clock, day, eventAmount, usd } from '../../shared/lib.jsx';
import { KeyLink } from './data.jsx';

const ORDER = ['spend', 'reserve', 'release', 'expire', 'increase-request', 'approve', 'reject', 'stop', 'budget', 'ticket', 'held', 'confirm'];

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

export default function Activity({ d }) {
  const [kind, setKind] = useState('all');
  const E = d.events || [];
  const counts = E.reduce((m, e) => ({ ...m, [e.kind]: (m[e.kind] || 0) + 1 }), {});
  const kinds = [...ORDER.filter((k) => counts[k]), ...Object.keys(counts).filter((k) => !ORDER.includes(k))];
  const active = kind !== 'all' && !counts[kind] ? 'all' : kind; // the chosen kind may leave the feed after a refresh
  const shown = active === 'all' ? E : E.filter((e) => e.kind === active);

  return (
    <>
      <header className="page-head">
        <h1>Activity</h1>
        <p>{E.length
          ? `${shown.length} of ${E.length} events, newest first.`
          : 'No events yet. Spend, reservations, increase requests and approvals from real sessions are listed here, newest first.'}</p>
      </header>
      {E.length > 0 && (
        <>
          <div className="filters" role="group" aria-label="Filter by kind">
            <Filter on={active === 'all'} onClick={() => setKind('all')} label="All" count={E.length} />
            {kinds.map((k) => <Filter key={k} on={active === k} onClick={() => setKind(k)} label={KIND[k] || k} count={counts[k]} />)}
          </div>
          <section className="card" aria-label="Cost of each request">
            <div className="card-h"><h2>Cost of each request</h2></div>
            <Seismo events={shown} all={E} ledgers={d.ledgers} height={200} />
          </section>
          <ol className="card feed">
            {groupEvents(shown).map((g) => {
              const oldest = g.items[g.items.length - 1];
              return <Row key={`${g.kind}-${g.issueKey}-${oldest.at}-${oldest.requestId || oldest.id || ''}`} g={g} />;
            })}
          </ol>
        </>
      )}
    </>
  );
}

function Filter({ on, onClick, label, count }) {
  return (
    <button type="button" className="filter" aria-pressed={on} onClick={onClick}>
      {label} <span className="num">{count}</span>
    </button>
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
        ) : <p className="meta"><EventMeta e={first} /></p>}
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
    default: return <>{g.kind} on {key}</>;
  }
}
