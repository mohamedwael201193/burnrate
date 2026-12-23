// Two platform duties: a missing storage key is not an error, and account IDs are reported and erased.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { createReader } from '../src/storage.js';
import { accountsIn, eraseAccounts, runPrivacyCycle } from '../src/privacy.js';
import { approveIncrease, emptyLedger, increaseIdentityVerified, requestIncrease, reserve, setBudget, summary } from '../src/budget.js';
import { createTransact } from '../src/transact.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ANA = '712020:aaaaaaaa-0000-4000-8000-000000000001';
const BEN = '712020:bbbbbbbb-0000-4000-8000-000000000002';

// Answers as the platform does: missing keys inside a 200, a repeated key refused, 25 keys at most.
const fakeKvs = (data, code = 'KEY_NOT_FOUND', get = () => assert.fail('a missing key must not use the read that answers 404')) => ({
  calls: 0,
  get: async (key) => get(key),
  async batchGet(items) {
    this.calls += 1;
    assert.ok(items.length > 0 && items.length <= 25);
    assert.equal(new Set(items.map((i) => i.key)).size, items.length);
    return {
      successfulKeys: items.filter((i) => i.key in data).map((i) => ({ key: i.key, value: data[i.key] })),
      failedKeys: items.filter((i) => !(i.key in data)).map((i) => ({ key: i.key, error: { code, message: '' } })),
    };
  },
});

test('storage: a missing key reads as null, a real failure throws, big reads are split', async () => {
  const kvs = fakeKvs({ a: 1, zero: 0 });
  const r = createReader(kvs);
  assert.deepEqual([await r.read('a'), await r.read('zero'), await r.read('nope')], [1, 0, null]);
  const many = await r.readMany(['a', 'a', ...Array.from({ length: 60 }, (_, i) => `k${i}`)]);
  assert.deepEqual([...many], [['a', 1]]);
  assert.equal(kvs.calls, 3 + 3);
  // Any other code: the single read decides whether the key is missing, there after all, or unreadable.
  assert.equal(await createReader(fakeKvs({}, 'OTHER', () => undefined)).read('a'), null);
  assert.equal(await createReader(fakeKvs({}, 'OTHER', () => 7)).read('a'), 7);
  await assert.rejects(createReader(fakeKvs({}, 'OTHER', () => { throw new Error('storage failed'); })).read('a'), /storage failed/);
  await assert.rejects(createReader({ batchGet: async () => { throw new Error('down'); } }).read('a'), /down/);
});

