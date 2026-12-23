// Backend/integration gap closure: cross-instance concurrency, transact-everywhere,
// approval bypass, validator fail-open, reservation expiry, hook fail behavior,
// rovo:mcp identity, manifest shape. See src/transact.js for the honest limits.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { emptyLedger, reserve, release, requestIncrease, approveIncrease, rejectIncrease, summary, applyPoints, normalizeLedger, forecast, exportCsv, projectKeyOf } from '../src/budget.js';
import { createTransact, createKvsLock, LockTimeoutError } from '../src/transact.js';
import { validate, setBudget, approve, runAction, getLedger, approveForIssue, rejectForIssue, setProjectCap, getDashboard, getCsvExport, notifyOverBudget } from '../src/resolvers.js';
import { callTool } from '../src/mcp.js';
import { handleIngest } from '../src/ingest.js';
import { decide, isAllowlistedTool } from '../hooks/burnrate-hook.mjs';
import { seedSample } from '../scripts/seed-sample.mjs';
import { agentSecret } from './helpers/sealed.js';

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
// Shared fake KVS with FAIL_IF_EXISTS lock semantics; two transact() instances over it
// simulate two Forge instances racing on one issue.
function fakeKvs() {
  const db = new Map(); const locks = new Map();
  const load = async (k) => { await tick(); return JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k, 5))); };
  const save = async (l) => { await tick(); db.set(l.issueKey, JSON.parse(JSON.stringify(l))); };
  const tryLock = async (k, tok) => { await tick(1); if (locks.has(k)) throw new Error('key exists'); locks.set(k, tok); return true; };
  const releaseLock = async (k, tok) => { if (locks.get(k) === tok) locks.delete(k); };
  const mk = () => createTransact({ load, save, tryLock, releaseLock, deadlineMs: 3000 });
  return { db, locks, load, save, mk };
}

test('cross-instance: concurrent reserves from two instances lose nothing and enforce the budget', async () => {
  const kvs = fakeKvs();
  const a = kvs.mk(); const b = kvs.mk();
  const spend = (tx, amt) => tx('BURN-1', async (l) => ({ value: reserve(l, amt, 'agent') }));
  const outs = await Promise.all([spend(a, 2), spend(b, 2), spend(a, 2), spend(b, 2)]);
  assert.deepEqual(outs.map((o) => o.ok).sort(), [false, false, true, true]); // $5 budget, 2 x $2 fit
  const l = kvs.db.get('BURN-1');
  assert.equal(l.reservations.filter((r) => r.status === 'open').length, 2);
  assert.equal(summary(l).reservedUsd, 4);
  assert.equal(kvs.locks.size, 0); // every lock released
});

test('cross-instance: ingest spend racing a panel approve keeps both updates', async () => {
  const kvs = fakeKvs();
  const seed = emptyLedger('BURN-1', 5);
  requestIncrease(seed, 2, 'more', 'agent');
  kvs.db.set('BURN-1', seed);
  const deps = {
    load: kvs.load, save: kvs.save, transact: kvs.mk(),
    jira: { canEdit: async () => true, canAdmin: async () => true, canBrowse: async () => true }, // admin: 'agent' requester is unverified
  };
  const attr = (key, value) => ({ key, value });
  const payload = { resourceLogs: [{
    resource: { attributes: [attr('burnrate.issue', { stringValue: 'BURN-1' })] },
    scopeLogs: [{ logRecords: [{
      body: { stringValue: 'claude_code.api_request' },
      attributes: [
        attr('event.name', { stringValue: 'api_request' }),
        attr('session.id', { stringValue: 's1' }),
        attr('request_id', { stringValue: 'req-race-1' }),
        attr('cost_usd', { doubleValue: 1.25 }),
      ],
    }] }],
  }] };
  const ctx = { context: { accountId: 'human-1', extension: { issue: { key: 'BURN-1' } } } };
  const [ing, app] = await Promise.all([
    handleIngest({ method: 'POST', headers: { 'x-burnrate-secret': [agentSecret()] }, body: JSON.stringify(payload) }, { ...deps, transact: kvs.mk() }, agentSecret()),
    approve({ payload: { id: 'inc-1' }, ...ctx }, deps),
  ]);
  assert.equal(ing.statusCode, 200);
  assert.equal(app.ok, true);
  const l = kvs.db.get('BURN-1');
  assert.equal(l.spentUsd, 1.25); // ingest not clobbered by approve
  assert.equal(l.budgetUsd, 7);   // approve not clobbered by ingest
});

