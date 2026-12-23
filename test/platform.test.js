// The Jira and Confluence surfaces and the signed record, through src/index.js with Forge replaced by an offline stand-in.
import '../scripts/lib/forge-loader.mjs';
import { test } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { forge } from '../scripts/lib/fake-forge.mjs';
import { checkManifest } from '../scripts/manifest-check.mjs';
import { sprintJql } from '../src/audit.js';
import { emptyLedger } from '../src/budget.js';
import { checkReceipt, createLedgerStore, createReceiptKey } from '../src/receipt.js';
import { hashSecret, secretHashKeyOf } from '../src/secret.js';
import standIn from '../static/mirror/src/node/crypto.js';
import { TEST_KEY, agentSecret, sealedStore } from './helpers/sealed.js';

const app = await import('../src/index.js');
const checked = checkManifest();
console.log = () => {}; // the app's own server log

const PERSON = 'acct-person-7f3a';
const AGENT = 'acct-agent-91bc';
const ALL = ['BROWSE_PROJECTS', 'EDIT_ISSUES', 'ADMINISTER_PROJECTS', 'ADMINISTER'];
function site() {
  forge.reset();
  forge.can = { [PERSON]: ALL, [AGENT]: ['BROWSE_PROJECTS', 'EDIT_ISSUES'], viewer: ['BROWSE_PROJECTS'] };
  for (const p of ['BURN', 'OPS']) forge.kv.set(secretHashKeyOf(p), { hash: hashSecret(agentSecret(p)) });
}
const call = (resolver) => (name, payload, { user = PERSON, key } = {}) => {
  forge.user = user;
  return app[resolver]({ call: { functionKey: name, payload }, context: { extension: key ? { issue: { key } } : {} } }, { principal: { accountId: user } });
};
const panel = call('panelResolver');
const gadget = call('gadgetResolver');
const audit = call('auditResolver');
const action = (name, input, user = AGENT) => { forge.user = user; return app[name](input, { principal: { accountId: user } }); };
const budget = async (key, budgetUsd) => { const out = await panel('setBudget', { budgetUsd }, { key }); assert.equal(out.ok, true, out.reason); };
const attr = (key, v) => ({ key, value: typeof v === 'number' ? { doubleValue: v } : { stringValue: v } });
let n = 0;
const spend = async (key, cost, ticket) => {
  const logRecords = [{ body: { stringValue: 'claude_code.api_request' }, attributes: [attr('session.id', `s-${key}`), attr('request_id', `p${++n}`), attr('cost_usd', cost)] }];
  const out = await app.ingest({ method: 'POST', headers: { 'x-burnrate-secret': [agentSecret(key.split('-')[0])], 'x-burnrate-actor': [AGENT], ...(ticket ? { 'x-burnrate-ticket': [ticket] } : {}) }, userPath: '', queryParameters: {},
    body: JSON.stringify({ resourceLogs: [{ resource: { attributes: [attr('burnrate.issue', key)] }, scopeLogs: [{ logRecords }] }] }) });
  assert.equal(out.statusCode, 200, out.body);
};
const cap = async (capUsd) => { const out = await panel('setProjectCap', { projectKey: 'BURN', capUsd }); assert.equal(out.ok, true, out.reason); };
const search = (key) => { const p = forge.properties.get(key); return [p.search.status, p.search.spendUsd, p.budgetUsd, p.search.overCap, p.search.unreported]; };

