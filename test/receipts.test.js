import { test } from 'node:test';
import assert from 'node:assert';
import { emptyLedger, summary, applyPoints, seedSampleLedger, requestIncrease, approveIncrease, recordStop, receiptTotals } from '../src/budget.js';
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
  assert.deepEqual(t.sample, { issues: 1, overBudget: 1, stops: 1, spentUsd: 2.37, unreservedUsd: 2.37, requestedUsd: 1, grantedUsd: 0, requestedNotGrantedUsd: 1, unreservedShare: 1 });
});

test('receiptTotals: real spend on a seeded issue is counted as real money', () => {
  const l = emptyLedger('BURN-1');
  seedSampleLedger(l, 0, 'admin-1');
  applyPoints(l, [point(0.25)]);
  const t = receiptTotals([l]);
  assert.deepEqual([t.real.spentUsd, t.sample.spentUsd, t.real.overBudget, t.sample.overBudget], [0.25, 2.37, 0, 1]);
  assert.equal(receiptTotals([]).real.unreservedShare, null);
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