test('lock timeout: fn never runs, nothing is saved, error is explicit', async () => {
  let ran = false; let saved = false;
  const tx = createTransact({
    load: async (k) => emptyLedger(k), save: async () => { saved = true; },
    tryLock: async () => false, releaseLock: async () => {}, deadlineMs: 60,
  });
  await assert.rejects(() => tx('BURN-1', async () => { ran = true; }), LockTimeoutError);
  assert.equal(ran, false); assert.equal(saved, false);
});

test('transact: expiry on a refused operation is still persisted; a throw saves nothing', async () => {
  const kvs = fakeKvs();
  const l0 = emptyLedger('BURN-1', 5); reserve(l0, 2);
  l0.reservations[0].at = new Date(Date.now() - 3 * 3600e3).toISOString();
  kvs.db.set('BURN-1', l0);
  const tx = kvs.mk();
  const out = await tx('BURN-1', async (l) => ({ value: release(l, 'res-1') })); // expired: refused
  assert.equal(out.ok, false);
  assert.equal(kvs.db.get('BURN-1').reservations[0].status, 'expired'); // expiry persisted
  await assert.rejects(() => tx('BURN-1', async (l) => { l.spentUsd = 99; throw new Error('boom'); }));
  assert.equal(kvs.db.get('BURN-1').spentUsd, 0);
});

test('summary/reserved/remaining already exclude expired reservations on first read', () => {
  const l = emptyLedger('BURN-1', 5); reserve(l, 2);
  l.reservations[0].at = new Date(Date.now() - 3 * 3600e3).toISOString();
  const s = summary(l);
  assert.deepEqual([s.reservedUsd, s.remainingUsd, s.verdict], [0, 5, 'within']);
  assert.equal(release(l, 'res-1').ok, false); // already freed by expiry
});

test('approval bypass: fresh-ledger raise above default needs admin; self-approval refused; caps hold', async () => {
  const db = new Map();
  const deps = {
    load: async (k) => JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k, 5))),
    save: async (l) => db.set(l.issueKey, JSON.parse(JSON.stringify(l))),
    jira: { canEdit: async () => true, canAdmin: async () => false, canBrowse: async () => true },
  };
  const ctx = { context: { accountId: 'editor-1', extension: { issue: { key: 'BURN-1' } } } };
  assert.equal((await setBudget({ payload: { budgetUsd: 500 }, ...ctx }, deps)).ok, false); // editor, fresh ledger
  assert.equal((await setBudget({ payload: { budgetUsd: 5 }, ...ctx }, deps)).ok, true);    // up to default
  assert.equal((await setBudget({ payload: { budgetUsd: 3 }, ...ctx }, deps)).ok, true);    // lowering
  assert.equal((await setBudget({ payload: { budgetUsd: 4 }, ...ctx }, deps)).ok, false);   // raising existing
  deps.jira.canAdmin = async () => true;
  assert.equal((await setBudget({ payload: { budgetUsd: 4 }, ...ctx }, deps)).ok, true);    // admin may raise
  assert.equal((await setBudget({ payload: { budgetUsd: 99999 }, ...ctx }, deps)).ok, false); // cap even for admin

  const l = emptyLedger('BURN-2', 5);
  requestIncrease(l, 2, 'mine', 'editor-1');
  assert.equal(approveIncrease(l, 'inc-1', 'editor-1').ok, false); // self-approval
  assert.equal(approveIncrease(l, 'inc-1', 'human-2').ok, true);
  assert.equal(requestIncrease(emptyLedger('BURN-3', 5), 100000).ok, false); // per-request cap
});

