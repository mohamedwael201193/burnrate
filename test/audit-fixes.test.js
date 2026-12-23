// Audit F-05..F-08 probes (idea-phase/FINAL-BURNRATE-AUDIT.md), as tests:
// phantom budget, accounting drops/undercounts, eviction of open/pending
// rows, and exact-budget disagreement between verdict, hook and validator.
import { test } from 'node:test';
import assert from 'node:assert';
import {
  emptyLedger, normalizeLedger, applyPoints, reserve, release, requestIncrease,
  approveIncrease, setBudget, verdict, summary, projectCapInfo, isBudgetSet,
  MAX_PENDING_INCREASES, clearSampleLedger,
} from '../src/budget.js';
import { parseOtlpLogs } from '../src/otel.js';
import { validate, budgetAdmin } from '../src/resolvers.js';
import { callTool } from '../src/mcp.js';
import { decide, isOver } from '../hooks/burnrate-hook.mjs';
import { accountsIn } from '../src/privacy.js';
import { buildIngestPayload, PLAN } from '../scripts/seed-sample.mjs';
import { proven } from './helpers/sealed.js';

const logPt = (o) => ({ source: 'logs', sessionId: 's1', requestId: 'req-1', costUsd: 0.1, tokens: 10, model: 'm', ...o });
const metPt = (o) => ({ source: 'metrics', sessionId: 's1', metric: 'cost', type: '', model: 'm', temporality: 'delta', value: 0, startNano: '', timeNano: '', ...o });

// --- F-06a: id-less log events are counted, not deduped into one ------------
test('F-06a: two log records without request_id both count; parser synthesises identity only from present fields', () => {
  const payload = { resourceLogs: [{ resource: { attributes: [{ key: 'jira.issue', value: { stringValue: 'BURN-1' } }] },
    scopeLogs: [{ logRecords: [0.1, 0.1].map((cost) => ({ body: { stringValue: 'claude_code.api_request' },
      attributes: [{ key: 'cost_usd', value: { doubleValue: cost } }, { key: 'session.id', value: { stringValue: 's1' } }] })) }] }] };
  const points = parseOtlpLogs(payload);
  assert.deepEqual(points.map((p) => p.requestId), [null, null]); // never 'undefined|undefined'
  const l = emptyLedger('BURN-1', 5);
  const out = applyPoints(l, points);
  assert.equal(l.spentUsd, 0.2);
  assert.equal(out.duplicates, 0);
  // A real request_id still dedupes on retry.
  applyPoints(l, [logPt({})]);
  const retry = applyPoints(l, [logPt({})]);
  assert.equal(retry.duplicates, 1);
  assert.equal(l.spentUsd, 0.3);
});

// --- F-06b: cumulative marks are per model ----------------------------------
test('F-06b: interleaved cumulative cost for two models in one session records the full total', () => {
  const l = emptyLedger('BURN-1', 100);
  const c = (model, value, timeNano) => metPt({ model, value, timeNano, temporality: 'cumulative' });
  applyPoints(l, [c('opus', 1.0, '1'), c('haiku', 0.5, '2'), c('opus', 1.2, '3'), c('haiku', 0.6, '4')]);
  assert.equal(l.spentUsd, 1.8); // was $1.20 when the mark ignored the model
});

// --- F-06c: id-less sessions take no source lock ----------------------------
test('F-06c: spend under sessionId unknown via logs does not block later unknown metrics (and vice versa)', () => {
  const l = emptyLedger('BURN-1', 100);
  applyPoints(l, [logPt({ sessionId: 'unknown', requestId: 'r1', costUsd: 0.5 })]);
  const out = applyPoints(l, [metPt({ sessionId: 'unknown', value: 0.25, timeNano: '9' })]);
  assert.equal(out.skippedOtherSource, 0);
  assert.equal(l.spentUsd, 0.75);
  assert.equal(l.sessionSrc.unknown, undefined);
  // A named session still locks to its first source.
  applyPoints(l, [logPt({ sessionId: 'named', requestId: 'r2', costUsd: 0.1 })]);
  const skipped = applyPoints(l, [metPt({ sessionId: 'named', value: 0.1, timeNano: '10' })]);
  assert.equal(skipped.skippedOtherSource, 1);
});