test('storage: index.js never uses the read that answers 404 for a missing key', () => {
  assert.ok(!/kvs\.get\(/.test(read('src/index.js')));
});

// A ledger with every place an account ID is kept.
const usedLedger = () => {
  const l = emptyLedger('BURN-1');
  setBudget(l, 2, ANA);
  reserve(l, 0.5, BEN);
  const asked = requestIncrease(l, 1, 'more', BEN);
  assert.equal(approveIncrease(l, asked.request.id, ANA, undefined, { approverIsAdmin: true }).ok, true);
  requestIncrease(l, 2, 'again', BEN);
  requestIncrease(l, 3, 'fallback', 'mcp-agent');
  return l;
};

test('privacy: finds every stored account ID and nothing else', () => {
  const l = usedLedger();
  assert.deepEqual([...accountsIn(l).keys()].sort(), [ANA, BEN]);
  for (const at of accountsIn(l).values()) assert.ok(!Number.isNaN(Date.parse(at)));
  assert.equal(JSON.stringify(summary(l)).includes('712020'), false, 'the issue property carries no account ID');
  assert.deepEqual([...accountsIn({ updatedBy: ANA, updatedAt: '2026-01-02T00:00:00.000Z', projectKey: 'BURN' })], [[ANA, '2026-01-02T00:00:00.000Z']]);
});

test('privacy cycle: reports all, erases closed accounts, keeps the money, and moves the date on', async () => {
  const store = { 'BURN-1': usedLedger(), 'BURN-2': emptyLedger('BURN-2') };
  const records = { 'project-cap:BURN': { projectKey: 'BURN', capUsd: 9, updatedAt: '2026-12-01T00:00:00.000Z', updatedBy: BEN } };
  const before = summary(structuredClone(store['BURN-1']));
  let lastRun = null;
  const sent = [];
  const deps = (status) => ({
    ledgers: async () => structuredClone(Object.values(store)),
    transact: createTransact({ load: async (k) => structuredClone(store[k]), save: async (l) => { store[l.issueKey] = l; } }),
    records: async () => Object.entries(structuredClone(records)).map(([key, value]) => ({ key, value })),
    saveRecord: async (k, v) => { records[k] = v; },
    report: async (accounts) => { sent.push(accounts); return status ? [{ accountId: BEN, status }] : []; },
    lastRun: async () => lastRun,
    saveRun: async (at) => { lastRun = at; },
  });
  assert.deepEqual(await runPrivacyCycle(deps('updated'), '2099-01-01T00:00:00.000Z'), { reported: 2, closed: 0, updated: 1, erased: 0 });
  assert.equal(sent[0].find((a) => a.accountId === BEN).updatedAt, '2026-12-01T00:00:00.000Z', 'oldest copy first');

  const out = await runPrivacyCycle(deps('closed'), '2099-01-08T00:00:00.000Z');
  assert.ok(sent[1].every((a) => a.updatedAt === '2099-01-01T00:00:00.000Z'));
  assert.equal(out.closed, 1);
  assert.ok(out.erased >= 5);
  assert.ok(!JSON.stringify([store, records]).includes(BEN));
  assert.ok(JSON.stringify(store).includes(ANA));
  const after = summary(store['BURN-1']);
  assert.deepEqual([after.budgetUsd, after.spentUsd, after.reservedUsd, after.pendingIncreases], [before.budgetUsd, before.spentUsd, before.reservedUsd, before.pendingIncreases]);
  const open = store['BURN-1'].increaseRequests.find((r) => r.status === 'pending' && r.amountUsd === 2);
  assert.deepEqual([open.who, increaseIdentityVerified(open)], ['closed-account', false], 'an ask with no person behind it needs a project admin');
  assert.deepEqual(await runPrivacyCycle(deps(null)), { reported: 1, closed: 0, updated: 0, erased: 0 });
});

test('privacy cycle: a failed report changes nothing and is not marked as done', async () => {
  let saved = 0;
  await assert.rejects(runPrivacyCycle({
    ledgers: async () => [usedLedger()], records: async () => [], transact: async () => { saved += 1; }, saveRecord: async () => { saved += 1; },
    report: async () => { throw new Error('HTTP 503'); }, lastRun: async () => null, saveRun: async () => { saved += 1; },
  }), /503/);
  assert.equal(saved, 0);
  assert.equal(eraseAccounts({ who: ANA, nested: [{ who: BEN }] }, new Set([BEN])), 1);
});

test('manifest: own icon inside the bundle, weekly privacy cycle, no wider permissions', () => {
  const m = read('manifest.yml');
  assert.ok(!/issue-panel-icon\.svg/.test(m), 'no placeholder icon');
  assert.match(m, /icon: resource:panel-ui;icon\.svg/);
  assert.match(m, /icon: resource:dashboard-ui;icon\.svg/);
  assert.match(read('static/shared/public/icon.svg'), /fill="#FFCB1F"/);
  assert.match(m, /key: privacy-cycle\s+function: privacyCycle\s+interval: week/);
  assert.deepEqual(m.match(/ {2}scopes:\n((?: {4}- .+\n)+)/)[1].trim().split(/\n\s*/), ['- storage:app', '- read:jira-work', '- write:jira-work', '- manage:jira-configuration', '- report:personal-data']);
});

test('privacy: an entry without a date of its own is still reported with a real one', async () => {
  let sent;
  await runPrivacyCycle({
    ledgers: async () => [{ issueKey: 'BURN-1', events: [{ by: 'acct-undated' }, { by: 'acct-dated', at: '2026-12-01T00:00:00.000Z' }] }],
    records: async () => [], lastRun: async () => null, saveRun: async () => {},
    report: async (accounts) => { sent = JSON.parse(JSON.stringify(accounts)); return []; }, // as it travels: a function would vanish
  }, '2026-12-23T00:00:00.000Z');
  assert.deepEqual(sent, [{ accountId: 'acct-undated', updatedAt: '2026-12-23T00:00:00.000Z' }, { accountId: 'acct-dated', updatedAt: '2026-12-01T00:00:00.000Z' }]);
});
