// OPUS56 final-plan core: principal identity + solo-admin approval, in-app
// per-install secret, suffixed hook allowlist, one-click sample seed/clear
// with two tryable refusals, Setup hook steps (UI source check).
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { emptyLedger, requestIncrease, approveIncrease, summary } from '../src/budget.js';
import {
  accountIdOf, runAction, approve, setBudget, getSecretStatus, revealInstallSecret,
  rotateInstallSecret, seedSampleData, clearSampleData, trySampleRefusal, getDashboard,
} from '../src/resolvers.js';
import { checkSecret, handleMcpRequest, handleIngest } from '../src/ingest.js';
import { hashSecret } from '../src/secret.js';
import { isAllowlistedTool } from '../hooks/burnrate-hook.mjs';

function mkDeps({ siteAdmin = true, projectAdmin = true, recent = ['BURN-1', 'BURN-2', 'BURN-3'] } = {}) {
  const db = new Map();
  const secretBox = { value: null, record: null };
  const deps = {
    db, secretBox,
    load: async (k) => JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k))),
    save: async (l) => db.set(l.issueKey, JSON.parse(JSON.stringify(l))),
    listLedgers: async () => [...db.values()].map((l) => JSON.parse(JSON.stringify(l))),
    jira: {
      bulkFetch: async (keys) => keys.map((k) => ({ key: k, summary: `Title ${k}`, status: 'Open' })),
      canBrowse: async () => true,
      canEdit: async () => true,
      canAdmin: async () => projectAdmin,
      canSiteAdmin: async () => siteAdmin,
      listRecentIssues: async () => recent.map((key) => ({ key })),
      comment: async () => true,
    },
    connect: { webTriggerUrl: async (k) => `https://x/${k}`, appId: () => 'app-1' },
    secretStore: {
      getRecord: async () => secretBox.record,
      getSecretValue: async () => secretBox.value,
      put: async (secret, record) => { secretBox.value = secret; secretBox.record = record; },
      envConfigured: () => false,
    },
  };
  return deps;
}
const principalCtx = (key, accountId = 'acct-judge') => ({
  context: { principal: { accountId }, extension: key ? { issue: { key } } : {} },
});

test('identity: principal.accountId wins, legacy accountId fallback, payload never', async () => {
  assert.equal(accountIdOf({ principal: { accountId: 'p1' }, accountId: 'legacy' }), 'p1');
  assert.equal(accountIdOf({ accountId: 'legacy' }), 'legacy');
  assert.equal(accountIdOf({ principal: {} }), null);
  assert.equal(accountIdOf('acct-x'), 'acct-x');

  const deps = mkDeps();
  // Rovo action: identity from the Forge context principal, not the payload.
  const r = await runAction('request_increase',
    { issueKey: 'BURN-1', amountUsd: 1, accountId: 'victim', context: { principal: { accountId: 'victim' } } },
    deps, { principal: { accountId: 'acct-judge' } });
  assert.deepEqual([r.ok, r.request.who, r.request.identityVerified], [true, 'acct-judge', true]);

  // Panel approve/setBudget work with principal-only context (the old bug:
  // context.accountId absent -> every human action refused).
  const deps2 = mkDeps();
  const l = emptyLedger('BURN-1', 2); l.spentUsd = 2.37;
  requestIncrease(l, 1, 'more', 'sample-agent', { identityVerified: false });
  deps2.db.set('BURN-1', l);
  const approved = await approve({ payload: { id: 'inc-1' }, ...principalCtx('BURN-1') }, deps2);
  assert.equal(approved.ok, true);
  assert.equal(deps2.db.get('BURN-1').events.at(-1).who, 'acct-judge');
  assert.equal((await setBudget({ payload: { budgetUsd: 4 }, ...principalCtx('BURN-1') }, deps2)).ok, true);
});