// --- F-06d: untimestamped datapoint retries dedupe --------------------------
test('F-06d: a delta datapoint without timeNano dedupes on retry instead of double-counting', () => {
  const l = emptyLedger('BURN-1', 100);
  const pt = metPt({ value: 0.4 }); // no timeNano
  applyPoints(l, [pt]);
  const retry = applyPoints(l, [{ ...pt }]);
  assert.equal(retry.duplicates, 1);
  assert.equal(l.spentUsd, 0.4);
  // Same instant, same value, different model is a different datapoint.
  applyPoints(l, [metPt({ value: 0.4, model: 'other', timeNano: '5' }), metPt({ value: 0.4, model: 'm', timeNano: '5' })]);
  assert.equal(l.spentUsd, 1.2);
});

// --- F-07: eviction never frees open money or deletes pending asks ----------
test('F-07: the 101st reserve refuses instead of evicting an open reservation', () => {
  const l = emptyLedger('BURN-1', 10000);
  for (let i = 0; i < 100; i++) assert.equal(reserve(l, 1).ok, true);
  const refused = reserve(l, 1);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /never evicted/);
  assert.equal(summary(l).reservedUsd, 100); // nothing silently freed
  assert.equal(release(l, 'res-1').ok, true); // the oldest is still releasable
  assert.equal(reserve(l, 1).ok, false); // released, but no cost reported for it yet: still not evicted
  l.reservations[0].reportedAt = new Date().toISOString();
  assert.equal(reserve(l, 1).ok, true); // closed and reported row pruned to make room
});

test('F-07: pending increase requests are capped and never evicted; identical asks dedupe', () => {
  const l = emptyLedger('BURN-1', 5);
  for (let i = 0; i < MAX_PENDING_INCREASES; i++) assert.equal(requestIncrease(l, 1, `ask ${i}`).ok, true);
  const refused = requestIncrease(l, 2, 'one more');
  assert.equal(refused.ok, false);
  assert.equal(summary(l).pendingIncreases, MAX_PENDING_INCREASES);
  assert.equal(l.increaseRequests[0].id, 'inc-1'); // oldest pending ask survives
  const again = requestIncrease(l, 1, 'ask 0');
  assert.deepEqual([again.ok, again.deduped, again.request.id], [true, true, 'inc-1']);
  assert.equal(l.increaseRequests.length, MAX_PENDING_INCREASES);
});

test('F-07: a deduped identical request posts no second Jira comment', async () => {
  const db = new Map(); const comments = [];
  const deps = {
    load: async (k) => db.get(k) || emptyLedger(k, 5),
    save: async (l) => db.set(l.issueKey, l),
    jira: { comment: async (k, t) => comments.push([k, t]) },
  };
  const args = { issueKey: 'BURN-1', amountUsd: 2, reason: 'tests' };
  await callTool('request_increase', args, deps, 'agent', { projectKey: 'BURN' });
  const second = JSON.parse((await callTool('request_increase', args, deps, 'agent', { projectKey: 'BURN' })).content[0].text);
  assert.equal(second.deduped, true);
  assert.equal(comments.length, 1);
});

test('F-07: only the reserving identity (or a privileged human) can release a reservation', () => {
  const l = emptyLedger('BURN-1', 5);
  const { reservationId } = reserve(l, 2, 'acct-owner');
  assert.equal(release(l, reservationId, 'acct-other').ok, false);
  assert.equal(release(l, reservationId, 'mcp-agent').ok, false);
  assert.equal(summary(l).reservedUsd, 2); // still held
  assert.equal(release(l, reservationId, 'acct-owner').ok, true);
  const second = reserve(l, 1, 'mcp-agent').reservationId;
  assert.equal(release(l, second, 'human-1', { privileged: true }).ok, true); // panel path
});

