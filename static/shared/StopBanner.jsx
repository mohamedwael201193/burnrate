import React from 'react';
import { Glyph } from './Glyphs.jsx';

// The recorded hook denial, from summary.lastStop (amounts stamped server-side
// from the ledger when the hook POSTed to burnrate/stop). One sentence a human
// can act on: which tool was stopped, at what spend, and that approval is theirs.
export function stopText(stop) {
  if (!stop) return null;
  return `Agent stopped before ${stop.tool}`;
}

export default function StopBanner({ x, issueKey, usd, when }) {
  const stop = x?.lastStop;
  if (!stop) return null;
  const count = Number(x.stopCount) > 1 ? ` · ${x.stopCount} stops recorded` : '';
  return (
    <p className="stop-banner" role="alert">
      <Glyph name="lock" size={16} />
      <span>
        <b>{stopText(stop)}{issueKey ? ` on ${issueKey}` : ''} — {usd(stop.spentUsd)} of {usd(stop.budgetUsd)} spent.</b>{' '}
        {stop.sample ? 'Recorded against SAMPLE data. ' : ''}
        The hook denied that tool call{stop.at ? ` ${when(stop.at)}` : ''}{count}. Only a person can approve more budget.
      </span>
    </p>
  );
}
