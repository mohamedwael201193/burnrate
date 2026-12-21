import React from 'react';
import { router } from '@forge/bridge';
import { usedPct } from '../../shared/lib.jsx';
import { pendingRequests } from './Queue.jsx';

// Small helpers shared by the dashboard views. All of them only read what getDashboard returned.

export const sum = (rows, key) => rows.reduce((s, x) => s + (x[key] || 0), 0);

// Most used first. A zero budget with spend sorts above everything; ties go to the larger spend.
export function byUse(ledgers) {
  const use = (x) => usedPct(x) ?? -1;
  return [...ledgers].sort((a, b) => {
    const ua = use(a);
    const ub = use(b);
    if (ua !== ub) return ub > ua ? 1 : -1;
    return b.spentUsd - a.spentUsd || String(a.issueKey).localeCompare(String(b.issueKey));
  });
}

export const openIssue = (key) => (e) => {
  e.preventDefault();
  try { router.open(`/browse/${key}`); } catch { /* dev */ }
};

export function KeyLink({ k }) {
  return <a className="key" href={`/browse/${k}`} onClick={openIssue(k)}>{k}</a>;
}

// Requests still waiting for a person, per issue. The queue rows come from the
// ledger's increaseRequests when getDashboard sends them (authoritative status);
// until then they fall back to increase-request events in the feed that no approve
// event has closed. The count is the ledger's pendingIncreases either way, and an
// amount is only shown when a real request row carries it: never guessed.
export function waiting(ledgers, events, dashboard) {
  const closed = new Set(
    events.filter((e) => e.kind === 'approve' || e.kind === 'reject').map((e) => `${e.issueKey}|${e.id}`),
  );
  return ledgers.flatMap((x) => {
    const asks = pendingRequests(x, dashboard) ?? events
      .filter((e) => e.kind === 'increase-request' && e.issueKey === x.issueKey && e.id && !closed.has(`${x.issueKey}|${e.id}`))
      .slice(0, x.pendingIncreases || 0);
    const count = Math.max(x.pendingIncreases || 0, asks.length);
    return count > 0 ? [{ issueKey: x.issueKey, title: x.title, count, asks }] : [];
  });
}
