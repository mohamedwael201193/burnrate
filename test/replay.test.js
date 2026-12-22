import { test } from 'node:test';
import assert from 'node:assert';
import { replay, whatIf } from '../scripts/replay.mjs';
import { emptyLedger, seedSampleLedger, simulateCap } from '../src/budget.js';

test('replay of the recorded session reproduces the published overshoot numbers', () => {
  const r = replay();
  assert.equal(r.budgetUsd, 0.0012);
  assert.deepEqual([r.crossedAtRequest, r.crossedAtUsd], [3, 0.00139583]);
  assert.deepEqual([r.landedAfterCrossing, r.addedAfterCrossingUsd], [5, 0.00226384]);
  assert.equal(r.secondsAfterCrossing.toFixed(1), '11.9');
  assert.deepEqual([r.haltedUsd, r.haltedMultiple.toFixed(2)], [0.00365967, '3.05']);
  assert.deepEqual([r.overBeforeApproval, r.overAfterApproval], [true, false]);
  assert.deepEqual([r.requestsAfterApproval, r.addedAfterApprovalUsd], [12, 0.00433596]);
  assert.deepEqual([r.finalUsd, r.requests, r.claudeReportedUsd], [0.00799563, 20, 0.00799563]);
  assert.equal(r.requestsWithoutReservation, 20);
});

test('what-if caps on the recorded session: where each would be reached, and what landed after', () => {
  const pick = (r) => [r.capUsd, r.eventIndex, r.reachedAtUsd, r.eventsAfter, r.afterUsd];
  assert.deepEqual(whatIf().map(pick), [
    [0.0012, 3, 0.00139583, 17, 0.0065998], // the budget it really ran under: same crossing as replay()
    [0.002, 5, 0.00203711, 15, 0.00595852],
    [0.004, 9, 0.0040836, 11, 0.00391203],
    [0.006, 15, 0.00607864, 5, 0.00191699],
    [0.01, null, null, null, null],
  ]);
  assert.equal(whatIf(['0.01'])[0].reached, false);
  assert.throws(() => whatIf(['']), /--cap needs amounts above 0/);
});

test('simulateCap: sample scenario, truncated history, any event order, nothing invented', () => {
  const l = emptyLedger('BURN-1');
  seedSampleLedger(l, 0, 'admin-1');
  const at1 = simulateCap(l.events, 1, l.spentUsd);
  assert.deepEqual([at1.reached, at1.eventIndex, at1.events, at1.reachedAtUsd, at1.eventsAfter, at1.afterUsd], [true, 3, 6, 1.01, 3, 1.36]);
  assert.deepEqual([simulateCap(l.events, 2).eventIndex, simulateCap(l.events, 2).afterUsd], [6, 0]);
  assert.deepEqual([simulateCap(l.events, 3).reached, simulateCap(l.events, 3).totalUsd], [false, 2.37]);

  // Events are capped on the ledger: money they do not add up to came before the oldest one.
  const cut = simulateCap(l.events, 3, 5);
  assert.deepEqual([cut.earlierUsd, cut.eventIndex, cut.reachedAtUsd, cut.afterUsd], [2.63, 2, 3.36, 1.64]);
  const before = simulateCap(l.events, 2, 5);
  assert.deepEqual([before.reached, before.beforeRecord, before.eventIndex], [true, true, null]);

  // The dashboard hands events newest first.
  const newestFirst = [{ kind: 'spend', deltaUsd: 3, at: '2026-01-02T00:00:00Z' }, { kind: 'spend', deltaUsd: 1, at: '2026-01-01T00:00:00Z' }];
  assert.deepEqual([simulateCap(newestFirst, 1).eventIndex, simulateCap(newestFirst, 1).afterUsd], [1, 3]);
  for (const bad of ['', 0, -1, 'x', null]) assert.equal(simulateCap(l.events, bad), null);
  assert.equal(simulateCap([], 1), null);
});