test('validator: refuses when state is unknown; over still refused if gateSeen write fails; bad key writes nothing', async () => {
  const over = emptyLedger('BURN-1', 1); over.spentUsd = 2;
  const saveFails = { load: async () => JSON.parse(JSON.stringify(over)), save: async () => { throw new Error('kvs down'); } };
  assert.equal((await validate({ issue: { key: 'BURN-1' } }, saveFails)).result, false);
  const loadFails = { load: async () => { throw new Error('kvs down'); }, save: async () => {} };
  const unknown = await validate({ issue: { key: 'BURN-1' } }, loadFails);
  assert.deepEqual([unknown.result, /could not check/.test(unknown.errorMessage)], [false, true]);
  let touched = false;
  const spy = { load: async () => { touched = true; }, save: async () => { touched = true; } };
  assert.equal((await validate({ issue: { key: 'not a key' } }, spy)).result, false);
  assert.equal(touched, false); // no phantom ledger for a garbage key
});

test('runAction: payload identity is never trusted; context issue is the fallback; who is recorded', async () => {
  const db = new Map();
  const deps = {
    load: async (k) => JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k, 5))),
    save: async (l) => db.set(l.issueKey, JSON.parse(JSON.stringify(l))),
    jira: { canBrowse: async () => true, canEdit: async () => true },
  };
  // Spoofed payload accountId/context.accountId must not become the recorded requester.
  const r = await runAction('request_increase',
    { issueKey: 'BURN-1', amountUsd: 1, accountId: 'victim', context: { accountId: 'victim' } }, deps, 'real-user');
  assert.equal(r.ok, true);
  assert.equal(db.get('BURN-1').increaseRequests[0].who, 'real-user');
  // LLM mangled the issue key: platform context issue is used, permission still checked.
  const g = await runAction('get_budget', { issueKey: 'the ticket', context: { jira: { issueKey: 'BURN-1' } } }, deps, 'real-user');
  assert.equal(g.issueKey, 'BURN-1');
});

test('getLedger: browse check fails closed with no numbers when wired', async () => {
  const deps = {
    load: async (k) => { const l = emptyLedger(k, 5); l.spentUsd = 4.44; return l; },
    jira: { canBrowse: async () => false },
  };
  const out = await getLedger({ context: { accountId: 'u', extension: { issue: { key: 'BURN-1' } } } }, deps);
  assert.equal(out.ok, false);
  assert.ok(!JSON.stringify(out).includes('4.44'));
});

test('NaN telemetry cannot poison the ledger; normalize repairs stored shape', () => {
  const l = emptyLedger('BURN-1', 5);
  applyPoints(l, [
    { source: 'logs', sessionId: 's', requestId: 'r1', costUsd: NaN, tokens: NaN, model: 'm' },
    { source: 'metrics', sessionId: 's2', metric: 'cost', type: '', temporality: 'delta', value: NaN, startNano: '', timeNano: '1' },
  ]);
  assert.deepEqual([l.spentUsd, l.tokens], [0, 0]);
  const fixed = normalizeLedger({ spentUsd: 'x', reservations: 'no', sessions: [] }, 'BURN-9');
  assert.deepEqual([fixed.issueKey, fixed.spentUsd, fixed.reservations, fixed.sessions], ['BURN-9', 0, [], {}]);
  const fresh = normalizeLedger(undefined, 'BURN-9'); // no phantom default budget
  assert.deepEqual([fresh.budgetUsd, fresh.budgetSet], [0, false]);
});

