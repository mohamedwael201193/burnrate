import React from 'react';
import { Glyph } from './Glyphs.jsx';

// Where this budget is in its story. Five stops, each from a real event with its time;
// a stop without an event says so, nothing is inferred.
export default function Journey({ x, events, truncated = false, when }) {
  const own = events.filter((e) => !e.issueKey || e.issueKey === x.issueKey); // newest first
  const oldest = (kind) => [...own].reverse().find((e) => e.kind === kind)?.at;
  const latest = (kind) => own.find((e) => e.kind === kind)?.at;
  const none = truncated ? 'Not in recent events' : 'Not yet';
  const asked = latest('increase-request');
  const approved = latest('approve');
  const waiting = x.pendingIncreases > 0;
  const stops = [
    ['Budget set', oldest('budget'), x.budgetUsd > 0 ? 'Set, time not in recent events' : none],
    ['Agent reserves', oldest('reserve'), none],
    ['Cost lands', oldest('spend'), none],
    ['Over the limit', x.overBudgetAt || x.lastStop?.at, x.verdict === 'over' ? 'Now' : none],
    ['A person decides', waiting ? null : approved || latest('reject'), waiting ? `Waiting since ${when(asked)}` : none],
  ];
  return (
    <ol className="jr" aria-label={`Progress of the budget on ${x.issueKey}`}>
      {stops.map(([name, at, missing], i) => {
        const now = i === 4 ? waiting : i === 3 && x.verdict === 'over' && !at;
        const done = !now && !!at;
        return (
          <li key={name} className={done ? `done${i === 3 ? ' hit' : ''}` : now ? 'now' : ''} style={{ '--i': i }}>
            {done && <Glyph name={i === 3 ? 'close' : 'check'} size={16} className="tick" />}
            <b>{name}</b>
            <span className="num">{at ? when(at) : missing}</span>
          </li>
        );
      })}
    </ol>
  );
}
