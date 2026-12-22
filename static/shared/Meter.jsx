import React from 'react';
import { fmtUsd } from '../../src/budget.js';

// The one figure of this product: a tick scale with a limit post.
// Linear, 0 to 130% of budget. The post stands at 100%, in the same place on every meter, so
// a stack of meters reads as one line. Past 130% the scale ends and an arrow says so.
// Lit = spent, half-height blue = held by the agent and not spent, red = past the limit.
export const SCALE_MAX = 130;
const at = (pct) => Math.min(100, Math.max(0, (pct / SCALE_MAX) * 100));

// Spend as a percentage of budget. null: nothing to compare. Infinity: spend on a zero budget.
export function usedPct({ budgetUsd, spentUsd }) {
  if (budgetUsd > 0) return (spentUsd / budgetUsd) * 100;
  return spentUsd > 0 ? Infinity : null;
}

// Printed percentage. Rounding never hides which side of the limit an issue is on.
export function pctText(x) {
  const pct = usedPct(x);
  if (pct == null) return '0%';
  if (pct === Infinity) return 'No budget';
  if (pct > 100 && Math.round(pct) <= 100) return 'Over 100%';
  if (pct < 100 && Math.round(pct) >= 100) return '99%';
  if (pct > 0 && pct < 1) return '<1%';
  return `${Math.round(pct).toLocaleString('en-US')}%`;
}

export default function Meter({ budgetUsd, spentUsd, reservedUsd = 0, verdict, size = 'md', loading = false }) {
  const pct = loading ? null : usedPct({ budgetUsd, spentUsd });
  const nobudget = pct === Infinity;
  const spent = pct == null ? 0 : Math.min(pct, 1e6);
  const held = !loading && budgetUsd > 0 ? ((reservedUsd || 0) / budgetUsd) * 100 : 0;
  // A sliver of real spend must still light one tick.
  const lit = spent > 0 ? Math.max(1.2, at(spent)) : 0;
  const label = loading ? 'Loading budget'
    : budgetUsd > 0
      ? `Spent ${fmtUsd(spentUsd)} of ${fmtUsd(budgetUsd)} budget, ${pctText({ budgetUsd, spentUsd })}${reservedUsd > 0 ? `, ${fmtUsd(reservedUsd)} held` : ''}. ${verdict === 'over' ? 'At or past the limit.' : 'Under the limit.'}`
      : spentUsd > 0 ? `No budget. ${fmtUsd(spentUsd)} spent.` : 'No budget set.';
  return (
    <span
      className={`mt mt-${size}${verdict === 'over' ? ' over' : ''}${nobudget ? ' nobudget' : ''}${loading ? ' loading' : ''}`}
      role="img"
      aria-label={label}
      style={{ '--at': `${lit}%`, '--to': `${at(spent + held)}%` }}
    >
      <i className="mt-comb mt-off" />
      {held > 0 && <i className="mt-comb mt-held" />}
      <i className="mt-comb mt-on" />
      <i className="mt-post" />
      {!nobudget && spent > SCALE_MAX && <i className="mt-over" aria-hidden="true">&gt;</i>}
    </span>
  );
}

// Labels under a meter. `limit` prints the budget next to the post.
export function Scale({ budgetUsd }) {
  return (
    <div className="scale" aria-hidden="true">
      <span>0</span>
      <span style={{ left: `${at(50)}%` }}>50%</span>
      <span className="lim">{budgetUsd > 0 ? `Limit ${fmtUsd(budgetUsd)}` : 'Limit'}</span>
    </div>
  );
}

// A number that is unknown is not zero: no agent has reported any cost on this issue yet.
export const costUnknown = (x) => x?.costReported === false && !(x?.spentUsd > 0);

