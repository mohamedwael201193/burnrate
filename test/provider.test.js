// Provider receipts, strict verification, the connector that sends them, the workflow gate and the guided demo, through the
// functions Forge calls (src/index.js) on the offline stand-in.
import '../scripts/lib/forge-loader.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { forge, fakeSite } from '../scripts/lib/fake-forge.mjs';
import { buildReceipts, litellmTags, newKey, send, signReceipt, SOURCES } from '../connectors/provider-receipt.mjs';
import { applyVerified, clearSampleLedger, confirmSpend, emptyLedger, gapUsd, offLog, seedSampleLedger, DEMO_PLAN } from '../src/budget.js';
import { coverageGap, doneDecision } from '../src/done.js';
import { coverageOf, isPublicKey, readReceipt } from '../src/provider.js';
import { checkReceipt } from '../src/receipt.js';
import { sealedStore, TEST_KEY } from './helpers/sealed.js';

const app = await import('../src/index.js');
const ADMIN = 'acct-admin';
const EDITOR = 'acct-editor';
const key = newKey();
const now = () => new Date().toISOString();
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const call = (name, payload = {}, user = ADMIN, issue = 'BURN-1') => { forge.user = user; return app.panelResolver({ call: { functionKey: name, payload }, context: { extension: { issue: { key: issue }, project: { key: 'BURN' } } } }, { principal: { accountId: user } }); };
const post = async (body) => { const out = await app.mcp({ method: 'POST', body: JSON.stringify(body), userPath: '/burnrate/receipt', headers: {}, queryParameters: {} }); return { status: out.statusCode, ...JSON.parse(out.body) }; };
const receipt = (issues, more = {}) => signReceipt({ v: 1, source: 'litellm', through: now(), issues, ...more }, key.pem);
const done = (k = 'BURN-1') => app.validate({ issue: { key: k } });

beforeEach(() => {
  forge.reset();
  forge.can = { [ADMIN]: ['BROWSE_PROJECTS', 'EDIT_ISSUES', 'ADMINISTER_PROJECTS', 'ADMINISTER'], [EDITOR]: ['BROWSE_PROJECTS', 'EDIT_ISSUES'] };
  forge.kv.set('site-settings', { tickets: 'optional' });
});

// --- receipts --------------------------------------------------------------------
test('receipt endpoint: no key 503, bad signature 401, bad content 400, repeat 200, older 409', async () => {
  const good = receipt([{ issueKey: 'BURN-1', usd: 4.5 }]);
  assert.deepEqual([(await post(good)).status, (await post(good)).code], [503, 'NO_PROVIDER_KEY']);
  assert.equal((await call('setProviderKey', { publicKey: key.publicKey })).ok, true);
  for (const bad of [{}, null, { ...good, signature: 'AAAA' }, { ...good, receipt: `${good.receipt}A` }, signReceipt({ v: 1 }, newKey().pem)]) assert.equal((await post(bad)).status, 401);
  for (const bad of [{ v: 2 }, { through: 'x' }, { through: new Date(Date.now() + 3600e3).toISOString() }, { source: '<b>' }, { unmappedUsd: -1 }]) assert.equal((await post(receipt([], bad))).status, 400, JSON.stringify(bad));
  for (const bad of [[{ issueKey: 'x', usd: 1 }], [{ issueKey: 'BURN-1', usd: -1 }], [{ issueKey: 'BURN-1', usd: '1' }], [{ issueKey: 'BURN-1', usd: 1 }, { issueKey: 'BURN-1', usd: 1 }], Array.from({ length: 26 }, (_, i) => ({ issueKey: `BURN-${i}`, usd: 1 }))]) assert.equal((await post(receipt(bad))).status, 400);
  assert.equal(forge.kv.has('ledger:BURN-1'), false, 'nothing was written by a refused receipt');
  const first = await post(good);
  assert.deepEqual([first.status, first.changed], [200, ['BURN-1']]);
  assert.equal((await post(good)).repeated, true);
  assert.equal((await post(receipt([{ issueKey: 'BURN-1', usd: 0.01 }], { through: ago(5) }))).code, 'STALE_RECEIPT');
  assert.equal(forge.kv.get('ledger:BURN-1').verified.usd, 4.5);
});

