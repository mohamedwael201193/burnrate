#!/usr/bin/env node
// Replay the recorded whole-session hook stop (docs/evidence/hook-session.json)
// through the production ledger functions and the hook's own isOver, and print
// the overshoot:  npm run replay
// It then replays the same requests against caps nobody set, to choose the next
// budget from evidence:  npm run replay -- --cap 0.005   (or a list: 0.002,0.005)
// The spend figures are real Claude Code costs recorded on the LOCAL HARNESS
// against a deliberately tiny budget. Not live Forge, and not a saving.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { emptyLedger, setBudget, applyPoints, requestIncrease, approveIncrease, summary, simulateCap } from '../src/budget.js';
import { isOver } from '../hooks/burnrate-hook.mjs';

const round = (n) => Math.round(n * 1e8) / 1e8;
const usd = (n) => `$${n.toFixed(8)}`;
const RECORDING = new URL('../docs/evidence/hook-session.json', import.meta.url);

const readRecording = () => JSON.parse(readFileSync(RECORDING, 'utf8'));

// $0.0012 is the budget the session really ran under; the rest were never set.
export const WHAT_IF_CAPS = [0.0012, 0.002, 0.004, 0.006, 0.01];
export function whatIf(caps = WHAT_IF_CAPS, recording = readRecording()) {
  const { events, spentUsd } = recording.session.ledgerFinal;
  return caps.map((cap) => {
    const r = simulateCap(events, cap, spentUsd);
    if (!r) throw new Error(`--cap needs amounts above 0, for example --cap 0.002,0.005 (got ${JSON.stringify(cap)})`);
    return r;
  });
}

export function replay(recording = readRecording()) {
  const { session } = recording;
  const { events, increaseRequests } = session.ledgerFinal;
  const l = emptyLedger(session.issue);
  const must = (out) => { if (!out.ok) throw new Error(`replay step refused: ${out.reason}`); return out; };
  const spends = [];
  let approval = null;
  for (const e of events) {
    if (e.kind === 'budget') must(setBudget(l, e.amountUsd, e.who));
    else if (e.kind === 'spend') {
      applyPoints(l, [{ source: 'logs', requestId: e.requestId, model: e.model, costUsd: e.deltaUsd, tokens: e.deltaTokens, sessionId: 'recorded' }], e.at);
      const s = summary(l);
      spends.push({ at: e.at, spentUsd: s.spentUsd, over: isOver(s), reserved: l.events.at(-1).unreserved !== true });
    } else if (e.kind === 'increase-request') {
      must(requestIncrease(l, e.amountUsd, increaseRequests.find((r) => r.id === e.id)?.reason, e.who));
    } else if (e.kind === 'approve') {
      const before = summary(l);
      must(approveIncrease(l, e.id, e.who, e.amountUsd, { approverIsAdmin: e.approverIsAdmin }));
      approval = { index: spends.length, haltedUsd: before.spentUsd, overBefore: isOver(before), overAfter: isOver(summary(l)) };
    } else throw new Error(`unknown recorded event ${e.kind}`);
  }
  const cross = spends.findIndex((s) => s.over);
  if (cross < 0 || !approval) throw new Error('recording has no budget crossing followed by an approval');
  const after = spends.slice(cross + 1, approval.index);
  const final = summary(l);
  const budgetUsd = events.find((e) => e.kind === 'budget').amountUsd;
  return {
    budgetUsd,
    crossedAtRequest: cross + 1,
    crossedAtUsd: spends[cross].spentUsd,
    landedAfterCrossing: after.length,
    addedAfterCrossingUsd: round(approval.haltedUsd - spends[cross].spentUsd),
    secondsAfterCrossing: (Date.parse(after.at(-1)?.at ?? spends[cross].at) - Date.parse(spends[cross].at)) / 1000,
    haltedUsd: approval.haltedUsd,
    haltedMultiple: approval.haltedUsd / budgetUsd,
    overBeforeApproval: approval.overBefore,
    overAfterApproval: approval.overAfter,
    requestsAfterApproval: spends.length - approval.index,
    addedAfterApprovalUsd: round(final.spentUsd - approval.haltedUsd),
    finalUsd: final.spentUsd,
    requests: spends.length,
    claudeReportedUsd: session.phase2.claudeReportedCostUsd,
    requestsWithoutReservation: spends.filter((s) => !s.reserved).length,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = replay();
  const flag = process.argv.indexOf('--cap');
  let caps;
  try { caps = whatIf(flag < 0 ? undefined : String(process.argv[flag + 1] ?? '').split(',')); }
  catch (e) { console.error(e.message); process.exit(1); }
  console.log([
    'Burnrate+ replay of the recorded session (local harness, real Claude Code cost, NOT live Forge)',
    `Budget                          ${usd(r.budgetUsd)}`,
    `Request that crossed it         #${r.crossedAtRequest}, at ${usd(r.crossedAtUsd)}`,
    `Landed after crossing           ${r.landedAfterCrossing} requests, +${usd(r.addedAfterCrossingUsd)} over about ${r.secondsAfterCrossing.toFixed(1)} s`,
    `Where it halted                 ${usd(r.haltedUsd)} (${r.haltedMultiple.toFixed(2)}x budget)`,
    `After human approval            ${r.requestsAfterApproval} requests, +${usd(r.addedAfterApprovalUsd)}`,
    `Final                           ${usd(r.finalUsd)} over ${r.requests} requests (Claude's own total ${usd(r.claudeReportedUsd)})`,
    `Requests without a reservation  ${r.requestsWithoutReservation} of ${r.requests}`,
    'Recorded before the reservation rule became the default: today the hook refuses a tool call until the agent has reserved.',
    'A deliberately tiny budget, so the percentage is not representative. Not a saving: a human approved the rest, and there was no control run.',
    '',
    'What if the budget had been different? The same recorded requests against each cap:',
    ...caps.map((c) => `Cap ${usd(c.capUsd)}  ${c.reached
      ? `reached at request ${c.eventIndex} of ${c.events} (${usd(c.reachedAtUsd)}); ${c.eventsAfter} more requests, +${usd(c.afterUsd)}, landed after it`
      : `not reached; the recording ends at ${usd(c.totalUsd)}`}`),
    'Use it to choose the next budget. Not a saving: with less budget the agent might have asked for more, and a person might have approved it.',
  ].join('\n'));
}
