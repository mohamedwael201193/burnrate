import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { usd, when } from '../../shared/lib.jsx';

// Pending increase requests for one ledger, from whichever shape getDashboard sent:
// the top-level `queue` list (authoritative, oldest first, issueKey per row),
// per-ledger `increaseRequests`, or a top-level `increaseRequests` list. Returns
// null when none of those fields exists, so the caller can fall back to the
// increase-request events already in the feed. A row with no status is treated as
// pending (a pending-only list); any other status is history, not queue.
export function pendingRequests(ledger, dashboard) {
  const pick = (list) => (Array.isArray(list)
    ? list.filter((r) => r && r.issueKey === ledger.issueKey)
    : null);
  const own = Array.isArray(ledger?.increaseRequests) ? ledger.increaseRequests : null;
  const src = pick(dashboard?.queue) ?? own ?? pick(dashboard?.increaseRequests);
  if (!src) return null;
  return src.filter((r) => r && r.id && (!r.status || r.status === 'pending') && Number(r.amountUsd) > 0);
}

// Approve / approve-part / reject controls for one issue's pending requests.
// Full and partial both go through approveForIssue with the amount being granted;
// reject through rejectForIssue. Ids are sent, never shown. On success the parent
// refreshes the dashboard; on failure the backend's reason stays next to the row.
export function RequestQueue({ issueKey, requests, refresh, onDone }) {
  const [busy, setBusy] = useState(null); // request id being decided
  const [msg, setMsg] = useState(null);
  const [partial, setPartial] = useState({}); // request id -> typed amount

  const act = async (r, kind, amountUsd) => {
    setBusy(r.id);
    setMsg(null);
    try {
      const out = kind === 'reject'
        ? await invoke('rejectForIssue', { issueKey, id: r.id })
        : await invoke('approveForIssue', { issueKey, id: r.id, amountUsd });
      if (out?.ok === false) throw new Error(out.reason || out.error || 'The backend refused that.');
      const text = kind === 'reject'
        ? `Rejected the +${usd(r.amountUsd)} request on ${issueKey}.`
        : `Approved +${usd(amountUsd)} on ${issueKey}${amountUsd < r.amountUsd ? ` (asked +${usd(r.amountUsd)})` : ''}.`;
      setMsg({ text });
      onDone?.(text);
      await refresh?.();
    } catch (e) {
      setMsg({ bad: true, text: `Could not ${kind === 'reject' ? 'reject' : 'approve'} on ${issueKey}: ${String(e?.message || e)}` });
    }
    setBusy(null);
  };

  const approvePart = (r) => {
    const v = Number(partial[r.id]);
    if (!Number.isFinite(v) || v <= 0) {
      setMsg({ bad: true, text: `Type an amount above $0 to approve part of the +${usd(r.amountUsd)} request.` });
      return;
    }
    if (v > r.amountUsd) {
      setMsg({ bad: true, text: `That is more than the +${usd(r.amountUsd)} asked. Approve the full request, or type a smaller part.` });
      return;
    }
    act(r, 'approve', v);
  };

  if (!requests?.length && !msg) return null;
  return (
    <div className="queue">
      {msg && <p className={`q-msg${msg.bad ? ' err' : ''}`} role="status">{msg.text}</p>}
      <ul className="q-list">
        {(requests || []).map((r) => (
          <li key={r.id} className="q-row">
            <p className="num">
              <span className="ask-amt">+{usd(r.amountUsd)}</span>{' '}
              <span className="muted">asked by {r.who || 'agent'}{r.at ? `, ${when(r.at)}` : ''}</span>
            </p>
            {r.reason && <p className="q-why">&ldquo;{r.reason}&rdquo;</p>}
            <div className="q-controls">
              <button type="button" className="btn small primary" disabled={busy != null} onClick={() => act(r, 'approve', r.amountUsd)}>
                {busy === r.id ? 'Working…' : `Approve +${usd(r.amountUsd)}`}
              </button>
              <span className="q-part">
                <span className="muted" aria-hidden="true">$</span>
                <input
                  inputMode="decimal"
                  aria-label={`Partial amount for the +${usd(r.amountUsd)} request on ${issueKey}, in USD`}
                  placeholder="Part"
                  value={partial[r.id] || ''}
                  disabled={busy != null}
                  onChange={(e) => setPartial({ ...partial, [r.id]: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && approvePart(r)}
                />
                <button type="button" className="btn small" disabled={busy != null} onClick={() => approvePart(r)}>Approve part</button>
              </span>
              <button type="button" className="btn small danger" disabled={busy != null} onClick={() => act(r, 'reject')}>
                Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
