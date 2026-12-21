import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { Dock, usd, when } from '../../shared/lib.jsx';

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

// The decision dock for one issue's oldest request. Full and partial both go through approveForIssue with
// the amount being granted; reject through rejectForIssue. Ids are sent, never shown. The resolver's answer
// goes up to the parent, which prints the receipt. A refusal stays in the dock, verbatim.
export function DecisionDock({ issueKey, request: r, refresh, onApproved, onRejected, more, unblock }) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(null);

  const act = async (kind, amountUsd) => {
    setBusy(true);
    setRefused(null);
    try {
      const out = kind === 'reject'
        ? await invoke('rejectForIssue', { issueKey, id: r.id })
        : await invoke('approveForIssue', { issueKey, id: r.id, amountUsd });
      if (out?.ok === false) throw new Error(out.reason || out.error || 'The backend refused that.');
      if (kind === 'reject') onRejected?.(`Rejected the +${usd(r.amountUsd)} request on ${issueKey}.`);
      else onApproved?.({ issueKey, ...out });
      await refresh?.();
    } catch (e) {
      setRefused(String(e?.message || e));
    }
    setBusy(false);
  };

  return (
    <Dock
      request={r}
      issueKey={issueKey}
      busy={busy}
      refused={refused}
      when={when}
      more={more}
      unblock={unblock}
      onApprove={() => act('approve', r.amountUsd)}
      onPart={(v) => act('approve', v)}
      onReject={() => act('reject')}
    />
  );
}
