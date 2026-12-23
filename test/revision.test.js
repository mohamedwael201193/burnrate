// The counter kept beside each record (src/receipt.js): an older record, a deleted one and a late save are all refused.
import { test } from 'node:test';
import assert from 'node:assert';
import { emptyLedger } from '../src/budget.js';
import { createLedgerStore } from '../src/receipt.js';
import { TEST_KEY } from './helpers/sealed.js';

const copy = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
function rig() {
  const db = new Map(); const counters = new Map();
  const store = createLedgerStore({
    read: async (k) => copy(db.get(k)),
    revision: async (k) => counters.get(k) ?? null,
    write: async (l, { from, to }) => {
      if ((counters.get(l.issueKey) ?? null) !== from) throw new Error('CONDITION_NOT_MET');
      db.set(l.issueKey, copy(l)); counters.set(l.issueKey, to);
    },
    key: async () => TEST_KEY,
  });
  return { db, counters, store };
}
async function saved(times = 1) {
  const r = rig();
  for (let i = 1; i <= times; i += 1) { const l = i === 1 ? emptyLedger('BURN-1', 1) : await r.store.load('BURN-1'); l.budgetUsd = i; await r.store.save(l); }
  return r;
}
const seal = async (r) => (await r.store.load('BURN-1')).sealCheck;

test('every save moves the counter by one, and the signed record carries the same number', async () => {
  const r = await saved(3);
  assert.deepEqual([r.counters.get('BURN-1'), r.db.get('BURN-1').receipt.seq, r.db.get('BURN-1').receipt.v, await seal(r)], [3, 3, 4, 'valid']);
});

test('an older signed record, a deleted record and a removed counter are each refused', async () => {
  const r = await saved(1);
  const old = copy(r.db.get('BURN-1'));
  const l = await r.store.load('BURN-1');
  await r.store.save(l);
  const now = copy(r.db.get('BURN-1'));
  r.db.set('BURN-1', old);
  assert.equal(await seal(r), 'altered');
  old.receipt.seq = 2; // the number is inside the signature
  r.db.set('BURN-1', old);
  assert.equal(await seal(r), 'altered');
  r.db.delete('BURN-1');
  assert.equal(await seal(r), 'altered');
  r.db.set('BURN-1', now);
  assert.equal(await seal(r), 'valid');
  r.counters.delete('BURN-1');
  assert.equal(await seal(r), 'altered');
});

test('of two writers that read the same record, the second save throws and stores nothing', async () => {
  const r = await saved(1);
  const [a, b] = [await r.store.load('BURN-1'), await r.store.load('BURN-1')];
  a.budgetUsd = 2; b.budgetUsd = 9;
  await r.store.save(a);
  await assert.rejects(r.store.save(b), /CONDITION_NOT_MET/);
  assert.deepEqual([r.db.get('BURN-1').budgetUsd, await seal(r)], [2, 'valid']);
});

test('saving an altered record does not make it valid again', async () => {
  const r = await saved(2);
  r.db.get('BURN-1').spentUsd = 0.5;
  const l = await r.store.load('BURN-1');
  await r.store.save(l);
  assert.equal(await seal(r), 'altered');
});

test('a query row that lags behind its counter is read again by its key', async () => {
  const r = await saved(1);
  const row = copy(r.db.get('BURN-1'));
  const l = await r.store.load('BURN-1'); l.budgetUsd = 7; await r.store.save(l);
  const out = await r.store.openRow(row, 'BURN-1', 2);
  assert.deepEqual([out.budgetUsd, out.sealCheck], [7, 'valid']);
});