// --- F-08: one exact-budget rule --------------------------------------------
test('F-08: spent exactly at budget is over in verdict, hook and Done validator alike', async () => {
  const l = emptyLedger('BURN-1', 2);
  l.spentUsd = 2;
  assert.equal(verdict(l), 'over');
  assert.equal(summary(l).verdict, 'over');
  assert.equal(isOver(summary(l)), true);
  const deps = { load: async () => l, save: async () => {} };
  const v = await validate({ issue: { key: 'BURN-1' } }, deps);
  assert.equal(v.result, false);
  assert.match(v.errorMessage, /spent \$2\.00 of its \$2\.00/);
  // Just under budget: within everywhere, Done passes.
  const under = proven(emptyLedger('BURN-1', 2)); under.spentUsd = 1.99;
  assert.equal(verdict(under), 'within');
  assert.equal((await validate({ issue: { key: 'BURN-1' } }, { load: async () => under, save: async () => {} })).result, true);
  // Committed exactly at budget (spent + reserved) is not over: reserved work
  // may proceed, but no further reserve fits.
  const committed = emptyLedger('BURN-1', 2); committed.spentUsd = 1.5;
  assert.equal(reserve(committed, 0.5).ok, true);
  assert.equal(verdict(committed), 'within');
  assert.equal(reserve(committed, 0.01).ok, false);
  // Project cap: spent exactly at cap is over cap; committing exactly to it is allowed.
  const a = emptyLedger('BURN-1', 100); a.spentUsd = 10;
  assert.equal(projectCapInfo([a], 'BURN', 10, a).projectOverCap, true);
  const b = emptyLedger('BURN-2', 100);
  assert.equal(reserve(b, 10, 'agent', { project: projectCapInfo([b], 'BURN', 10, b) }).ok, true);
});

test('F-08: an explicit $0 budget is exhausted; the hook says so', async () => {
  const l = emptyLedger('BURN-1', 0);
  assert.equal(verdict(l), 'over');
  assert.equal(isOver(summary(l)), true);
});

// --- F-05: no phantom budget -------------------------------------------------
test('F-05: a fresh issue is unconfigured — $0, reserve refused, hook denies, Done waits for a person, then passes', async () => {
  const l = emptyLedger('BURN-9');
  assert.deepEqual([l.budgetUsd, l.budgetSet, verdict(l)], [0, false, 'unconfigured']);
  const s = summary(l);
  assert.deepEqual([s.budgetUsd, s.budgetSet, s.verdict], [0, false, 'unconfigured']);
  const refused = reserve(l, 0.5);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /No budget has been set/);
  assert.equal(isOver(s), true); // hook: no approved money to spend against
  const env = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: 's', BURNRATE_ISSUE: 'BURN-9' };
  const reply = async () => ({ ok: true, status: 200, json: async () => ({ result: { content: [{ type: 'text', text: JSON.stringify({ issueKey: 'BURN-9', ...s }) }] } }) });
  const d = await decide({ input: { hook_event_name: 'PreToolUse', tool_name: 'Bash' }, env, fetchImpl: reply });
  assert.equal(d.action, 'deny');
  assert.match(d.reason, /no AI budget set/);
  // No spend and no budget: work only people did, so Done is open. A site that asks on every issue wants a person's word.
  assert.equal((await validate({ issue: { key: 'BURN-9' } }, { load: async () => l, save: async () => {} })).result, true);
  const everyIssue = async () => ({ doneOnError: 'block', doneProof: 'every-issue' });
  assert.match((await validate({ issue: { key: 'BURN-9' } }, { load: async () => l, save: async () => {}, getSettings: everyIssue })).errorMessage, /no spend receipt for BURN-9/);
  const confirmed = proven(emptyLedger('BURN-9'));
  assert.equal((await validate({ issue: { key: 'BURN-9' } }, { load: async () => confirmed, save: async () => {} })).result, true);
  // Spend landing on an unconfigured issue is recorded (never dropped) and
  // then blocks Done until a human sets a budget.
  applyPoints(l, [logPt({ costUsd: 0.3 })]);
  assert.equal(l.spentUsd, 0.3);
  assert.equal(verdict(l), 'over');
  const v = await validate({ issue: { key: 'BURN-9' } }, { load: async () => l, save: async () => {} });
  assert.equal(v.result, false);
  assert.match(v.errorMessage, /no AI budget set/);
});

