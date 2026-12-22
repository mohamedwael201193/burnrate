import { test } from 'node:test';
import assert from 'node:assert';
import { emptyLedger, summary, applyPoints, clearSampleLedger, seedSampleLedger, requestIncrease, approveIncrease, recordStop, receiptTotals, outcomeTotals } from '../src/budget.js';
import { getDashboard } from '../src/resolvers.js';

const point = (costUsd, requestId = 'r1') => ({ source: 'logs', sessionId: 's1', requestId, costUsd, tokens: 1 });

test('costReported: false on a fresh ledger, true after one point, true on the sample', () => {
  const fresh = emptyLedger('BURN-1', 5);
  assert.equal(summary(fresh).costReported, false);
  applyPoints(fresh, [point(0.01)]);
  assert.equal(summary(fresh).costReported, true);
  const sample = emptyLedger('BURN-2');
  seedSampleLedger(sample, 0, 'admin-1');
  assert.equal(summary(sample).costReported, true);
});

test('receiptTotals keeps SAMPLE apart from real and counts what was requested, not granted', () => {
  const sample = emptyLedger('BURN-1');
  seedSampleLedger(sample, 0, 'admin-1');
  recordStop(sample, { tool: 'Bash' });
  const real = emptyLedger('BURN-2', 1);
  applyPoints(real, [point(1.5)]);
  recordStop(real, { tool: 'Bash' });
  requestIncrease(real, 2, 'more', 'acct-agent');
  approveIncrease(real, 'inc-1', 'acct-human', 0.75);
  const t = receiptTotals([sample, real]);
  assert.deepEqual(t.real, { issues: 1, overBudget: 0, stops: 1, spentUsd: 1.5, unreservedUsd: 1.5, requestedUsd: 2, grantedUsd: 0.75, requestedNotGrantedUsd: 1.25, unreservedShare: 1 });
  assert.deepEqual(t.sample, { issues: 1, overBudget: 1, stops: 1, spentUsd: 2.37, unreservedUsd: 1.87, requestedUsd: 1, grantedUsd: 0, requestedNotGrantedUsd: 1, unreservedShare: 0.78902954 });
});

test('sample: the agent reserves first, money past the hold is unreserved, and times run up to the moment it is loaded', () => {
  const at = '2026-12-22T12:00:00.000Z';
  for (const [plan, unreserved] of [[0, 1.87], [1, 0], [2, 0]]) {
    const l = emptyLedger('BURN-1');
    seedSampleLedger(l, plan, 'admin-1', at);
    const times = l.events.map((e) => Date.parse(e.at));
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
    assert.ok(times.at(-1) <= Date.parse(at) && times[0] === Date.parse(at) - 41 * 60000);
    assert.deepEqual(l.events.slice(0, 3).map((e) => e.kind), ['budget', 'reserve', 'spend']);
    assert.ok(l.events.every((e) => e.sample === true || e.who === 'sample-agent'));
    assert.equal(l.unreservedUsd, unreserved);
    clearSampleLedger(l, 'admin-1', at);
    assert.deepEqual([l.spentUsd, l.unreservedUsd, l.tokens, l.budgetSet, l.events.map((e) => e.kind)], [0, 0, 0, false, ['sample-clear']]);
  }
});

test('receiptTotals: real spend on a seeded issue is counted as real money', () => {
  const l = emptyLedger('BURN-1');
  seedSampleLedger(l, 0, 'admin-1');
  applyPoints(l, [point(0.25)]);
  const t = receiptTotals([l]);
  assert.deepEqual([t.real.spentUsd, t.sample.spentUsd, t.real.overBudget, t.sample.overBudget], [0.25, 2.37, 0, 1]);
  assert.equal(receiptTotals([]).real.unreservedShare, null);
});

test('cost per Done: reported cost only, SAMPLE apart, no average below 3 Done issues', () => {
  const real = (n, costUsd) => { const l = emptyLedger(`BURN-${n}`, 9); if (costUsd) applyPoints(l, [point(costUsd)]); return l; };
  const sample = emptyLedger('BURN-9');
  seedSampleLedger(sample, 0, 'admin-1');
  const rows = [
    { ledger: real(1, 1), done: true }, { ledger: real(2, 2), done: true }, { ledger: real(3, 4), done: false },
    { ledger: real(4, 0), done: true }, // Done with no reported cost: unknown, not free
    { ledger: sample, done: true },
  ];
  const two = outcomeTotals(rows);
  assert.deepEqual(two.real, { done: 2, doneSpentUsd: 3, costPerDoneUsd: null, notDone: 1, notDoneSpentUsd: 4 });
  assert.deepEqual(two.sample, { done: 1, doneSpentUsd: 2.37, costPerDoneUsd: null, notDone: 0, notDoneSpentUsd: 0 });
  assert.equal(outcomeTotals([...rows, { ledger: real(5, 3), done: true }]).real.costPerDoneUsd, 2);
  assert.equal(outcomeTotals([]).real.costPerDoneUsd, null);
});

test('getDashboard reads Done from the Jira status category, by name only without one', async () => {
  const issues = [
    { key: 'BURN-1', status: 'Shipped', statusCategory: 'done' },
    { key: 'BURN-2', status: 'Done' },
    { key: 'BURN-3', status: 'Done', statusCategory: 'indeterminate' },
  ];
  const out = await getDashboard({}, {
    listLedgers: async () => issues.map((i) => { const l = emptyLedger(i.key, 5); applyPoints(l, [point(1)]); return l; }),
    jira: { bulkFetch: async () => issues },
    connect: { webTriggerUrl: async () => null, appId: () => null },
  });
  assert.deepEqual([out.outcomes.real.done, out.outcomes.real.notDone], [2, 1]);
});

test('getDashboard returns receipts for browsable issues only', async () => {
  const a = emptyLedger('BURN-1', 5); applyPoints(a, [point(1)]);
  const hidden = emptyLedger('SECRET-1', 5); applyPoints(hidden, [point(3)]);
  const out = await getDashboard({}, {
    listLedgers: async () => [a, hidden],
    jira: { bulkFetch: async () => [{ key: 'BURN-1' }] },
    connect: { webTriggerUrl: async () => null, appId: () => null },
  });
  assert.equal(out.receipts.real.spentUsd, 1);
});
