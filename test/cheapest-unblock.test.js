// Cheapest unblock (src/unblock.js) + its wiring into summary(): the smallest
// cent grant that leaves 'over', priced against the pending ask. The seeded
// sample is the canonical case: $2.37 spent of $2.00, agent asks +$1.00, the
// cheapest unblock is +$0.38 and $0.62 stays ungranted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cheapestUnblock } from '../src/unblock.js';
import { emptyLedger, summary, approveIncrease, requestIncrease, verdict } from '../src/budget.js';

test('sample case: $2.37 of $2.00, ask +$1.00 -> grant $0.38, saving $0.62', () => {
  const u = cheapestUnblock({ budgetUsd: 2, budgetSet: true, spentUsd: 2.37, requestedUsd: 1 });
  assert.equal(u.needed, true);
  assert.equal(u.grantUsd, 0.38);
  assert.equal(u.deficitUsd, 0.37);
  assert.equal(u.headroomUsd, 0.01);
  assert.equal(u.newBudgetUsd, 2.38);
  assert.equal(u.requestedWouldUnblock, true);
  assert.equal(u.savingVsRequestedUsd, 0.62);
  assert.equal(u.shortfallUsd, 0);
});

test('exactly at budget is still over: grant is one cent, not zero', () => {
  const u = cheapestUnblock({ budgetUsd: 2, budgetSet: true, spentUsd: 2, requestedUsd: 0.5 });
  assert.equal(u.grantUsd, 0.01);
  assert.equal(u.headroomUsd, 0.01);
});

test('sub-cent deficit rounds up to the next cent above it', () => {
  const u = cheapestUnblock({ budgetUsd: 2, budgetSet: true, spentUsd: 2.371 });
  assert.equal(u.grantUsd, 0.38);
  assert.equal(u.headroomUsd, 0.009);
  assert.equal(u.requestedUsd, null);
  assert.equal(u.requestedWouldUnblock, null);
});

test('within budget and unconfigured-no-spend need nothing', () => {
  assert.deepEqual(
    cheapestUnblock({ budgetUsd: 5, budgetSet: true, spentUsd: 1.84 }),
    { needed: false, reason: 'within-budget' },
  );
  assert.equal(cheapestUnblock({ budgetUsd: 0, budgetSet: false, spentUsd: 0 }).needed, false);
});

test('unconfigured with spend prices against a $0 budget; explicit $0/$0 is exhausted', () => {
  assert.equal(cheapestUnblock({ budgetSet: false, spentUsd: 0.42 }).grantUsd, 0.43);
  assert.equal(cheapestUnblock({ budgetUsd: 0, budgetSet: true, spentUsd: 0 }).grantUsd, 0.01);
});

test('a too-small ask is flagged: full approval would still leave Done refused', () => {
  const u = cheapestUnblock({ budgetUsd: 2, budgetSet: true, spentUsd: 2.37, requestedUsd: 0.25 });
  assert.equal(u.requestedWouldUnblock, false);
  assert.equal(u.shortfallUsd, 0.13);
  assert.equal(u.savingVsRequestedUsd, 0);
});

test('open holds get a second, higher tier; no holds, no tier', () => {
  const u = cheapestUnblock({ budgetUsd: 2, budgetSet: true, spentUsd: 2.37, reservedUsd: 0.5 });
  assert.equal(u.grantUsd, 0.38);
  assert.equal(u.coverHoldsUsd, 0.88);
  assert.equal(cheapestUnblock({ budgetUsd: 2, budgetSet: true, spentUsd: 2.37 }).coverHoldsUsd, null);
});

test('invalid amounts never produce a guessed grant', () => {
  for (const bad of [{}, { spentUsd: NaN }, { budgetUsd: -1, budgetSet: true, spentUsd: 1 }, null, undefined]) {
    assert.equal(cheapestUnblock(bad).needed, false);
  }
});

test('summary() carries it, priced against the oldest pending ask, and the grant really unblocks', () => {
  const l = emptyLedger('ABC-1', 2);
  l.spentUsd = 2.37;
  const req = requestIncrease(l, 1, 'need more', 'acct-1').request;
  const s = summary(l);
  assert.equal(s.verdict, 'over');
  assert.equal(s.cheapestUnblock.grantUsd, 0.38);
  assert.equal(s.cheapestUnblock.savingVsRequestedUsd, 0.62);
  // Part-approving exactly the cheapest grant (existing backend path) leaves
  // 'over' — the suggestion is executable, not decorative.
  const out = approveIncrease(l, req.id, 'acct-2', s.cheapestUnblock.grantUsd);
  assert.equal(out.ok, true);
  assert.equal(out.partial, true);
  assert.equal(verdict(l), 'within');
  assert.equal(summary(l).cheapestUnblock.needed, false);
});
