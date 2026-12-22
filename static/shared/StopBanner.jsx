import React from 'react';
import { Glyph } from './Glyphs.jsx';

// The recorded hook denial, from summary.lastStop (amounts stamped server-side from the ledger when the
// hook POSTed to burnrate/stop): which tool was stopped, at what spend, and that approval is a person's.
export function stopText(stop) {
  return stop ? `Agent stopped before ${stop.tool}` : null;
}

export default function StopBanner({ x, issueKey, usd, when }) {
  const stop = x?.lastStop;
  if (!stop) return null;
  const count = Number(x.stopCount) > 1 ? ` ${x.stopCount} stops recorded.` : '';
  const now = x.verdict === 'over'; // after a person approves, the record stays but stops shouting
  return (
    <p className={`stopped${now ? '' : ' past'}`} role={now ? 'alert' : 'note'}>
      <Glyph name="lock" size={20} />
      <span>
        <b>{stopText(stop)}{issueKey ? ` on ${issueKey}` : ''} — {usd(stop.spentUsd)} of {usd(stop.budgetUsd)} spent.</b>{' '}
        {stop.sample ? 'Recorded against SAMPLE data. ' : ''}
        The hook denied that tool call{stop.at ? ` ${when(stop.at)}` : ''}.{count}
      </span>
    </p>
  );
}