test('solo-judge approval: editor self-approval refused, admin self-approval labelled', async () => {
  const deps = mkDeps({ projectAdmin: false });
  const l = emptyLedger('BURN-1', 2);
  requestIncrease(l, 1, 'mine', 'acct-judge');
  deps.db.set('BURN-1', l);
  const refused = await approve({ payload: { id: 'inc-1' }, ...principalCtx('BURN-1') }, deps);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /another human must approve/);
  assert.equal(deps.db.get('BURN-1').budgetUsd, 2);

  deps.jira.canAdmin = async () => true; // solo judge is project admin
  const ok = await approve({ payload: { id: 'inc-1' }, ...principalCtx('BURN-1') }, deps);
  assert.deepEqual([ok.ok, ok.selfApproved, ok.budgetUsd], [true, true, 3]);
  assert.match(ok.note, /solo-site exception/);
  assert.equal(deps.db.get('BURN-1').increaseRequests[0].selfApproved, true);
  assert.equal(deps.db.get('BURN-1').events.at(-1).selfApproved, true);

  // A different editor approving is not self-approval.
  const l2 = emptyLedger('BURN-2', 2);
  requestIncrease(l2, 1, 'mine', 'acct-judge');
  const other = approveIncrease(l2, 'inc-1', 'acct-editor');
  assert.deepEqual([other.ok, other.selfApproved], [true, false]);
});

test('install secret: generate in-app, hashed record, admin reveal/rotate, webtrigger accepts', async () => {
  const deps = mkDeps();
  const before = await getSecretStatus(principalCtx(null), deps);
  assert.deepEqual([before.configured, before.source, before.isAdmin], [false, 'none', true]);
  assert.equal((await revealInstallSecret(principalCtx(null), deps)).ok, false); // nothing to reveal yet

  const gen = await rotateInstallSecret(principalCtx(null), deps);
  assert.equal(gen.ok, true);
  assert.equal(gen.rotated, false);
  assert.match(gen.secret, /^br_/);
  // Record holds only the hash; plaintext is the separate secret-store half.
  assert.equal(deps.secretBox.record.hash, hashSecret(gen.secret));
  assert.ok(!JSON.stringify(deps.secretBox.record).includes(gen.secret));
  const status = await getSecretStatus(principalCtx(null), deps);
  assert.deepEqual([status.configured, status.source, status.revealable], [true, 'in-app', true]);
  assert.ok(!JSON.stringify(status).includes(gen.secret)); // status never leaks it

  const revealed = await revealInstallSecret(principalCtx(null), deps);
  assert.equal(revealed.secret, gen.secret);

  // Webtriggers accept it via the stored hash (async config like index.js).
  const cfg = async () => ({ hashes: [deps.secretBox.record.hash], secrets: [] });
  const mcpBody = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const req = (secret) => ({ method: 'POST', headers: { 'x-burnrate-secret': [secret] }, body: mcpBody });
  assert.equal((await handleMcpRequest(req(gen.secret), deps, cfg)).statusCode, 200);
  assert.equal((await handleMcpRequest(req('br_wrong'), deps, cfg)).statusCode, 401);
  assert.equal((await handleIngest({ method: 'POST', headers: { 'x-burnrate-secret': [gen.secret] }, body: '{}' }, deps, cfg)).statusCode, 200);
  assert.equal((await checkSecret(req(gen.secret), { hashes: [hashSecret(gen.secret)] })).ok, true);
  assert.equal((await checkSecret(req(gen.secret), async () => ({ hashes: [], secrets: [] }))).status, 503);

  // Rotate: old value dies immediately, new one works and reveals.
  const rot = await rotateInstallSecret(principalCtx(null), deps);
  assert.deepEqual([rot.ok, rot.rotated], [true, true]);
  assert.notEqual(rot.secret, gen.secret);
  assert.equal((await handleMcpRequest(req(gen.secret), deps, cfg)).statusCode, 401);
  assert.equal((await handleMcpRequest(req(rot.secret), deps, cfg)).statusCode, 200);
  assert.equal((await revealInstallSecret(principalCtx(null), deps)).secret, rot.secret);

  // Non-admin: reveal/rotate refused, status still readable without the value.
  const deps2 = mkDeps({ siteAdmin: false });
  deps2.secretBox.value = deps.secretBox.value;
  deps2.secretBox.record = deps.secretBox.record;
  assert.equal((await revealInstallSecret(principalCtx(null, 'acct-editor'), deps2)).ok, false);
  assert.equal((await rotateInstallSecret(principalCtx(null, 'acct-editor'), deps2)).ok, false);
  const st2 = await getSecretStatus(principalCtx(null, 'acct-editor'), deps2);
  assert.deepEqual([st2.configured, st2.isAdmin], [true, false]);
  assert.ok(!JSON.stringify(st2).includes(rot.secret));
  // No verified principal at all: refused even for an admin-shaped deps.
  assert.equal((await rotateInstallSecret({ context: {} }, deps)).ok, false);
});