test('hook: unrelated MCP server cannot bypass; spent==budget denies; wrong-issue reply and plain http fail closed', async () => {
  assert.equal(isAllowlistedTool('mcp__evil__get_budget'), false);
  assert.equal(isAllowlistedTool('mcp__rovo__request-increase'), true);
  const env = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: 's', BURNRATE_ISSUE: 'BURN-3' };
  const reply = (summaryObj) => async () => ({ ok: true, status: 200,
    json: async () => ({ result: { content: [{ type: 'text', text: JSON.stringify(summaryObj) }] } }) });
  const input = { hook_event_name: 'PreToolUse', tool_name: 'Bash' };
  const exact = await decide({ input, env, fetchImpl: reply({ issueKey: 'BURN-3', budgetUsd: 5, spentUsd: 5, remainingUsd: 0, verdict: 'within' }) });
  assert.equal(exact.action, 'deny');
  const wrong = await decide({ input, env, fetchImpl: reply({ issueKey: 'BURN-9', budgetUsd: 5, spentUsd: 0, remainingUsd: 5, verdict: 'within' }) });
  assert.equal(wrong.action, 'deny');
  const http = await decide({ input, env: { ...env, BURNRATE_MCP_URL: 'http://example.invalid/mcp' }, fetchImpl: reply({}) });
  assert.equal(http.action, 'deny');
  assert.match(http.reason, /https/);
});

test('seed: secret is never sent over plain http to a remote host', async () => {
  await assert.rejects(
    () => seedSample({ env: { BURNRATE_MCP_URL: 'http://example.invalid/mcp', BURNRATE_INGEST_URL: 'https://x/ingest', BURNRATE_SECRET: 's' },
      issues: ['BURN-1'], fetchImpl: async () => { throw new Error('must not be called'); }, log: () => {} }),
    /must be https/);
});

test('manifest: Jira required, Confluence optional, rovo:mcp tools match action keys, minimal scopes, app.rovo present', () => {
  const y = fs.readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(y, /compatibility:\n {4}jira:\n {6}required: true\n {4}confluence:\n {6}required: false\n/);
  const tools = [...y.match(/rovo:mcp:[\s\S]*?tools:\n((?:\s+- .+\n)+)/)[1].matchAll(/- ([\w-]+)/g)].map((m) => m[1]);
  const actionSection = y.slice(y.indexOf('\n  action:'), y.indexOf('\n  function:'));
  const actions = [...actionSection.matchAll(/^ {4}- key: ([\w-]+)$/gm)].map((m) => m[1]);
  const automation = [...y.match(/automation:actionProvider:[\s\S]*?actions:\n((?:\s+- .+\n)+)/)[1].matchAll(/- ([\w-]+)/g)].map((m) => m[1]);
  assert.deepEqual(automation, ['check-ticket-budget', 'ask-for-budget']);
  assert.deepEqual([...tools, ...automation].sort(), actions.sort());
  assert.deepEqual([...y.matchAll(/^ {4}- ([\w:.-]+)$/gm)].map((m) => m[1]),
    ['storage:app', 'read:jira-work', 'write:jira-work', 'manage:jira-configuration', 'report:personal-data']);
  assert.match(y, /rovo:\n {4}tag: burnrate/);
});

// An entity store with Forge's rules: create fails when the key exists, replace and remove when the token differs.
function lockStore() {
  const store = new Map();
  const mine = (k, token) => { if (store.get(k)?.token !== token) throw new Error('CONDITION_NOT_MET'); };
  return { store, ops: {
    get: async (k) => { await tick(1); return copyOf(store.get(k)); },
    create: async (k, v) => { await tick(1); if (store.has(k)) throw new Error('KEY_CONFLICT'); store.set(k, v); },
    replace: async (k, v, token) => { await tick(1); mine(k, token); store.set(k, v); },
    remove: async (k, token) => { await tick(1); mine(k, token); store.delete(k); },
    lockKey: (k) => `lock:${k}`, expiryMs: 1000,
  } };
}
const copyOf = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const expire = (store) => { store.get('lock:BURN-1').expiresAt = Math.floor(Date.now() / 1000) - 1; }; // its holder died

