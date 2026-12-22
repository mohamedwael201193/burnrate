import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyLedger } from '../src/budget.js';
import { setBudget } from '../src/resolvers.js';

function memDeps(seed = {}) {
  const db = new Map(Object.entries(seed).map(([k, l]) => [k, JSON.parse(JSON.stringify(l))]));
  return {
    db,
    load: async (k) => JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k, 5))),
    save: async (l) => db.set(l.issueKey, JSON.parse(JSON.stringify(l))),
    jira: { canBrowse: async () => true, canEdit: async () => true, canAdmin: async () => false },
  };
}
const ctx = (key, accountId) => ({ context: { accountId, extension: { issue: { key } } } });

test('an editor cannot raise a budget after the original budget event has been trimmed from history', async () => {
  const l = emptyLedger('BURN-9', 1);
  l.budgetSet = true;
  l.events = [{ at: new Date().toISOString(), kind: 'budget', who: 'acct-admin', amountUsd: 1 }];
  for (let i = 0; i < 210; i++) l.events.push({ at: new Date().toISOString(), kind: 'spend', deltaUsd: 0.001 });
  l.events = l.events.slice(-200);
  assert.equal(l.events.some((e) => e.kind === 'budget'), false);
  const deps = memDeps({ 'BURN-9': l });
  const out = await setBudget({ payload: { budgetUsd: 5 }, ...ctx('BURN-9', 'acct-editor') }, deps);
  assert.equal(out.ok, false);
  assert.match(out.reason, /project admin/);
  assert.equal(deps.db.get('BURN-9').budgetUsd, 1);
});

test('first setting a budget up to $5 stays open to an editor', async () => {
  const l = emptyLedger('BURN-8', 0);
  l.budgetSet = false;
  l.events = [];
  const deps = memDeps({ 'BURN-8': l });
  const out = await setBudget({ payload: { budgetUsd: 5 }, ...ctx('BURN-8', 'acct-editor') }, deps);
  assert.equal(out.ok, true, out.reason);
  assert.equal(deps.db.get('BURN-8').budgetUsd, 5);
});