test('F-05: a human setting a budget (or approving an increase) configures the issue; no phantom $5 is added', () => {
  const l = emptyLedger('BURN-9');
  assert.equal(setBudget(l, 3, 'acct-human').ok, true);
  assert.deepEqual([l.budgetUsd, l.budgetSet, verdict(l)], [3, true, 'within']);
  assert.equal(reserve(l, 1).ok, true);

  const m = emptyLedger('BURN-10');
  const req = requestIncrease(m, 2, 'first budget please', 'agent');
  assert.equal(req.ok, true); // asking is always allowed
  const approved = approveIncrease(m, req.request.id, 'acct-admin', undefined, { approverIsAdmin: true });
  assert.equal(approved.ok, true);
  assert.equal(m.budgetUsd, 2); // the grant alone, not $5 + $2
  assert.equal(isBudgetSet(m), true);
});

test('F-05: legacy ledgers — bare phantom $5 zeroes, real activity and human-set budgets survive', () => {
  const phantom = normalizeLedger({ issueKey: 'BURN-9', budgetUsd: 5, spentUsd: 0, events: [], reservations: [], increaseRequests: [] }, 'BURN-9');
  assert.deepEqual([phantom.budgetUsd, phantom.budgetSet, verdict(phantom)], [0, false, 'unconfigured']);
  const humanSet = normalizeLedger({ issueKey: 'BURN-1', budgetUsd: 5, spentUsd: 0.01,
    events: [{ kind: 'budget', amountUsd: 5 }] }, 'BURN-1');
  assert.deepEqual([humanSet.budgetUsd, humanSet.budgetSet], [5, true]);
  const active = normalizeLedger({ issueKey: 'BURN-2', budgetUsd: 5, spentUsd: 1, events: [{ kind: 'spend', deltaUsd: 1 }] }, 'BURN-2');
  assert.deepEqual([active.budgetUsd, active.budgetSet], [5, true]); // grandfathered, not zeroed under live spend
  const explicitZero = normalizeLedger({ issueKey: 'BURN-3', budgetUsd: 0, budgetSet: true }, 'BURN-3');
  assert.equal(verdict(explicitZero), 'over');
});