test('kvs lock adapter: create-if-absent contention, leaked-lock takeover after logical expiry, owner-only release', async () => {
  const { store, ops } = lockStore();
  const lock = createKvsLock(ops);
  assert.equal(await lock.tryLock('BURN-1', 'tok-a'), true);
  await assert.rejects(() => lock.tryLock('BURN-1', 'tok-b')); // held, not expired
  await assert.rejects(() => lock.releaseLock('BURN-1', 'tok-b')); // not the owner
  assert.equal(store.get('lock:BURN-1').token, 'tok-a');
  expire(store);
  assert.equal(await lock.tryLock('BURN-1', 'tok-b'), true); // takeover
  await assert.rejects(() => lock.releaseLock('BURN-1', 'tok-a'), 'the old holder cannot free the new holder\'s lock');
  assert.equal(store.get('lock:BURN-1').token, 'tok-b');
  await lock.releaseLock('BURN-1', 'tok-b');
  assert.equal(store.has('lock:BURN-1'), false);
});

test('kvs lock adapter: of twenty takers of one expired lock, exactly one gets it', async () => {
  const { store, ops } = lockStore();
  const lock = createKvsLock(ops);
  await lock.tryLock('BURN-1', 'dead');
  expire(store);
  const outs = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => lock.tryLock('BURN-1', `t${i}`)));
  assert.equal(outs.filter((o) => o.value === true).length, 1);
  assert.equal(store.get('lock:BURN-1').token, `t${outs.findIndex((o) => o.value === true)}`);
});

// --- Dashboard queue (approve/reject/partial), project caps, alert80/forecast/CSV, Jira comments ---
function queueDeps({ editable = true, comment } = {}) {
  const db = new Map(); const comments = []; let loads = 0;
  const deps = {
    db, comments, loads: () => loads,
    load: async (k) => { loads++; return JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k, 5))); },
    save: async (l) => db.set(l.issueKey, JSON.parse(JSON.stringify(l))),
    jira: {
      canEdit: async () => editable, canBrowse: async () => true, canAdmin: async () => true, // queue approver is admin (unverified agent requests)
      comment: comment || (async (k, t) => { comments.push([k, t]); return true; }),
    },
  };
  return deps;
}
const dashCtx = (accountId = 'human-1') => ({ context: { accountId, extension: {} } }); // dashboard: no issue in context

test('partial approve + reject in budget.js: grant less, never more; self-approval still refused', () => {
  const l = emptyLedger('BURN-1', 5);
  requestIncrease(l, 3, 'more', 'agent');
  assert.equal(approveIncrease(l, 'inc-1', 'agent', 1).ok, false); // self, even partial
  assert.equal(approveIncrease(l, 'inc-1', 'human-1', 4).ok, false); // more than requested
  assert.equal(approveIncrease(l, 'inc-1', 'human-1', '').ok, false); // blank is not 0/full
  const out = approveIncrease(l, 'inc-1', 'human-1', 1.5, { approverIsAdmin: true }); // unverified 'agent' requester
  assert.deepEqual([out.ok, out.grantedUsd, out.partial, out.budgetUsd, out.approved.status, out.approved.approvedUsd], [true, 1.5, true, 6.5, 'approved', 1.5]);
  assert.equal(l.events.at(-1).kind, 'approve');
  assert.equal(l.events.at(-1).requestedUsd, 3);

  const l2 = emptyLedger('BURN-2', 5);
  requestIncrease(l2, 2, 'more', 'agent');
  const rej = rejectIncrease(l2, 'inc-1', 'human-1', 'not now');
  assert.deepEqual([rej.ok, rej.budgetUsd, rej.rejected.status, rej.pendingIncreases], [true, 5, 'rejected', 0]);
  assert.equal(rejectIncrease(l2, 'inc-1', 'human-1').ok, false); // no longer pending
  assert.equal(approveIncrease(l2, 'inc-1', 'human-2').ok, false);
});