test('JQL property: rewritten after every budget, reservation, spend, approval and confirmation', async () => {
  site();
  await budget('BURN-1', 1);
  assert.deepEqual(search('BURN-1'), ['no-receipt', 0, 1, 'no', 'no']);
  const r = await action('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
  assert.deepEqual(search('BURN-1'), ['unreported', 0, 1, 'no', 'yes']);
  await spend('BURN-1', 1, r.ticket);
  assert.deepEqual(search('BURN-1'), ['over-budget', 1, 1, 'yes', 'no']);
  const asked = await action('requestIncreaseAction', { issueKey: 'BURN-1', amountUsd: 2, reason: 'x' });
  await panel('approve', { id: asked.request.id }, { key: 'BURN-1' });
  assert.deepEqual(search('BURN-1'), ['ready', 1, 3, 'no', 'no']);
  await assert.rejects(spend('BURN-1', 0.5), /TICKET_OVER_AMOUNT/); // more than the reservation, so it is held
  assert.deepEqual(search('BURN-1'), ['held', 1, 3, 'no', 'yes']);
  await budget('BURN-2', 1);
  await panel('confirmSpend', { amountUsd: 0 }, { key: 'BURN-2' });
  assert.deepEqual(search('BURN-2'), ['ready', 0, 1, 'no', 'no']);
  assert.ok(![...forge.properties.values()].some((p) => JSON.stringify(p).includes('acct-')), 'names no account');
});

test('JQL property: every alias in the manifest points at a value the app writes, of the declared type', async () => {
  site();
  await budget('BURN-1', 1);
  const { manifest } = await checked;
  const values = manifest.modules['jira:entityProperty'][0].values;
  for (const name of ['burnrateStatus', 'burnrateSpendUsd', 'burnrateBudgetUsd', 'burnrateOverCap', 'burnrateUnreported']) assert.ok(values.some((v) => v.searchAlias === name), name);
  for (const v of values) {
    const found = v.path.split('.').reduce((o, k) => o?.[k], forge.properties.get('BURN-1'));
    assert.equal(typeof found, v.type, v.path);
  }
});

test('JQL property: crossing a project cap, and raising it, updates the project\'s other issues', async () => {
  site();
  for (const key of ['BURN-1', 'BURN-2']) await budget(key, 5);
  await cap(2);
  await spend('BURN-1', 1);
  assert.equal(search('BURN-1')[3], 'no');
  await spend('BURN-2', 1);
  assert.deepEqual([search('BURN-1')[0], search('BURN-1')[3], search('BURN-2')[3]], ['over-project-cap', 'yes', 'yes']);
  await cap(10);
  assert.deepEqual([search('BURN-1')[3], search('BURN-2')[3]], ['no', 'no']);
});

test('JQL property: a write that failed is repaired by the hourly run, which then has nothing left to write', async () => {
  site();
  await budget('BURN-1', 1);
  forge.propertyDown = true;
  await spend('BURN-1', 1);
  forge.propertyDown = false;
  assert.equal(search('BURN-1')[1], 0);
  await app.propertySync();
  assert.deepEqual(search('BURN-1').slice(0, 2), ['over-budget', 1]);
  forge.properties.clear();
  await app.propertySync();
  assert.equal(forge.properties.size, 0, 'up to date, so not written again');
});

async function twoProjects() {
  site();
  await cap(4);
  for (const key of ['BURN-1', 'BURN-2', 'OPS-1']) await budget(key, 2);
  await spend('BURN-1', 2);
  await spend('OPS-1', 0.5);
  await action('requestIncreaseAction', { issueKey: 'BURN-1', amountUsd: 1, reason: 'secret-reason-text' });
  await panel('confirmSpend', { amountUsd: 0, note: 'secret-note-text' }, { key: 'BURN-2' });
}

test('gadget: spend against caps, blocked tickets with the reason Done gives, and requests waiting', async () => {
  await twoProjects();
  const out = await gadget('getGadget');
  assert.equal(out.ok, true, out.error);
  assert.deepEqual(out.projects.map((p) => [p.projectKey, p.spentUsd, p.capUsd]), [['BURN', 2, 4], ['OPS', 0.5, null]]);
  assert.deepEqual(out.blocked.map((i) => [i.issueKey, i.burnrate]), [['BURN-1', 'over-budget'], ['OPS-1', 'no-ticket']]);
  assert.equal(out.blocked[0].reason, (await app.validate({ issue: { key: 'BURN-1' } })).errorMessage);
  assert.deepEqual(out.pending.map((r) => [r.issueKey, r.amountUsd]), [['BURN-1', 1]]);
});

test('audit macro: totals, issues and the decision log of one project or sprint', async () => {
  await twoProjects();
  const out = await audit('getAudit', { projectKey: 'burn' });
  assert.equal(out.ok, true, out.error);
  assert.deepEqual([out.totals.issues, out.totals.spentUsd, out.totals.budgetUsd, out.totals.capUsd, out.totals.waiting], [2, 2, 4, 4, 1]);
  assert.deepEqual([...new Set(out.log.map((e) => e.kind))].sort(), ['budget', 'confirm', 'increase-request']);
  forge.found = ['BURN-2'];
  const sprint = await audit('getAudit', { projectKey: 'BURN', sprint: 'Sprint "9" \\ x' });
  assert.deepEqual([sprint.issues.map((i) => i.issueKey), sprint.totals.capUsd], [['BURN-2'], null]);
  assert.deepEqual(forge.searches, ['project = "BURN" AND sprint = "Sprint \\"9\\" \\\\ x"']);
  assert.equal(sprintJql('BURN', '42'), 'project = "BURN" AND sprint = 42');
  for (const projectKey of ['', 'BURN" OR 1=1', undefined]) assert.equal((await audit('getAudit', { projectKey })).setup, true);
});

test('gadget and macro: an issue Jira hides from the reader is not shown, no account or free text is, and neither can write', async () => {
  await twoProjects();
  for (const text of [await gadget('getGadget'), await audit('getAudit', { projectKey: 'BURN' })].map((x) => JSON.stringify(x))) {
    assert.match(text, /BURN-1/);
    assert.doesNotMatch(text, /acct-|secret-/);
  }
  forge.hidden.add('BURN-1');
  for (const text of [await gadget('getGadget'), await audit('getAudit', { projectKey: 'BURN' })].map((x) => JSON.stringify(x))) assert.doesNotMatch(text, /BURN-1/);
  for (const name of ['setBudget', 'approve', 'confirmSpend', 'setProjectCap', 'revealInstallSecret']) {
    await assert.rejects(gadget(name), /no definition/);
    await assert.rejects(audit(name), /no definition/);
  }
});

test('automation: check answers what Done would, and stops the rule only when asked to', async () => {
  site();
  await budget('BURN-1', 1);
  const facts = await action('automationCheck', { workItemKey: 'burn-1' }, 'viewer');
  assert.deepEqual([facts.status, facts.doneAllowed, facts.budgetUsd, 'errors' in facts], ['no-receipt', false, 1, false]);
  const { errorMessage } = await app.validate({ issue: { key: 'BURN-1' } });
  assert.deepEqual(await action('automationCheck', { payload: { workItemKey: 'BURN-1', stopWhenRefused: 'true' } }), { errors: [{ message: errorMessage }] });
  await panel('confirmSpend', { amountUsd: 0 }, { key: 'BURN-1' });
  const ready = await action('automationCheck', { workItemKey: 'BURN-1', stopWhenRefused: true });
  assert.deepEqual([ready.status, ready.doneAllowed], ['ready', true]);
  const { manifest } = await checked;
  assert.deepEqual(Object.keys(ready).sort(), Object.keys(manifest.modules.action.find((a) => a.key === 'check-ticket-budget').outputs).sort());
});

test('automation: ask files a request a person must decide, once, and only with Edit permission', async () => {
  site();
  await budget('BURN-1', 1);
  const refused = await action('automationAsk', { workItemKey: 'BURN-1', amountUsd: 2 }, 'viewer');
  assert.match(refused.errors[0].message, /do not have permission/);
  const first = await action('automationAsk', { workItemKey: 'BURN-1', amountUsd: 2, reason: 'low' });
  const again = await action('automationAsk', { workItemKey: 'BURN-1', amountUsd: 2, reason: 'low' });
  assert.deepEqual([first.alreadyWaiting, again.alreadyWaiting, again.requestId], [false, true, first.requestId]);
  const l = forge.kv.get('ledger:BURN-1');
  assert.deepEqual([l.budgetUsd, l.increaseRequests.length, l.increaseRequests[0].status], [1, 1, 'pending']);
  assert.ok((await action('automationAsk', { workItemKey: 'nope', amountUsd: 2 })).errors);
});

test('reconcile-status: reports the signature and a Jira copy that differs, and writes nothing', async () => {
  site();
  await budget('BURN-1', 1);
  const before = JSON.stringify([...forge.kv]);
  const ok = await action('reconcileStatus', { issueKey: 'BURN-1' }, 'viewer');
  assert.deepEqual([ok.receipt.signature, ok.property.state, ok.code, ok.nextAction], ['valid', 'match', 'RECEIPT_MISSING', 'ask_human_in_panel']);
  forge.properties.get('BURN-1').budgetUsd = 99;
  forge.kv.get('ledger:BURN-1').budgetUsd = 50;
  const bad = await action('reconcileStatus', { issueKey: 'BURN-1' });
  assert.deepEqual([bad.receipt.signature, bad.property.differs, bad.code], ['altered', ['budgetUsd'], 'RECORD_ALTERED']);
  forge.kv.get('ledger:BURN-1').budgetUsd = 1;
  assert.equal(JSON.stringify([...forge.kv]), before);
});

test('by default a receipt is asked for once anything points to AI work; a site can ask on every issue', async () => {
  site();
  assert.deepEqual(await app.validate({ issue: { key: 'BURN-1' } }), { result: true });
  assert.equal((await panel('setSiteSettings', { doneProof: 'every-issue' })).ok, true);
  assert.equal((await app.validate({ issue: { key: 'BURN-1' } })).result, false);
  assert.equal((await panel('setSiteSettings', { doneProof: 'agent-touched' })).ok, true);
  assert.deepEqual(await app.validate({ issue: { key: 'BURN-1' } }), { result: true });
  await budget('BURN-1', 1); // a budget says an agent is meant to work here
  assert.equal((await app.validate({ issue: { key: 'BURN-1' } })).result, false);
});

// --- the signature ---------------------------------------------------------------

test('receipt: covers the whole record: every figure, name, event and mark, and a field nobody listed', async () => {
  const db = new Map();
  const store = sealedStore(db);
  const l = Object.assign(emptyLedger('BURN-1', 5), { spentUsd: 1, proofBasis: 'metered' });
  l.reservations.push({ id: 'res-1', who: 'a', amountUsd: 1, remainingUsd: 0, usedUsd: 1, status: 'consumed', session: 's', ticketHash: 'h', reportedAt: 't', at: 't' });
  l.held.push({ session: 's', code: 'TICKET_MISSING', usd: 0.2 });
  l.increaseRequests.push({ id: 'inc-1', amountUsd: 1, status: 'pending' });
  l.verified = { usd: 4.5, requests: 1, through: '2026-12-23T00:00:00.000Z', source: 'litellm', keyId: 'k', at: '2026-12-23T00:00:00.000Z' };
  await store.save(l);
  const good = db.get('BURN-1');
  const state = (change, key = 'BURN-1') => { const x = structuredClone(good); change(x); return checkReceipt(x, key, TEST_KEY); };
  assert.equal(state(() => {}), 'valid');
  for (const change of [
    (x) => { x.spentUsd = 0; }, (x) => { x.budgetUsd = 9; }, (x) => { x.budgetSet = !x.budgetSet; }, (x) => { x.proofBasis = 'confirmed'; }, (x) => { x.unticketedUsd = 3; },
    (x) => { x.sampleSpendUsd = 1; }, (x) => { x.held = []; }, (x) => { x.held[0].usd = 0; }, (x) => { x.reservations = []; }, (x) => { x.reservations[0].status = 'open'; },
    (x) => { x.reservations[0].reportedAt = null; }, (x) => { delete x.reservations[0].reportedAt; }, (x) => { x.reservations[0].who = 'b'; }, (x) => { x.reservations[0].via = 'atlassian'; },
    (x) => { x.events = [{ kind: 'spend' }]; }, (x) => { x.sampleSeed = { demo: true }; }, (x) => { x.tokens = 1; }, (x) => { x.anything = 1; }, (x) => { x.reservations[0].session = 'other'; }, (x) => { x.increaseRequests[0].status = 'approved'; },
    (x) => { x.receipt.seq += 1; }, (x) => { x.receipt.at = 'z'; }, (x) => { x.receipt.sig = '0'.repeat(64); }, (x) => { x.receipt.sig = 7; }, (x) => { x.receipt = null; }, (x) => { x.receipt.v = 1; }, (x) => { x.receipt.v = 2; }, (x) => { x.receipt.v = 3; },
    (x) => { x.verified.usd = 0.01; }, (x) => { x.verified = null; }, (x) => { x.verified.through = '2030-01-01T00:00:00.000Z'; }, (x) => { x.offLogUsd = 1; },
  ]) assert.equal(state(change), 'altered', String(change));
  assert.equal(state(() => {}, 'BURN-2'), 'altered', 'another issue');
  assert.equal(checkReceipt(good, 'BURN-1', 'another-key'), 'altered');
});

test('receipt: an unsigned record from an older version is signed on its next write, and its spend still needs a person', async () => {
  const db = new Map([['BURN-1', { issueKey: 'BURN-1', budgetUsd: 5, budgetSet: true, spentUsd: 1.2, reservations: [], events: [], increaseRequests: [] }]]);
  const store = sealedStore(db);
  const l = await store.load('BURN-1');
  assert.deepEqual([l.sealCheck, l.unticketedUsd, l.proofBasis], ['none', 1.2, null]);
  await store.save(l);
  assert.deepEqual([db.get('BURN-1').receipt.seq, 'sealCheck' in db.get('BURN-1'), (await store.load('BURN-1')).sealCheck], [1, false, 'valid']);
});

test('receipt: with the key unreadable a record is shown, not trusted, and not written', async () => {
  const db = new Map();
  await sealedStore(db).save(emptyLedger('BURN-1', 5));
  let down = true;
  const store = sealedStore(db, { key: async () => { if (down) throw new Error('down'); return TEST_KEY; } });
  const l = await store.load('BURN-1');
  assert.deepEqual([l.sealCheck, l.budgetUsd], ['unchecked', 5]);
  await assert.rejects(store.save(l), /down/);
  down = false;
  await assert.rejects(store.save(l), /could not be checked/);
});

test('receipt: an altered record stays refused through later writes until a person confirms', async () => {
  const db = new Map();
  const store = sealedStore(db);
  await store.save(emptyLedger('BURN-1', 5));
  db.get('BURN-1').budgetUsd = 50;
  const l = await store.load('BURN-1');
  l.tokens = 1;
  await store.save(l);
  assert.equal((await store.load('BURN-1')).sealCheck, 'altered');
});

test('receipt key: two instances starting together end with one key, and an unreadable store gives none', async () => {
  let stored; let made = 0;
  const make = () => createReceiptKey({
    getSecret: async () => stored,
    createSecret: async (v) => { await null; if (stored) throw new Error('exists'); made += 1; stored = v; },
  });
  const [a, b] = await Promise.all([make()(), make()()]);
  assert.deepEqual([a, made, a.length], [b, 1, 64]);
  await assert.rejects(createReceiptKey({ getSecret: async () => { throw new Error('down'); }, createSecret: async () => {} })(), /down/);
  await assert.rejects(createReceiptKey({ getSecret: async () => undefined, createSecret: async () => { throw new Error('no'); } })(), /could not be read/);
  assert.equal(typeof createLedgerStore, 'function');
});

test('receipt key: no resolver, tool or webtrigger answer contains it', async () => {
  await twoProjects();
  const key = forge.secrets.get('receipt-key');
  assert.equal(key.length, 64);
  const answers = [await panel('getDashboard'), await panel('getLedger', null, { key: 'BURN-1' }), await panel('getConnectInfo'), await gadget('getGadget'), await audit('getAudit', { projectKey: 'BURN' }),
    await action('spendReport', { issueKey: 'BURN-1' }), await action('reconcileStatus', { issueKey: 'BURN-1' }), [...forge.properties], [...forge.kv], forge.comments];
  assert.ok(!JSON.stringify(answers).includes(key));
});

test('the mirror\'s browser HMAC equals node:crypto, for short and long keys', () => {
  for (const key of ['k', 'x'.repeat(64), 'y'.repeat(100)]) for (const text of ['', 'abc', 'é'.repeat(80)]) {
    assert.equal(standIn.createHmac('sha256', key).update(text).digest('hex'), crypto.createHmac('sha256', key).update(text).digest('hex'));
  }
});

// --- the manifest ------------------------------------------------------------------

test('manifest: passes Forge\'s own offline schema and rules, with the scopes it needs, and every handler is exported', async () => {
  const { errors, manifest } = await checked;
  assert.deepEqual(errors, []);
  assert.deepEqual(manifest.permissions, { scopes: ['storage:app', 'read:jira-work', 'write:jira-work', 'manage:jira-configuration', 'report:personal-data'] });
  for (const f of manifest.modules.function) assert.equal(typeof app[f.handler.replace('index.', '')], 'function', f.handler);
  for (const name of ['jira:dashboardGadget', 'macro', 'automation:actionProvider', 'jira:entityProperty', 'jira:workflowValidator', 'jira:workflowCondition', 'jira:issueContext', 'rovo:mcp', 'rovo:agent', 'rovo:skill']) assert.ok(manifest.modules[name], name);
});

test('manifest check: a broken manifest is reported', async () => {
  const bad = new URL('../manifest.broken.yml', import.meta.url);
  fs.writeFileSync(bad, fs.readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8').replace('function: gadgetResolver', 'function: missingResolver'));
  try { assert.ok((await checkManifest(bad.pathname)).errors.some((e) => /missingResolver/.test(e))); } finally { fs.rmSync(bad); }
});
