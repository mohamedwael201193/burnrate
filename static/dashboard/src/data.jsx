import React from 'react';
import { router } from '@forge/bridge';
import { needsPerson } from '../../../src/budget.js';
import { gateText, usedPct } from '../../shared/lib.jsx';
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

// Focal issue: the issue with the oldest pending request, otherwise the highest percentage used.
export function focalKey(rows, items) {
  const first = items
    .filter((i) => i.asks.length)
    .map((i) => ({ key: i.issueKey, at: Math.min(...i.asks.map((a) => +new Date(a.at) || Infinity)) }))
    .sort((a, b) => a.at - b.at)[0];
  return first?.key ?? rows[0]?.issueKey ?? null;
}

// Heading and second line of Overview, first match wins.
export function headline(rows, focal, asks) {
  const k = focal.issueKey;
  const others = rows.filter((x) => x.verdict === 'over' && x.issueKey !== k).length;
  const more = others ? ` and ${others} more` : '';
  if (focal.verdict === 'over') {
    return [`${k} hit its limit${more}`, asks ? 'The agent asked for more. A person decides.' : gateText(focal)];
  }
  if (asks) return [`${k} is asking for more`, focal.verdict === 'unconfigured' ? 'No budget is set on it yet.' : 'Spend is still inside the budget.'];
  if (focal.verdict === 'at-risk') return [`${k} is close to its limit`, 'Open reservations would take it past budget.'];
  const unconfirmed = rows.find(needsPerson);
  return ['Every ticket is under its limit', unconfirmed ? `${unconfirmed.issueKey} needs a person to confirm what the agent spent.` : 'No issue is waiting for a person.'];
}

// The latest things that were not spend, without the request still waiting in the dock.
export function decisions(events, pendingIds, n = 5) {
  return events.filter((e) => e.kind !== 'spend' && !(e.kind === 'increase-request' && pendingIds.has(e.id))).slice(0, n);
}