test('hook allowlist: _development/_production suffixed names pass, other suffixes do not', () => {
  for (const name of [
    'mcp__burnrate__request-increase_development',
    'mcp__burnrate__request-increase_production',
    'mcp__burnrate__get-budget_development',
    'mcp__rovo__get-budget_production',
    'mcp__atlassian__request_increase_development',
  ]) assert.equal(isAllowlistedTool(name), true, name);
  for (const name of [
    'mcp__burnrate__request-increase_evil',
    'mcp__burnrate__request-increase_development_evil',
    'mcp__burnrate__reserve-budget_development',
    'mcp__burnrate-evil__request-increase_development',
    'request-increase_development',
  ]) assert.equal(isAllowlistedTool(name), false, name);
});

test('sample seed: one click writes labelled ledgers, refusals tryable, clear/reset reversible', async () => {
  const deps = mkDeps();
  const seeded = await seedSampleData({ payload: {}, ...principalCtx(null) }, deps);
  assert.equal(seeded.ok, true);
  assert.deepEqual(seeded.seeded.map((x) => [x.issueKey, x.verdict, x.budgetUsd, x.spentUsd]),
    [['BURN-1', 'over', 2, 2.37], ['BURN-2', 'within', 5, 1.84], ['BURN-3', 'within', 1, 0.62]]);
  const l1 = deps.db.get('BURN-1');
  assert.equal(summary(l1).sampleSeeded, true);
  assert.equal(summary(l1).sampleSpendUsd, 2.37);
  assert.equal(l1.increaseRequests[0].status, 'pending');
  assert.match(l1.increaseRequests[0].reason, /^\[SAMPLE\]/);
  assert.ok(l1.events.filter((e) => e.kind === 'spend').every((e) => e.sample && /\(SAMPLE\)/.test(e.model)));

  // Idempotent: seeding again changes nothing.
  const again = await seedSampleData({ payload: {}, ...principalCtx(null) }, deps);
  assert.ok(again.seeded.every((x) => x.alreadySeeded));
  assert.equal(deps.db.get('BURN-1').spentUsd, 2.37);

  // Dashboard surfaces the seeded keys for the controls.
  const dash = await getDashboard(principalCtx(null), deps);
  assert.deepEqual(dash.sample.seededIssueKeys, ['BURN-1', 'BURN-2', 'BURN-3']);
  assert.equal(dash.secret.configured, false);

  // Two refusals, tryable against the real rules.
  const reserveTry = await trySampleRefusal({ payload: { issueKey: 'BURN-1', kind: 'reserve' }, ...principalCtx(null) }, deps);
  assert.deepEqual([reserveTry.ok, reserveTry.refused, reserveTry.attemptedUsd], [true, true, 0.5]);
  assert.match(reserveTry.reason, /only \$0\.00 is unreserved|request_increase/);
  assert.equal(deps.db.get('BURN-1').reservations.length, 0); // nothing written
  const doneTry = await trySampleRefusal({ payload: { issueKey: 'BURN-1', kind: 'done' }, ...principalCtx(null) }, deps);
  assert.deepEqual([doneTry.ok, doneTry.refused], [true, true]);
  assert.match(doneTry.reason, /over its AI budget|spent \$2\.37 of its \$2\.00/);

  // Approve the SAMPLE increase as the solo admin, then clear: sample layer
  // gone, pre-seed (unconfigured) budget restored.
  const approved = await approve({ payload: { id: 'inc-1' }, ...principalCtx('BURN-1') }, deps);
  assert.equal(approved.ok, true);
  const cleared = await clearSampleData({ payload: {}, ...principalCtx(null) }, deps);
  assert.equal(cleared.ok, true);
  assert.ok(cleared.cleared.every((c) => c.cleared));
  const after = deps.db.get('BURN-1');
  assert.deepEqual([after.spentUsd, after.sampleSpendUsd, after.budgetSet, after.increaseRequests.length], [0, 0, false, 0]);
  assert.equal(summary(after).verdict, 'unconfigured');

  // Reset path: seed again after clear works from scratch.
  const reseeded = await seedSampleData({ payload: { issueKeys: ['BURN-1'] }, ...principalCtx(null) }, deps);
  assert.deepEqual([reseeded.ok, reseeded.seeded[0].spentUsd], [true, 2.37]);
});

