import React, { useState } from 'react';
import { fmtUsd } from '../../src/budget.js';
import MoneyField from './MoneyField.jsx';

// The one decision. Waiting -> working -> refused (backend words, verbatim) or gone (the parent prints the receipt).
// onReject / onPart are optional; the panel and the dashboard both pass them.
export default function Dock({ request: r, issueKey, busy, refused, onApprove, onReject, onPart, when, more, unblock }) {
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
        {unblock?.needed && (unblock.requestedWouldUnblock === false
          ? <p className="muted">Even the full +{fmtUsd(r.amountUsd)} leaves this over budget: unblocking Done needs +{fmtUsd(unblock.grantUsd)}.</p>
          : unblock.savingVsRequestedUsd > 0 && (
            <p className="muted">
              Cheapest unblock: +{fmtUsd(unblock.grantUsd)} leaves {fmtUsd(unblock.headroomUsd)} and keeps {fmtUsd(unblock.savingVsRequestedUsd)} ungranted.
              Done passes; the agent gets almost no room to keep working.
              {unblock.coverHoldsUsd ? ` Covering open holds too needs +${fmtUsd(unblock.coverHoldsUsd)}.` : ''}
            </p>
          ))}
        {more}
      </div>
      <div className="dock-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => onApprove()}>
          <span className="gate-ico" aria-hidden="true" />
          {busy ? 'Approving' : `Approve +${fmtUsd(r.amountUsd)}`}
        </button>
        {onPart && unblock?.needed && unblock.savingVsRequestedUsd > 0 && (
          <button type="button" className="btn ghost-ember" disabled={busy} onClick={() => onPart(unblock.grantUsd)}>
            Approve cheapest +{fmtUsd(unblock.grantUsd)} <small>keeps {fmtUsd(unblock.savingVsRequestedUsd)} ungranted</small>
          </button>
        )}
        {onPart && part == null && (
          <button type="button" className="btn" disabled={busy} aria-expanded="false" onClick={() => setPart('')}>Approve part…</button>
        )}
        {onReject && <button type="button" className="btn danger-ghost" disabled={busy} onClick={onReject}>Reject</button>}
        {onPart && part != null && (
          <div className="dock-part">
            <MoneyField
              compact autoFocus
              value={part} onChange={setPart} onSubmit={approvePart} disabled={busy}
              ariaLabel={`Partial amount for the +${fmtUsd(r.amountUsd)} request on ${issueKey}, in USD`}
              placeholder="Part of the request"
              presets={[...new Set([unblock?.grantUsd, Math.round(r.amountUsd * 50) / 100, r.amountUsd].filter((v) => v > 0))]}
              meter={Number(part) > 0 ? Number(part) / r.amountUsd : null}
              preview={Number(part) > 0 && Number(part) <= r.amountUsd
                ? <>Grants <b>+{fmtUsd(Number(part))}</b> of the +{fmtUsd(r.amountUsd)} asked; the rest stays ungranted.</>
                : null}
            />
            <button type="button" className="btn primary" disabled={busy} onClick={approvePart}>
              <span className="gate-ico" aria-hidden="true" />Approve part
            </button>
          </div>
        )}
      </div>
      {(bad || refused) && <p className="dock-refused" role="alert">{bad || refused}</p>}
    </div>
  );
}