test('a lower total from the provider is taken over: totals are the provider\'s word, not a maximum', async () => {
  await call('setProviderKey', { publicKey: key.publicKey });
  await post(receipt([{ issueKey: 'BURN-1', usd: 4.5 }], { through: ago(5) }));
  await post(receipt([{ issueKey: 'BURN-1', usd: 2 }]));
  assert.equal(forge.kv.get('ledger:BURN-1').verified.usd, 2);
});

test('coverage: a stored receipt under another key, or one marked `more`, counts for nothing', () => {
  const row = { publicKey: key.publicKey, keyId: 'k' };
  assert.equal(coverageOf(null, receipt([])).configured, false);
  assert.ok(coverageOf(row, receipt([])).through);
  assert.equal(coverageOf({ ...row, publicKey: newKey().publicKey }, receipt([])).through, null);
  assert.equal(coverageOf(row, receipt([], { more: true })).through, null);
  assert.equal(coverageOf(row, null).through, null);
  assert.ok(isPublicKey(` ${key.publicKey}\n`));
  assert.ok(!isPublicKey(key.pem) && !isPublicKey('brk_short'));
  assert.match(readReceipt('####').error, /JSON/);
});

test('tolerance: a cent or 5% is not a gap; more is, on every site', () => {
  const l = (spent, billed) => { const x = Object.assign(emptyLedger('BURN-1', 50), { spentUsd: spent }); applyVerified(x, { usd: billed, through: now(), source: 's', keyId: 'k' }); return x; };
  assert.deepEqual([gapUsd(l(0, 0.01)), gapUsd(l(9.5, 10)), gapUsd(l(12, 10))], [0, 0, 0]);
  assert.deepEqual([gapUsd(l(0, 0.02)), gapUsd(l(9.4, 10))], [0.02, 0.6]);
  const d = doneDecision(l(0.01, 4.5));
  assert.equal(d.code, 'UNDER_REPORTED');
  assert.match(d.message, /reported \$0\.01 vs verified provider usage \$4\.50 on BURN-1\. \$4\.49 was billed and never reported, so Done is BLOCKED/);
});

test('coverage gap: none, too old, or behind the agent\'s last act', () => {
  const l = emptyLedger('BURN-1', 5);
  const at = (through) => coverageGap(l, { configured: true, through });
  assert.deepEqual([coverageGap(l, { configured: false }), at(null), at(ago(25 * 60)), at(ago(60))], ['key', 'none', 'old', null]);
  l.events.push({ kind: 'spend', at: ago(30) });
  assert.deepEqual([at(ago(60)), at(ago(10))], ['behind', null]);
});

test('cost above the provider\'s log: a person can accept it only where the site verifies strictly, and it stays accepted', () => {
  const l = Object.assign(emptyLedger('BURN-1', 5), { spentUsd: 1, proofBasis: 'metered', sealCheck: 'valid' });
  assert.equal(offLog(l), 1);
  assert.equal(confirmSpend(l, { amountUsd: 0 }, ADMIN, { isAdmin: true }).ok, false);
  assert.equal(confirmSpend(l, { amountUsd: 0 }, ADMIN, { isAdmin: true, strict: true }).ok, true);
  assert.equal(offLog(l), 0);
  l.spentUsd = 2;
  assert.equal(offLog(l), 1, 'later cost is asked about again');
});

test('a record signed before provider receipts existed is still valid, and cannot carry a provider figure', async () => {
  const db = new Map();
  await sealedStore(db).save(Object.assign(emptyLedger('BURN-1', 5), { spentUsd: 1, proofBasis: 'metered' }));
  const { verified, offLogUsd, ...old } = db.get('BURN-1');
  assert.deepEqual([verified, offLogUsd], [null, 0]);
  const signed = fs.readFileSync(new URL('../src/receipt.js', import.meta.url), 'utf8').match(/const listedText = [\s\S]*?\n\]\);/)[0];
  const text = new Function('none', 'bit', 'l', 'r', `${signed.replace('const listedText =', 'const f =')} return f(l, r);`);
  const r = { ...old.receipt, v: 1 };
  r.sig = crypto.createHmac('sha256', TEST_KEY).update(text((v) => v ?? null, (v) => (v ? 1 : 0), old, r)).digest('hex');
  assert.equal(checkReceipt({ ...old, receipt: r }, 'BURN-1', TEST_KEY), 'valid');
  assert.equal(checkReceipt({ ...old, receipt: r, verified: { usd: 0 } }, 'BURN-1', TEST_KEY), 'altered');
});