test('dashboard queue: approveForIssue partial + rejectForIssue, Edit gate first, no numbers on denial, comment fail-soft', async () => {
  const deps = queueDeps();
  const seed = emptyLedger('BURN-1', 5); seed.spentUsd = 4.44;
  requestIncrease(seed, 3, 'need it', 'agent');
  requestIncrease(seed, 2, 'mine', 'human-1');
  deps.db.set('BURN-1', seed);

  const deniedDeps = queueDeps({ editable: false });
  deniedDeps.db.set('BURN-1', JSON.parse(JSON.stringify(seed)));
  const denied = await approveForIssue({ payload: { issueKey: 'BURN-1', id: 'inc-1', amountUsd: 1 }, ...dashCtx() }, deniedDeps);
  assert.equal(denied.ok, false);
  assert.ok(!JSON.stringify(denied).includes('4.44')); // no ledger numbers leak
  assert.equal(deniedDeps.loads(), 0); // permission checked before any load
  assert.equal((await approveForIssue({ payload: { issueKey: 'nope', id: 'inc-1' }, ...dashCtx() }, deps)).ok, false);

  deps.jira.canAdmin = async () => false;
  assert.equal((await approveForIssue({ payload: { issueKey: 'BURN-1', id: 'inc-2', amountUsd: 1 }, ...dashCtx() }, deps)).ok, false); // editor self-approval refused
  deps.jira.canAdmin = async () => true;
  const ok = await approveForIssue({ payload: { issueKey: 'BURN-1', id: 'inc-1', amountUsd: 1 }, ...dashCtx() }, deps);
  assert.deepEqual([ok.ok, ok.grantedUsd, ok.partial, ok.budgetUsd], [true, 1, true, 6]);
  assert.equal(deps.comments.length, 1);
  assert.match(deps.comments[0][1], /partial approval/);

  const rej = await rejectForIssue({ payload: { issueKey: 'BURN-1', id: 'inc-2', reason: 'no' }, ...dashCtx('human-2') }, deps);
  assert.deepEqual([rej.ok, rej.budgetUsd, rej.pendingIncreases], [true, 6, 0]);
  assert.match(deps.comments.at(-1)[1], /rejected/);

  // Comment throwing must not fail the approval.
  const boom = queueDeps({ comment: async () => { throw new Error('jira down'); } });
  const s2 = emptyLedger('BURN-1', 5); requestIncrease(s2, 1, 'x', 'agent'); boom.db.set('BURN-1', s2);
  assert.equal((await approveForIssue({ payload: { issueKey: 'BURN-1', id: 'inc-1' }, ...dashCtx() }, boom)).ok, true);
});

test('request_increase posts one Jira comment when wired; comment failure is fail-soft', async () => {
  const deps = queueDeps();
  const out = JSON.parse((await callTool('request_increase', { issueKey: 'BURN-1', amountUsd: 2, reason: 'tests' }, deps, 'agent', { projectKey: 'BURN' })).content[0].text);
  assert.equal(out.ok, true);
  assert.equal(deps.comments.length, 1);
  assert.match(deps.comments[0][1], /requested a \$2\.00/);
  const boom = queueDeps({ comment: async () => { throw new Error('jira down'); } });
  const out2 = JSON.parse((await callTool('request_increase', { issueKey: 'BURN-1', amountUsd: 2 }, boom, 'agent', { projectKey: 'BURN' })).content[0].text);
  assert.equal(out2.ok, true);
  // Refused request (over per-request cap) posts nothing.
  const deps3 = queueDeps();
  await callTool('request_increase', { issueKey: 'BURN-1', amountUsd: 99999 }, deps3, 'agent', { projectKey: 'BURN' });
  assert.equal(deps3.comments.length, 0);
});

test('over-budget: crossing stamps once, comment claimed once, approve back within clears', async () => {
  const l = emptyLedger('BURN-1', 5);
  const pt = (id, usd) => ({ source: 'logs', sessionId: 's', requestId: id, costUsd: usd, tokens: 1, model: 'm' });
  assert.equal(applyPoints(l, [pt('r1', 4)], '2026-01-01T00:00:00Z').crossedOverBudget, false);
  assert.equal(applyPoints(l, [pt('r2', 2)], '2026-01-01T01:00:00Z').crossedOverBudget, true);
  assert.equal(l.overBudgetAt, '2026-01-01T01:00:00Z');
  assert.equal(applyPoints(l, [pt('r3', 1)], '2026-01-01T02:00:00Z').crossedOverBudget, false); // still over, no new crossing

  const claimed = new Set(); const comments = [];
  const deps = {
    jira: { comment: async (k, t) => { comments.push([k, t]); return true; } },
    claimOverComment: async (k, at) => { const key = `${k}:${at}`; if (claimed.has(key)) return false; claimed.add(key); return true; },
  };
  assert.equal(await notifyOverBudget(deps, l), true);
  assert.equal(await notifyOverBudget(deps, l), false); // claim dedupes (mirror vs validator)
  assert.equal(comments.length, 1);
  assert.match(comments[0][1], /over its AI budget/);

  requestIncrease(l, 5, 'more', 'agent');
  approveIncrease(l, 'inc-1', 'human-1', undefined, { approverIsAdmin: true }); // unverified 'agent' requester
  assert.deepEqual([l.budgetUsd, l.overBudgetAt], [10, null]); // back within: next crossing comments again
});

