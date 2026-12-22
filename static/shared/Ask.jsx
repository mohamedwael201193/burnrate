import React, { useState } from 'react';
import { fmtUsd } from '../../src/budget.js';
import MoneyField from './MoneyField.jsx';

// The one decision. Waiting -> working -> refused (backend words, verbatim) or gone (the parent prints the receipt).
// onReject / onPart are optional; the panel and the dashboard both pass them.
export default function Ask({ request: r, issueKey, busy, refused, onApprove, onReject, onPart, when, more, unblock }) {
  const [all, setAll] = useState(false);
  const [part, setPart] = useState(null); // null: closed; string: typed amount
  const [bad, setBad] = useState(null);
  const long = (r.reason || '').length > 140;
  const cheaper = unblock?.needed && unblock.requestedWouldUnblock !== false && unblock.savingVsRequestedUsd > 0;

  const approvePart = () => {
    const v = Number(part);
    if (!Number.isFinite(v) || v <= 0) return setBad(`Type an amount above $0 to approve part of the +${fmtUsd(r.amountUsd)} request.`);
    if (v > r.amountUsd) return setBad(`That is more than the +${fmtUsd(r.amountUsd)} asked. Approve the full request, or type a smaller part.`);
    setBad(null);
    return onPart(v);
  };

  return (
    <div className="ask" aria-label={`Increase request on ${issueKey}`} role="group">
      <div>
        <p className="ask-amt">+{fmtUsd(r.amountUsd)}</p>
        <p className="ask-who num">Asked by {r.who || 'agent'}{r.at ? `, ${when(r.at)}` : ''}</p>
      </div>
      {r.reason && (
        <div>
          <p className={`ask-why${all ? '' : ' clamp'}`}>{r.reason}</p>
          {long && <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : 'Read all'}</button>}
        </div>
      )}
      {/* keys first, the arithmetic behind them after: the decision never sits below the fold */}
      {part == null ? (
        <div className="ask-keys">
          <button type="button" className="btn primary big wide" disabled={busy} onClick={() => onApprove()}>{busy ? 'Approving' : `Approve +${fmtUsd(r.amountUsd)}`}</button>
          {onPart && cheaper && (
            <button type="button" className="btn wide" disabled={busy} onClick={() => onPart(unblock.grantUsd)}>Approve cheapest +{fmtUsd(unblock.grantUsd)}</button>
          )}
          {onPart && <button type="button" className={`btn${onReject ? '' : ' wide'}`} disabled={busy} onClick={() => setPart('')}>Approve part</button>}
          {onReject && <button type="button" className="btn danger" disabled={busy} onClick={onReject}>Reject</button>}
        </div>
      ) : (
        <div className="ask-part">
          <MoneyField
            autoFocus
            value={part} onChange={setPart} onSubmit={approvePart} disabled={busy}
            ariaLabel={`Partial amount for the +${fmtUsd(r.amountUsd)} request on ${issueKey}, in USD`}
            placeholder="Part of the request"
            presets={[...new Set([unblock?.grantUsd, Math.round(r.amountUsd * 50) / 100, r.amountUsd].filter((v) => v > 0))]}
            preview={Number(part) > 0 && Number(part) <= r.amountUsd
              ? <>Grants <b>+{fmtUsd(Number(part))}</b> of the +{fmtUsd(r.amountUsd)} asked. The rest stays ungranted.</>
              : null}
          />
          <div className="ask-keys">
            <button type="button" className="btn primary" disabled={busy} onClick={approvePart}>{busy ? 'Approving' : 'Approve part'}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => { setPart(null); setBad(null); }}>Back</button>
          </div>
        </div>
      )}
      {(bad || refused) && <p className="ask-no" role="alert">{bad || refused}</p>}
      {r.identityVerified === false && <p className="ask-tip">Burnrate could not confirm who asked, so only a project admin can approve.</p>}
      {unblock?.needed && unblock.requestedWouldUnblock === false && (
        <p className="ask-tip">Even the full +{fmtUsd(r.amountUsd)} leaves this over budget: unblocking Done needs <b>+{fmtUsd(unblock.grantUsd)}</b>.</p>
      )}
      {cheaper && (
        <p className="ask-tip">
          Cheapest unblock: <b>+{fmtUsd(unblock.grantUsd)}</b> leaves {fmtUsd(unblock.headroomUsd)} and keeps {fmtUsd(unblock.savingVsRequestedUsd)} ungranted.
          Done passes; the agent gets almost no room to keep working.
          {unblock.coverHoldsUsd ? ` Covering open holds too needs +${fmtUsd(unblock.coverHoldsUsd)}.` : ''}
        </p>
      )}
      {more}
    </div>
  );
}