// --- settings and the key -----------------------------------------------------------
test('strict verification needs a key first; taking the key off ends it; only a site admin may do either', async () => {
  assert.match((await call('setSiteSettings', { spendProof: 'provider' })).reason, /Add the provider key first/);
  assert.match((await call('setProviderKey', { publicKey: key.publicKey }, EDITOR)).reason, /site admin/);
  assert.match((await call('setProviderKey', { publicKey: 'brk_x' })).reason, /starts with brk_/);
  assert.equal((await call('setProviderKey', { publicKey: key.publicKey })).provider.configured, true);
  assert.equal((await call('setSiteSettings', { spendProof: 'provider' })).settings.spendProof, 'provider');
  assert.equal((await call('getDashboard')).provider.configured, true);
  assert.equal((await call('setProviderKey', { publicKey: null })).ok, true);
  assert.equal((await call('getDashboard')).settings.spendProof, 'reported');
});

test('strict site: the message names what is missing, step by step, until Done opens', async () => {
  await call('setProviderKey', { publicKey: key.publicKey });
  await call('setSiteSettings', { spendProof: 'provider' });
  await call('confirmSpend', { amountUsd: 0 });
  assert.match((await done()).errorMessage, /none has arrived yet/);
  await post(receipt([{ issueKey: 'BURN-1', usd: 4.5 }]));
  assert.match((await done()).errorMessage, /BLOCKED/);
  forge.user = EDITOR;
  assert.equal((await call('confirmForIssue', { issueKey: 'BURN-1', amountUsd: 4.5 }, 'acct-nobody')).ok, false);
  await call('setBudget', { budgetUsd: 10 });
  assert.equal((await call('confirmForIssue', { issueKey: 'BURN-1', amountUsd: 4.5 }, EDITOR)).ok, false, 'an editor may not');
  assert.equal((await call('confirmForIssue', { issueKey: 'BURN-1', amountUsd: 4.5 })).ok, true);
  assert.equal((await done()).result, true);
});

test('unreadable settings on Done: refused, because whether the site is strict is not known', async () => {
  const { doneRulesOf } = await import('../src/done.js');
  assert.equal((await doneRulesOf({ getSettings: async () => { throw new Error('down'); } })).spendProof, 'unknown');
});

test('reconcile-status shows reported against verified', async () => {
  await call('setProviderKey', { publicKey: key.publicKey });
  await post(receipt([{ issueKey: 'BURN-1', usd: 4.5 }]));
  forge.user = EDITOR;
  const out = await app.reconcileStatus({ issueKey: 'BURN-1' }, { principal: { accountId: EDITOR } });
  assert.equal(out.doneAllowed, false);
  assert.deepEqual([out.provider.reportedUsd, out.provider.verifiedUsd, out.provider.unreportedUsd], [0, 4.5, 4.5]);
});