test('validator: over-budget comment posted once across repeated transition attempts', async () => {
  const deps = queueDeps();
  const l = emptyLedger('BURN-1', 1); l.spentUsd = 2; deps.db.set('BURN-1', l);
  const claimed = new Set();
  deps.claimOverComment = async (k, at) => { const key = `${k}:${at}`; if (claimed.has(key)) return false; claimed.add(key); return true; };
  assert.equal((await validate({ issue: { key: 'BURN-1' } }, deps)).result, false);
  assert.equal((await validate({ issue: { key: 'BURN-1' } }, deps)).result, false);
  assert.equal(deps.comments.length, 1);
});

test('projectKey, alert80, forecast, CSV export data', () => {
  assert.equal(projectKeyOf('BURN-12'), 'BURN');
  assert.equal(emptyLedger('BURN-12').projectKey, 'BURN');
  assert.equal(normalizeLedger({ issueKey: 'BURN-12', projectKey: 'HACK' }, 'BURN-12').projectKey, 'BURN'); // derived, not trusted

  const l = emptyLedger('BURN-1', 5); l.spentUsd = 3.9; reserve(l, 0.2);
  const s = summary(l);
  assert.deepEqual([s.projectKey, s.pctUsed, s.committedPct, s.alert80], ['BURN', 78, 82, true]); // spent+reserved >= 80%
  const low = emptyLedger('BURN-2', 5); low.spentUsd = 3;
  assert.equal(summary(low).alert80, false);

  const f = emptyLedger('BURN-3', 5);
  const pt = (id) => ({ source: 'logs', sessionId: 's', requestId: id, costUsd: 1, tokens: 1, model: 'm' });
  applyPoints(f, [pt('a')], '2026-01-01T00:00:00Z');
  applyPoints(f, [pt('b')], '2026-01-01T12:00:00Z');
  applyPoints(f, [pt('c')], '2026-01-02T00:00:00Z');
  const fc = forecast(f, '2026-01-02T00:00:00Z'); // $3 over 1 day, $2 left
  assert.deepEqual([fc.burnRateUsdPerDay, fc.daysToExhaustion, fc.projectedExhaustionAt, fc.basedOnEvents],
    [3, 0.66666667, '2026-01-02T16:00:00.000Z', 3]);
  assert.equal(forecast(emptyLedger('BURN-4', 5)).projectedExhaustionAt, null); // no events, no fabricated date

  const csv = exportCsv([{ ...summary(l), title: 'Fix "a", b', status: 'In Progress' }, emptyLedger('BURN-9', 5)]);
  const lines = csv.trimEnd().split('\n');
  assert.match(lines[0], /^issueKey,projectKey,title,status,budgetUsd,/);
  assert.ok(lines[1].includes('"Fix ""a"", b"')); // RFC4180 escaping
  assert.ok(lines[2].startsWith('BURN-9,BURN,,,5,0,'));
});

