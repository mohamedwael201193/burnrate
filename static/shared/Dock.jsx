import React, { useState } from 'react';
import { fmtUsd } from '../../src/budget.js';

// The one decision. Waiting -> working -> refused (backend words, verbatim) or gone (the parent prints the receipt).
// onReject / onPart are optional: the issue panel resolver has neither.
export default function Dock({ request: r, issueKey, busy, refused, onApprove, onReject, onPart, when, more }) {
  const [all, setAll] = useState(false);
  const [part, setPart] = useState(null); // null: closed; string: typed amount
  const [bad, setBad] = useState(null);
  const long = (r.reason || '').length > 110;

  const approvePart = () => {
    const v = Number(part);
    if (!Number.isFinite(v) || v <= 0) return setBad(`Type an amount above $0 to approve part of the +${fmtUsd(r.amountUsd)} request.`);
    if (v > r.amountUsd) return setBad(`That is more than the +${fmtUsd(r.amountUsd)} asked. Approve the full request, or type a smaller part.`);
    setBad(null);
    return onPart(v);
  };

  return (
    <div className="dock" aria-label={`Increase request on ${issueKey}`} role="group">
      <div className="dock-what">
        <p className="dock-top num">
          <span className="dock-amt">+{fmtUsd(r.amountUsd)}</span>
          <span className="muted">asked by {r.who || 'agent'}{r.at ? `, ${when(r.at)}` : ''}</span>
        </p>
        {r.identityVerified === false && <p className="muted">Requester identity not verified: only a project admin can approve.</p>}
        {r.reason && <p className={`dock-why${all ? '' : ' clamp'}`}>&ldquo;{r.reason}&rdquo;</p>}
        {long && <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : 'Read all'}</button>}
        {more}
      </div>
      <div className="dock-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => onApprove()}>
          {busy ? 'Approving' : `Approve +${fmtUsd(r.amountUsd)}`}
        </button>
        {onPart && (part == null
          ? <button type="button" className="link" disabled={busy} onClick={() => setPart('')}>Approve part</button>
          : (
            <span className="field">
              <span className="muted" aria-hidden="true">$</span>
              <input
                autoFocus
                inputMode="decimal"
                aria-label={`Partial amount for the +${fmtUsd(r.amountUsd)} request on ${issueKey}, in USD`}
                value={part}
                disabled={busy}
                onChange={(e) => setPart(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && approvePart()}
              />
              <button type="button" className="btn" disabled={busy} onClick={approvePart}>Approve part</button>
            </span>
          ))}
        {onReject && <button type="button" className="link err" disabled={busy} onClick={onReject}>Reject</button>}
      </div>
      {(bad || refused) && <p className="dock-refused" role="alert">{bad || refused}</p>}
    </div>
  );
}