// --- the connector -------------------------------------------------------------------
test('connector: rows become signed totals per issue, 25 at a time, and unknown keys are shown', async () => {
  const rows = [{ key: 'BURN-1', usd: 0.1, requests: 1 }, { key: 'BURN-1', usd: 0.2, requests: 1 }, { key: 'sk-team', usd: 3 }, { key: null, usd: 1 }, { key: 'constructor', usd: 1 }];
  const [one] = buildReceipts({ source: 'litellm', through: now(), rows, map: { 'sk-team': 'BURN-2' } });
  assert.deepEqual(one.issues, [{ issueKey: 'BURN-1', usd: 0.3, requests: 2 }, { issueKey: 'BURN-2', usd: 3, requests: 0 }]);
  assert.equal(one.unmappedUsd, 2);
  const many = buildReceipts({ source: 's', through: now(), rows: Array.from({ length: 51 }, (_, i) => ({ key: `BURN-${i + 1}`, usd: 1 })) });
  assert.deepEqual(many.map((r) => [r.issues.length, r.more === true]), [[25, true], [25, true], [1, false]]);
  assert.throws(() => buildReceipts({ source: 's', through: now(), rows: [{ key: 'BURN-1', usd: NaN }] }), /no amount/);
  await call('setProviderKey', { publicKey: key.publicKey });
  const answers = await send(many, { url: 'https://example.invalid/mcp/', pem: key.pem, fetchImpl: async (url, init) => {
    assert.equal(url, 'https://example.invalid/mcp/burnrate/receipt');
    const { status, ...body } = await post(JSON.parse(init.body));
    return { status, ok: status < 300, json: async () => body };
  } });
  assert.deepEqual(answers.map((a) => a.status), [200, 200, 200]);
  assert.equal(forge.kv.get('ledger:BURN-51').verified.usd, 1);
});

const web = (pages, seen = []) => Object.assign(async (url, init) => { seen.push({ url: new URL(url), headers: init.headers }); return { ok: true, status: 200, json: async () => pages(new URL(url)) }; }, { seen });
const DAY = 86400000;
const START = Date.parse('2026-12-01T00:00:00Z');
test('connector: LiteLLM is read day by day until an empty page', async () => {
  const f = web((u) => ({ data: u.searchParams.get('page') === '1' ? [{ spend: 0.5, metadata: { user_api_key_alias: 'BURN-1' } }] : [], total_pages: 1 }));
  const out = await SOURCES.litellm({ env: { LITELLM_URL: 'https://llm.example/', LITELLM_KEY: 'k' }, since: START, now: START + 2 * DAY, fetchImpl: f });
  assert.equal(out.rows.length, 2);
  assert.equal(f.seen.length, 4);
  assert.equal(f.seen[0].url.searchParams.get('start_date'), '2026-12-01 00:00:00');
  assert.equal(f.seen[0].headers.Authorization, 'Bearer k');
  assert.ok(Date.parse(out.through) < START + 2 * DAY);
});
test('connector: Anthropic amounts are cents, and `through` is the time the provider says its data reaches', async () => {
  const f = web((u) => (u.searchParams.get('page') ? { data: [{ group: { api_key_id: 'k2' }, cost: { amount: '50' } }], data_refreshed_at: '2026-12-02T03:00:00Z', next_page: null }
    : { data: [{ group: { api_key_id: 'k1' }, cost: { amount: '449.5' } }], next_page: 'p2' }));
  const out = await SOURCES.anthropic({ env: { ANTHROPIC_ADMIN_KEY: 'k' }, since: START, now: START + 2 * DAY, fetchImpl: f });
  assert.deepEqual(out.rows.map((r) => [r.key, r.usd]), [['k1', 4.495], ['k2', 0.5]]);
  assert.equal(out.through, '2026-12-02T03:00:00Z');
  await assert.rejects(SOURCES.anthropic({ env: {}, since: START, now: START + DAY, fetchImpl: f }), /set ANTHROPIC_ADMIN_KEY/);
});
test('connector: OpenAI is whole days only, and pages are followed', async () => {
  const f = web((u) => (u.searchParams.get('page') ? { data: [{ results: [{ api_key_id: 'k', amount: { value: 1 } }] }], has_more: false } : { data: [{ results: [{ api_key_id: 'k', amount: { value: 2 } }] }], has_more: true, next_page: 'n' }));
  const out = await SOURCES.openai({ env: { OPENAI_ADMIN_KEY: 'k' }, since: START, now: START + 1.5 * DAY, fetchImpl: f });
  assert.equal(out.rows.reduce((s, r) => s + r.usd, 0), 3);
  assert.equal(out.through, '2026-12-02T00:00:00.000Z');
});
test('connector: as a command, new-key writes a private file once and prints only the public half', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brk-'));
  const file = path.join(dir, 'k.pem');
  const script = fileURLToPath(new URL('../connectors/provider-receipt.mjs', import.meta.url));
  try {
    const out = execFileSync(process.execPath, [script, 'new-key', '--key', file], { encoding: 'utf8' });
    assert.ok(isPublicKey(out.trim().split('\n').at(-1)));
    assert.ok(!out.includes('PRIVATE KEY'));
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.throws(() => execFileSync(process.execPath, [script, 'new-key', '--key', file], { stdio: 'pipe' }));
  } finally { fs.rmSync(dir, { recursive: true }); }
});