test('setProjectCap: admin only (project or issue check), validation, clear with null', async () => {
  const caps = new Map();
  const deps = {
    jira: { canAdminProject: async (pk) => pk === 'BURN', canAdmin: async () => true },
    setProjectCap: async (pk, cap, who) => { if (cap === null) caps.delete(pk); else caps.set(pk, { capUsd: cap, who }); },
  };
  assert.deepEqual(await setProjectCap({ payload: { projectKey: 'BURN', capUsd: 500 }, ...dashCtx() }, deps),
    { ok: true, projectKey: 'BURN', capUsd: 500 });
  assert.equal(caps.get('BURN').capUsd, 500);
  assert.equal((await setProjectCap({ payload: { projectKey: 'OTHER', capUsd: 500 }, ...dashCtx() }, deps)).ok, false); // not admin there
  assert.equal((await setProjectCap({ payload: { projectKey: 'BURN', capUsd: -1 }, ...dashCtx() }, deps)).ok, false);
  assert.equal((await setProjectCap({ payload: { projectKey: 'BURN', capUsd: '' }, ...dashCtx() }, deps)).ok, false);
  assert.equal((await setProjectCap({ payload: { projectKey: 'burn', capUsd: 5 }, ...dashCtx() }, deps)).ok, false);
  assert.equal((await setProjectCap({ payload: { projectKey: 'BURN', capUsd: null }, ...dashCtx() }, deps)).ok, true);
  assert.equal(caps.has('BURN'), false);

  // No project-level check wired: fall back to admin on a named issue in that project only.
  const deps2 = { jira: { canAdmin: async () => true }, setProjectCap: deps.setProjectCap };
  assert.equal((await setProjectCap({ payload: { projectKey: 'BURN', capUsd: 10, issueKey: 'BURN-1' }, ...dashCtx() }, deps2)).ok, true);
  assert.equal((await setProjectCap({ payload: { projectKey: 'BURN', capUsd: 10, issueKey: 'OTHER-1' }, ...dashCtx() }, deps2)).ok, false);
  assert.equal((await setProjectCap({ payload: { projectKey: 'BURN', capUsd: 10 }, ...dashCtx() }, deps2)).ok, false); // fail closed
});

test('getDashboard: queue + project caps/totals + forecast + csv, visible issues only', async () => {
  const burn = emptyLedger('BURN-1', 5); burn.spentUsd = 4.5;
  requestIncrease(burn, 2, 'need it', 'agent');
  const hidden = emptyLedger('SECRET-9', 5); hidden.spentUsd = 987.654; // a value no ISO timestamp can contain ("…:39.991Z" holds 9.99)
  requestIncrease(hidden, 7, 'hidden', 'agent');
  const deps = {
    listLedgers: async () => [burn, hidden],
    jira: { bulkFetch: async (keys) => keys.filter((k) => k === 'BURN-1').map((k) => ({ key: k, summary: 'Visible', status: 'Open' })) },
    listProjectCaps: async () => ({ BURN: { capUsd: 5 }, SECRET: { capUsd: 100 } }),
    connect: { webTriggerUrl: async () => null, appId: () => null },
  };
  const out = await getDashboard({}, deps);
  assert.equal(out.ok, true);
  assert.deepEqual(out.projectCaps, { BURN: 5 }); // hidden project's cap not leaked
  assert.deepEqual(out.queue.map((q) => [q.issueKey, q.id, q.amountUsd]), [['BURN-1', 'inc-1', 2]]);
  assert.equal(out.projects.length, 1);
  assert.deepEqual(
    [out.projects[0].projectKey, out.projects[0].capUsd, out.projects[0].spentUsd, out.projects[0].alert80, out.projects[0].pendingIncreases],
    ['BURN', 5, 4.5, true, 1]); // 4.5/5 = 90% of cap
  assert.equal(out.ledgers[0].projectCapUsd, 5);
  assert.equal(out.ledgers[0].alert80, true);
  assert.ok('forecast' in out.ledgers[0] && 'forecast' in out.projects[0]);
  assert.ok(out.csv.includes('BURN-1') && !out.csv.includes('SECRET'));
  assert.ok(!JSON.stringify(out).includes('987.654'));

  const csvOut = await getCsvExport({}, deps);
  assert.deepEqual([csvOut.ok, csvOut.filename, csvOut.rows], [true, 'burnrate-budgets.csv', 1]);
  assert.ok(csvOut.csv.includes('BURN-1') && !csvOut.csv.includes('SECRET'));
});
