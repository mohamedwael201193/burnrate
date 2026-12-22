import { test } from 'node:test';
import assert from 'node:assert';
import { replay } from '../scripts/replay.mjs';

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