// --- the gate and the guided demo -------------------------------------------------------
const OTHER = { ruleKey: 'forge:expression-validator', parameters: { key: 'ari:cloud:ecosystem::extension/another-app/env/static/their-gate' } };
test('guided demo: one click makes the ticket and the gate, Jira refuses, a person counts it, Jira lets it through, all is removed', async () => {
  const site = forge.site = fakeSite({ validate: app.validate, otherRule: OTHER });
  const made = await call('startDemo', { projectKey: 'BURN' });
  assert.equal(made.ok, true, made.reason);
  assert.deepEqual([made.reportedUsd, made.verifiedUsd, made.gapUsd, made.gateAdded], [0.01, 4.5, 4.49, true]);
  assert.equal(site.door().validators.length, 2);
  const no = await call('moveDemo', { issueKey: made.issueKey });
  assert.equal(no.jira.status, 400);
  assert.match(no.jira.message, /^Burnrate: reported \$0\.01 vs verified provider usage \$4\.50 on BURN-100\. .*BLOCKED \(SAMPLE data\)/);
  assert.equal(site.state.issues.get(made.issueKey).status, 'To Do');
  assert.equal((await call('confirmForIssue', { issueKey: made.issueKey, amountUsd: 4.49 })).ok, true);
  const yes = await call('moveDemo', { issueKey: made.issueKey });
  assert.deepEqual([yes.jira.status, yes.jira.moved, yes.spentUsd], [204, true, 4.5]);
  assert.match((await call('clearSampleData', { issueKeys: [made.issueKey] })).reason || 'left alone', /demo|left alone/);
  assert.equal((await call('endDemo', { issueKey: made.issueKey })).gateRemoved, true);
  assert.deepEqual(site.door().validators, [OTHER], 'another app\'s rule is untouched');
  assert.equal(site.state.issues.size, 0);
  assert.equal(forge.kv.has(`ledger:${made.issueKey}`), false);
  assert.deepEqual(forge.kv.get('gates'), []);
});
test('guided demo: a gate that was there before stays; a shared workflow is asked about first; an uneditable one is left alone', async () => {
  forge.site = fakeSite({ validate: app.validate });
  assert.equal((await call('setGate', { projectKey: 'BURN', on: true })).changed, true);
  const made = await call('startDemo', { projectKey: 'BURN' });
  assert.equal(made.gateAdded, false);
  assert.equal((await call('endDemo', { issueKey: made.issueKey })).gateRemoved, false);
  assert.equal((await call('getGate', { projectKey: 'BURN' })).gate.attached, true);
  forge.site = fakeSite({ validate: app.validate, shared: 2 });
  const asked = await call('startDemo', { projectKey: 'BURN' });
  assert.deepEqual([asked.ok, asked.shared, forge.site.state.updates, forge.site.state.issues.size], [false, 2, 0, 0]);
  assert.equal((await call('startDemo', { projectKey: 'BURN', allowShared: true })).ok, true);
  forge.site = fakeSite({ validate: app.validate, editable: false });
  assert.match((await call('startDemo', { projectKey: 'BURN' })).reason, /does not allow changes/);
});
test('guided demo: needs a project admin, and never touches a ticket it did not make', async () => {
  const site = forge.site = fakeSite({ validate: app.validate });
  for (const name of ['startDemo', 'setGate']) assert.match((await call(name, { projectKey: 'BURN', on: true }, EDITOR)).reason, /project admin/);
  await call('setBudget', { budgetUsd: 5 });
  site.state.issues.set('BURN-1', { status: 'To Do' });
  for (const name of ['moveDemo', 'endDemo']) assert.match((await call(name, { issueKey: 'BURN-1' })).reason, /not a ticket the demo made/);
  assert.equal(site.state.issues.size, 1);
});
test('uninstall: every gate the app attached is taken off, and nothing else', async () => {
  const site = forge.site = fakeSite({ validate: app.validate, otherRule: OTHER });
  await call('setGate', { projectKey: 'BURN', on: true });
  assert.equal(site.door().validators.length, 2);
  await app.beforeUninstall();
  assert.deepEqual(site.door().validators, [OTHER]);
});
test('the demo\'s sample figures are only ever sample money', () => {
  const l = emptyLedger('BURN-1');
  seedSampleLedger(l, DEMO_PLAN, ADMIN);
  assert.equal(gapUsd(l), 4.49);
  confirmSpend(l, { amountUsd: 4.49 }, ADMIN, { isAdmin: true });
  assert.deepEqual([l.spentUsd, l.sampleSpendUsd, gapUsd(l)], [4.5, 4.5, 0]);
  clearSampleLedger(l, ADMIN);
  assert.deepEqual([l.spentUsd, l.verified, l.confirmations.length], [0, null, 0]);
});