test('sample seed guards: project admin required, real spend refused, no issue is actionable', async () => {
  const noAdmin = mkDeps({ projectAdmin: false });
  const denied = await seedSampleData({ payload: {}, ...principalCtx(null) }, noAdmin);
  assert.equal(denied.ok, false);
  assert.match(denied.reason, /project admin/);
  assert.equal(noAdmin.db.size, 0);

  const real = mkDeps({ recent: ['BURN-1'] });
  const l = emptyLedger('BURN-1', 5); l.spentUsd = 1.23;
  real.db.set('BURN-1', l);
  const refused = await seedSampleData({ payload: {}, ...principalCtx(null) }, real);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /real \(non-sample\) spend/);
  assert.equal(real.db.get('BURN-1').spentUsd, 1.23);

  const empty = mkDeps({ recent: [] });
  const none = await seedSampleData({ payload: {}, ...principalCtx(null) }, empty);
  assert.equal(none.ok, false);
  assert.match(none.reason, /Create an issue first/);
});

test('Setup includes hook install steps and secret/sample controls (UI source)', () => {
  const lib = fs.readFileSync(new URL('../static/shared/lib.jsx', import.meta.url), 'utf8');
  assert.match(lib, /The hook that stops the agent/);
  assert.match(lib, /burnrate-setup\.mjs/);
  assert.match(lib, /hooks\/burnrate-hook\.mjs/);
  assert.match(lib, /BURNRATE_FAIL_CLOSED/);
  assert.match(lib, /_development/);
  const app = fs.readFileSync(new URL('../static/dashboard/src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /Generate install secret/);
  assert.match(app, /Reveal secret/);
  assert.match(app, /Rotate secret/);
  assert.match(app, /SampleControls/);
  const sample = fs.readFileSync(new URL('../static/dashboard/src/Sample.jsx', import.meta.url), 'utf8');
  assert.match(sample, /Seed sample data/);
  assert.match(sample, /<TryChecks/);
  assert.match(sample, /Clear sample/);
  // Outcome-neutral labels: the button must not announce "refused" before the check runs.
  const checks = fs.readFileSync(new URL('../static/shared/TryChecks.jsx', import.meta.url), 'utf8');
  assert.match(checks, /as the agent/);
  assert.match(checks, /Check the Done gate/);
  assert.ok(!/— refused/.test(checks));
});

test('identity through runAction: principal and legacy accountId are verified, an empty context is unknown', async () => {
  const cases = [
    [{ principal: { accountId: 'acct-new' } }, ['acct-new', true]],
    [{ accountId: 'acct-old' }, ['acct-old', true]],
    [{}, ['unknown', false]],
    [undefined, ['unknown', false]],
  ];
  for (const [context, expected] of cases) {
    const deps = { load: async () => emptyLedger('BURN-3', 5), save: async () => {}, jira: { canBrowse: async () => true, canEdit: async () => true } };
    const r = await runAction('request_increase', { issueKey: 'BURN-3', amountUsd: 1 }, deps, context);
    assert.deepEqual([r.request.who, r.request.identityVerified], expected);
  }
});
