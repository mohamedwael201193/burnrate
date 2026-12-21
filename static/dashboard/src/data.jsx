import React from 'react';
import { router } from '@forge/bridge';
import { usedPct } from '../../shared/lib.jsx';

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

// Requests still waiting for a person, per issue. The count comes from the ledger. Amount and author are only shown
// when the matching increase-request event is in the feed (it may have been cut off): never guessed.
export function waiting(ledgers, events) {
  const approved = new Set(events.filter((e) => e.kind === 'approve').map((e) => `${e.issueKey}|${e.id}`));
  return ledgers.filter((x) => x.pendingIncreases > 0).map((x) => ({
    issueKey: x.issueKey,
    title: x.title,
    count: x.pendingIncreases,
    asks: events
      .filter((e) => e.kind === 'increase-request' && e.issueKey === x.issueKey && !approved.has(`${x.issueKey}|${e.id}`))
      .slice(0, x.pendingIncreases),
  }));
}