test('connector: one shared key is split by the issue each request names, only inside the projects listed; keys per issue still win', () => {
  const map = { team: { tag: 'issue_key', projects: ['BURN'] }, 'key-7': 'BURN-7' };
  const row = (key, usd, tags) => ({ key, usd, requests: 1, tags });
  const [r] = buildReceipts({ source: 'litellm', through: now(), map, rows: [
    row('team', 1, { issue_key: 'BURN-1' }), row('team', 2, { issue_key: 'BURN-1' }), row('team', 4, { issue_key: 'BURN-2' }),
    row('team', 8, { issue_key: 'PAY-1' }), row('team', 16, {}), row('team', 32), row('team', 64, { issue_key: 'BURN' }), row('team', 128, { issue_key: 7 }),
    row('key-7', 256, { issue_key: 'BURN-1' }), row('BURN-3', 512, { issue_key: 'BURN-1' }), row('stranger', 1024, { issue_key: 'BURN-1' }),
  ] });
  assert.deepEqual(r.issues.map((i) => [i.issueKey, i.usd]), [['BURN-1', 3], ['BURN-2', 4], ['BURN-3', 512], ['BURN-7', 256]]);
  assert.equal(r.unmappedUsd, 8 + 16 + 32 + 64 + 128 + 1024, 'what no rule places is reported, not dropped');
  for (const bad of [{}, { projects: [] }, { projects: 'BURN' }, { projects: ['burn'] }, { tag: '', projects: ['BURN'] }]) assert.throws(() => buildReceipts({ source: 's', through: now(), rows: [], map: { team: bad } }), /needs the project keys/);
});

test('connector: where LiteLLM keeps a request\'s labels', async () => {
  assert.deepEqual(litellmTags({ metadata: { spend_logs_metadata: { issue_key: 'BURN-1' } }, request_tags: ['issue_key:BURN-2', 'a:b:c', 'plain'] }), { issue_key: 'BURN-1', a: 'b:c' });
  assert.deepEqual(litellmTags({ request_tags: '["issue_key: BURN-2"]' }), { issue_key: 'BURN-2' });
  assert.deepEqual([litellmTags({}), litellmTags({ metadata: null, request_tags: 'x' })], [{}, {}]);
  const out = await SOURCES.litellm({ env: { LITELLM_URL: 'https://l.example', LITELLM_KEY: 'k' }, since: Date.now() - 1000, now: Date.now(),
    fetchImpl: async (u) => Response.json({ data: /page=1&/.test(u) ? [{ spend: 0.5, metadata: { user_api_key_alias: 'team', spend_logs_metadata: { issue_key: 'BURN-1' } } }] : [] }) });
  assert.deepEqual(out.rows, [{ key: 'team', usd: 0.5, requests: 1, tags: { issue_key: 'BURN-1' } }]);
});