// BURN-1 in production, 22 December 2026: seeded over telemetry while every issue still defaulted to $5, it read
// "$2.37 of $5.00, within budget" beside a request that said "against a $5.00 budget ... approve to see Done unblock".
const scriptSeeded = (key, i) => {
  const l = emptyLedger(key, 5);
  applyPoints(l, parseOtlpLogs(buildIngestPayload(key, PLAN[i])));
  if (PLAN[i].increaseUsd) requestIncrease(l, PLAN[i].increaseUsd, '[SAMPLE] against a $5.00 budget. Approve it to see Done unblock.', 'mcp-agent', { identityVerified: false });
  delete l.budgetSet; delete l.sampleSeed; // the stored shape of that time
  return JSON.parse(JSON.stringify(l));
};
test('legacy sample on a $5 nobody set becomes the app\'s own sample: one story on every surface, and Clear works', async () => {
  const want = [[2.37, 2, 'over', 1], [1.84, 5, 'within', 0], [0.62, 1, 'within', 0]];
  for (const [i, w] of want.entries()) {
    const stored = scriptSeeded(`BURN-${i + 1}`, i);
    const l = normalizeLedger(stored, `BURN-${i + 1}`);
    const s = summary(l);
    assert.deepEqual([s.spentUsd, s.budgetUsd, s.verdict, s.pendingIncreases], w);
    assert.deepEqual([s.sampleSeeded, s.sampleSpendUsd], [true, w[0]]);
    assert.deepEqual(normalizeLedger(stored, `BURN-${i + 1}`), l); // same answer on every read, before a write stores it
    assert.deepEqual(normalizeLedger(JSON.parse(JSON.stringify(l)), `BURN-${i + 1}`), l); // and after
    assert.equal(accountsIn(l).size, 0); // no person is credited, none is reported to Atlassian
    if (i === 0) assert.match(l.increaseRequests[0].reason, /^\[SAMPLE\] .*About \$1\.00 more/);
    assert.equal(clearSampleLedger(l, 'acct-admin').cleared, true);
    assert.deepEqual([l.spentUsd, l.budgetSet, l.increaseRequests.length], [0, false, 0]);
  }
  const db = normalizeLedger(scriptSeeded('BURN-1', 0), 'BURN-1');
  const gate = await validate({ issue: { key: 'BURN-1' } }, { load: async () => db, save: async () => {} });
  assert.equal(gate.result, false);
  assert.match(gate.errorMessage, /\$2\.37 of its \$2\.00/);
});
test('legacy sample: any sign of a person or of real money leaves the ledger exactly as it was', () => {
  const same = (change) => {
    const stored = scriptSeeded('BURN-1', 0);
    change(stored);
    const l = normalizeLedger(stored, 'BURN-1');
    assert.deepEqual([l.sampleSeed, l.spentUsd, l.budgetUsd, l.budgetSet], [null, stored.spentUsd, stored.budgetUsd, true]);
  };
  same((l) => l.events.push({ at: '2026-12-21T20:00:00Z', kind: 'budget', who: 'acct-1', amountUsd: 5 }));
  same((l) => l.events.push({ at: '2026-12-21T20:00:00Z', kind: 'approve', who: 'acct-1', amountUsd: 1 }));
  same((l) => { l.budgetUsd = 4; });
  same((l) => { l.spentUsd = 2.38; });
  same((l) => { l.events.push({ at: '2026-12-21T20:00:00Z', kind: 'spend', deltaUsd: 0.01, model: 'claude-haiku-5-5' }); l.spentUsd = 2.38; });
  same((l) => { l.reservations.push({ id: 'res-1', amountUsd: 0.5, remainingUsd: 0.5, who: 'acct-1', status: 'open', at: new Date().toISOString() }); });
  same((l) => { l.increaseRequests.push({ id: 'inc-9', amountUsd: 1, reason: 'more', who: 'acct-1', status: 'pending', at: '2026-12-21T20:00:00Z' }); });
  same((l) => { l.increaseRequests[0].status = 'rejected'; });
  same((l) => { l.stopCount = 1; });
  same((l) => { while (l.events.length < 200) l.events.push({ ...l.events[0], deltaUsd: 0 }); }); // older history may be gone
});

test('project admin means what Jira says: the project\'s admins, or a Jira admin who can see the project', () => {
  const p = (...names) => Object.fromEntries(['ADMINISTER_PROJECTS', 'BROWSE_PROJECTS', 'ADMINISTER'].map((k) => [k, { havePermission: names.includes(k) }]));
  assert.equal(budgetAdmin(p('ADMINISTER_PROJECTS')), true);
  assert.equal(budgetAdmin(p('ADMINISTER', 'BROWSE_PROJECTS')), true);
  for (const no of [p('ADMINISTER'), p('BROWSE_PROJECTS'), p(), {}, null, undefined, { ADMINISTER_PROJECTS: { havePermission: 'true' } }]) assert.equal(budgetAdmin(no), false);
});

test('F-05: unconfigured issues add no phantom allocation to project-cap totals', () => {
  const configured = emptyLedger('BURN-1', 4);
  const phantom = emptyLedger('BURN-2');
  const info = projectCapInfo([configured, phantom], 'BURN', 10, configured);
  assert.equal(info.projectBudgetUsd, 4);
  assert.equal(info.projectOtherBudgetUsd, 0);
});
