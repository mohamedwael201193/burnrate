import { test } from 'node:test';
import assert from 'node:assert';
import { emptyLedger, applyPoints, reserve, release, requestIncrease, rejectIncrease, approveIncrease, fmtUsd, summary } from '../src/budget.js';
import { getLedger, setBudget, approve, confirmSpend, getConnectInfo, getDashboard, validate, runAction } from '../src/resolvers.js';
import { handleMcpBody } from '../src/mcp.js';
import { sealedStore } from './helpers/sealed.js';

const logPt = (o) => ({ source: 'logs', sessionId: 's1', requestId: 'req_1', costUsd: 0.01, tokens: 100, model: 'haiku', ...o });
// In-memory deps. `visible` = issues the calling user can browse; `editable` = issues with EDIT_ISSUES.
function mk({ visible = ['BURN-1', 'BURN-2'], editable = ['BURN-1', 'BURN-2'], browsable = ['BURN-1', 'BURN-2'], budget = 2, jiraFails = false, listFails = false, delay = 0 } = {}) {
  const db = new Map();
  const store = sealedStore(db, { missing: (k) => emptyLedger(k, budget) });
  const calls = { bulk: [], canEdit: [], canBrowse: [], load: [] };
  const tick = () => (delay ? new Promise((r) => setTimeout(r, delay)) : Promise.resolve());
  const deps = {
    db, calls,
    load: async (k) => { calls.load.push(k); await tick(); return store.load(k); },
    save: async (l) => { await tick(); await store.save(l); },
    listLedgers: async () => { if (listFails) throw new Error('kvs down'); return [...db.values()]; },
    jira: {
      bulkFetch: async (keys) => { calls.bulk.push(keys); if (jiraFails) throw new Error('HTTP 500'); return keys.filter((k) => visible.includes(k)).map((k) => ({ key: k, summary: `Title of ${k}`, status: 'In Progress' })); },
      canEdit: async (k) => { calls.canEdit.push(k); if (editable === 'throw') throw new Error('boom'); return editable.includes(k); },
      canBrowse: async (k) => { calls.canBrowse.push(k); if (browsable === 'throw') throw new Error('boom'); return browsable.includes(k); },
      canAdmin: async () => true, // approver is project admin (unverified agent requests need one)
    },
    connect: { webTriggerUrl: async (k) => `https://x.webtrigger.atlassian.app/public/${k}`, appId: () => 'app-uuid-1' },
  };
  return deps;
}
const ctx = (key, accountId = 'acct-1') => ({ context: { accountId, extension: { issue: { key } } } });

test('fmtUsd: sub-cent budgets are readable, no "$0.00 of $0.00"', () => {
  assert.equal(fmtUsd(0.005), '$0.005');
  assert.equal(fmtUsd(0.0002), '$0.0002');
  assert.equal(fmtUsd(0.5), '$0.50');
  assert.equal(fmtUsd(0), '$0.00');
  assert.equal(fmtUsd(12.3456), '$12.35');
  assert.equal(fmtUsd(0.00001), '<$0.0001');
  assert.equal(fmtUsd(-0.0125), '-$0.0125');
});

test('validator message and reserve refusal use the shared formatter', async () => {
  const deps = mk({ budget: 0.005 });
  const l = await deps.load('BURN-1');
  applyPoints(l, [logPt({ costUsd: 0.0123 })]);
  await deps.save(l);
  const v = await validate({ issue: { key: 'BURN-1' } }, deps);
  assert.equal(v.result, false);
  assert.match(v.errorMessage, /spent \$0\.0123 of its \$0\.005 AI budget/);
  assert.doesNotMatch(v.errorMessage, /\$0\.00 of/);
  assert.match((await validate({ issue: { key: 'BURN-2' } }, deps)).errorMessage, /no spend receipt for BURN-2/);
  assert.equal((await confirmSpend({ payload: { amountUsd: 0 }, ...ctx('BURN-2') }, deps)).ok, true);
  assert.deepEqual(await validate({ issue: { key: 'BURN-2' } }, deps), { result: true });
  assert.equal((await validate({}, deps)).result, false);
  const l2 = emptyLedger('BURN-3', 0.003);
  assert.match(reserve(l2, 0.0045).reason, /requested \$0\.0045 but only \$0\.003 is unreserved/);
});

test('ids stay unique and monotonic after the arrays are sliced; old ledgers without counters still work', () => {
  const l = emptyLedger('BURN-1', 1000);
  const ids = new Set();
  // Closed rows prune oldest-first; open/pending rows are never evicted
  // (see audit-fixes.test.js), so cycle through release/reject to pass the caps.
  for (let i = 0; i < 130; i++) { const r = reserve(l, 0.01); assert.ok(r.ok); assert.ok(!ids.has(r.reservationId)); ids.add(r.reservationId); assert.equal(release(l, r.reservationId).ok, true); l.reservations.at(-1).reportedAt = new Date().toISOString(); } // only reported rows are pruned
  assert.equal(l.reservations.length, 100);
  assert.equal(ids.size, 130);
  for (let i = 0; i < 60; i++) { const r = requestIncrease(l, 1, `ask ${i}`); assert.ok(r.ok); assert.ok(!ids.has(r.request.id)); ids.add(r.request.id); assert.equal(rejectIncrease(l, r.request.id, 'human-1').ok, true); }
  assert.equal(l.increaseRequests.length, 50);
  assert.equal(l.increaseRequests.at(-1).id, 'inc-60');
  const old = emptyLedger('BURN-9', 5); delete old.resSeq; delete old.incSeq;
  old.reservations = [{ id: 'res-7', amountUsd: 1, remainingUsd: 1, status: 'open' }];
  assert.equal(reserve(old, 1).reservationId, 'res-8');
  assert.equal(requestIncrease(old, 1).request.id, 'inc-1');
});

test('spend events: one per api_request (requestId, model, deltaUsd, deltaTokens); metrics stay one aggregated event; MAX 200', () => {
  const l = emptyLedger('BURN-1', 100);
  applyPoints(l, [logPt({ requestId: 'req_a', costUsd: 0.01, tokens: 10 }), logPt({ requestId: 'req_b', costUsd: 0.02, tokens: 20 })]);
  const sp = l.events.filter((e) => e.kind === 'spend');
  assert.equal(sp.length, 2);
  assert.deepEqual(sp.map((e) => [e.requestId, e.model, e.deltaUsd, e.deltaTokens]), [['req_a', 'haiku', 0.01, 10], ['req_b', 'haiku', 0.02, 20]]);
  assert.equal(sp[1].spentUsd, 0.03);
  applyPoints(l, [logPt({ requestId: 'req_a' })]); // retry
  assert.equal(l.events.length, 2);
  const m = emptyLedger('BURN-2', 100);
  const mp = (o) => ({ issueKey: 'BURN-2', sessionId: 's9', metric: 'cost', type: '', model: 'm', temporality: 'delta', value: 0.1, startNano: '', timeNano: '1', ...o });
  applyPoints(m, [mp({}), mp({ metric: 'tokens', type: 'input', value: 50, timeNano: '2' }), mp({ metric: 'tokens', type: 'output', value: 5, timeNano: '3' })]);
  assert.equal(m.events.length, 1);
  assert.equal(m.events[0].deltaTokens, 55);
  assert.equal(m.events[0].deltaUsd, 0.1);
  const big = emptyLedger('BURN-3', 1000);
  applyPoints(big, Array.from({ length: 250 }, (_, i) => logPt({ requestId: `r${i}`, costUsd: 0.001, tokens: 1 })));
  assert.equal(big.events.length, 200);
  assert.equal(big.events.at(-1).requestId, 'r249');
});

test('setBudget: needs EDIT_ISSUES (fail closed), appends a budget event with who + amount', async () => {
  const deps = mk({ editable: ['BURN-1'] });
  const out = await setBudget({ payload: { budgetUsd: 0.5 }, ...ctx('BURN-1', 'acct-9') }, deps);
  assert.equal(out.ok, true);
  assert.equal(out.budgetUsd, 0.5);
  const l = deps.db.get('BURN-1');
  assert.deepEqual(l.events.at(-1), { at: l.updatedAt, kind: 'budget', who: 'acct-9', amountUsd: 0.5 });
  const no = await setBudget({ payload: { budgetUsd: 99 }, ...ctx('BURN-2') }, deps);
  assert.equal(no.ok, false);
  assert.match(no.reason, /Edit issues permission/);
  assert.equal(deps.db.has('BURN-2'), false); // nothing written
  const thrown = await setBudget({ payload: { budgetUsd: 99 }, ...ctx('BURN-1') }, mk({ editable: 'throw' }));
  assert.equal(thrown.ok, false); // permission check error -> denied
  assert.equal((await setBudget({ payload: { budgetUsd: -1 }, ...ctx('BURN-1') }, deps)).ok, false);
  assert.equal((await setBudget({ payload: { budgetUsd: 'x' }, ...ctx('BURN-1') }, deps)).ok, false);
  assert.equal((await setBudget({ payload: { budgetUsd: 1 }, context: {} }, deps)).ok, false);
});

test('approve: denied without EDIT_ISSUES, allowed with it; over -> within', async () => {
  const deps = mk({ editable: ['BURN-1'], budget: 1 });
  for (const k of ['BURN-1', 'BURN-2']) {
    const l = await deps.load(k);
    applyPoints(l, [logPt({ costUsd: 1.5 })]);
    requestIncrease(l, 2, 'need more');
    await deps.save(l);
  }
  const denied = await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-2') }, deps);
  assert.equal(denied.ok, false);
  assert.match(denied.reason, /Edit issues permission/);
  assert.equal(deps.db.get('BURN-2').budgetUsd, 1);
  assert.equal(deps.db.get('BURN-2').increaseRequests[0].status, 'pending');
  const ok = await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1', 'acct-7') }, deps);
  assert.equal(ok.ok, true);
  assert.equal(ok.verdict, 'within');
  assert.equal(ok.budgetUsd, 3);
  assert.equal(deps.db.get('BURN-1').events.at(-1).who, 'acct-7');
  assert.equal((await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1') }, deps)).ok, false); // already approved
});

test('getLedger returns summary + recent events + requests for the context issue only', async () => {
  const deps = mk();
  const l = await deps.load('BURN-1'); applyPoints(l, [logPt({})]); requestIncrease(l, 1, 'why'); await deps.save(l);
  const out = await getLedger(ctx('BURN-1'), deps);
  assert.equal(out.issueKey, 'BURN-1');
  assert.equal(out.increaseRequests.length, 1);
  assert.ok(out.events.length >= 2);
  assert.equal((await getLedger({ context: {} }, deps)).ok, false);
});

test('getConnectInfo: urls + rovoMcpUrl, never the secret; null when unavailable', async () => {
  process.env.BURNRATE_SECRET = 'top-secret-value';
  const deps = mk();
  const out = await getConnectInfo({}, deps);
  assert.deepEqual(out, { ingestUrl: 'https://x.webtrigger.atlassian.app/public/otel-ingest', mcpUrl: 'https://x.webtrigger.atlassian.app/public/mcp-endpoint', rovoMcpUrl: 'https://mcp.atlassian.com/forge/app-uuid-1' });
  assert.ok(!JSON.stringify(out).includes('top-secret-value'));
  const none = await getConnectInfo({}, { connect: { webTriggerUrl: async () => { throw new Error('x'); }, appId: () => { throw new Error('x'); } } });
  assert.deepEqual(none, { ingestUrl: null, mcpUrl: null, rovoMcpUrl: null });
  delete process.env.BURNRATE_SECRET;
});

test('getDashboard: only issues the user can browse; adds title + status; events merged newest first', async () => {
  const deps = mk({ visible: ['BURN-1', 'BURN-2'] });
  for (const [k, at] of [['BURN-1', '2026-01-01T00:00:01Z'], ['BURN-2', '2026-01-01T00:00:03Z'], ['SECRET-9', '2026-01-01T00:00:02Z']]) {
    const l = await deps.load(k); applyPoints(l, [logPt({ requestId: `r-${k}`, costUsd: 7.77 })], at); await deps.save(l);
  }
  const out = await getDashboard({}, deps);
  assert.equal(out.ok, true);
  assert.deepEqual(out.ledgers.map((x) => x.issueKey).sort(), ['BURN-1', 'BURN-2']);
  assert.equal(out.ledgers[0].title, `Title of ${out.ledgers[0].issueKey}`);
  assert.equal(out.ledgers[0].status, 'In Progress');
  assert.deepEqual(out.events.map((e) => e.issueKey), ['BURN-2', 'BURN-1']);
  const json = JSON.stringify(out);
  assert.ok(!json.includes('SECRET-9'));
  assert.ok(!json.includes('r-SECRET-9'));
  assert.equal(out.connect.rovoMcpUrl, 'https://mcp.atlassian.com/forge/app-uuid-1');
  assert.deepEqual(deps.calls.bulk[0].sort(), ['BURN-1', 'BURN-2', 'SECRET-9']); // asked Jira about all, user-filtered answer
});

test('getDashboard: user who can browse nothing sees nothing; >100 keys are chunked', async () => {
  const deps = mk({ visible: [] });
  const l = await deps.load('SECRET-1'); applyPoints(l, [logPt({})]); await deps.save(l);
  const out = await getDashboard({}, deps);
  assert.deepEqual([out.ok, out.ledgers, out.events], [true, [], []]);
  const many = mk({ visible: Array.from({ length: 230 }, (_, i) => `P-${i + 1}`) });
  for (let i = 1; i <= 230; i++) many.db.set(`P-${i}`, emptyLedger(`P-${i}`));
  const o2 = await getDashboard({}, many);
  assert.equal(o2.ledgers.length, 230);
  assert.deepEqual(many.calls.bulk.map((c) => c.length), [100, 100, 30]);
});

test('getDashboard fails closed: Jira error or KVS error returns an error, never unfiltered ledgers', async () => {
  const deps = mk({ jiraFails: true });
  const l = await deps.load('BURN-1'); applyPoints(l, [logPt({})]); await deps.save(l);
  const out = await getDashboard({}, deps);
  assert.equal(out.ok, false);
  assert.match(out.error, /nothing is shown/);
  assert.equal(out.ledgers, undefined);
  assert.equal(out.events, undefined);
  const k = await getDashboard({}, mk({ listFails: true }));
  assert.equal(k.ok, false);
  assert.match(k.error, /Could not read budgets/);
});

test('MCP reserve/request_increase and human approve share one id space (no collisions)', async () => {
  const deps = mk({ budget: 10 });
  const call = async (name, args) => JSON.parse((await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), deps, 'BURN')).body.result.content[0].text);
  const a = await call('reserve_budget', { issueKey: 'BURN-1', amountUsd: 1 });
  const b = await call('reserve_budget', { issueKey: 'BURN-1', amountUsd: 1 });
  assert.notEqual(a.reservationId, b.reservationId);
  const r = await call('request_increase', { issueKey: 'BURN-1', amountUsd: 2, reason: 'r' });
  assert.equal(r.request.id, 'inc-1');
  const l = await deps.load('BURN-1');
  assert.equal(approveIncrease(l, 'inc-1', 'h', undefined, { approverIsAdmin: true }).ok, true); // MCP requester unverified
  assert.equal(summary(l).budgetUsd, 12);
});

const DENIED = { ok: false, code: 'NO_ACCESS', nextAction: 'check_issue_access', reason: 'Issue not found, or you do not have permission for this in Jira.' };

test('runAction: reads need Browse, writes need Edit; denial identical, no ledger numbers, load never called', async () => {
  const deps = mk({ browsable: ['BURN-1'], editable: [] });
  const l = await deps.load('BURN-1'); applyPoints(l, [logPt({ costUsd: 1.23 })]); await deps.save(l);
  deps.calls.load.length = 0;
  for (const k of ['BURN-1', 'BURN-2']) { // BURN-1 has a ledger but the write is denied; BURN-2 has none and is not browsable
    assert.deepEqual(await runAction('reserve_budget', { issueKey: k, amountUsd: 0.1 }, deps), DENIED); // browse only -> write denied
    assert.deepEqual(await runAction('release_budget', { issueKey: k, reservationId: 'res-1' }, deps), DENIED);
    assert.deepEqual(await runAction('request_increase', { issueKey: k, amountUsd: 1 }, deps), DENIED);
  }
  assert.deepEqual(await runAction('get_budget', { issueKey: 'BURN-2' }, deps), DENIED); // read denied, no ledger
  const mkSecret = mk({ browsable: [] });
  mkSecret.db.set('BURN-1', l);
  assert.deepEqual(await runAction('spend_report', { issueKey: 'BURN-1' }, mkSecret), DENIED); // read denied, ledger exists: identical
  assert.deepEqual(deps.calls.load, []);
  assert.deepEqual(mkSecret.calls.load, []);
  assert.equal((await runAction('get_budget', { issueKey: 'BURN-1' }, deps)).issueKey, 'BURN-1'); // browse allows read
  assert.equal(deps.db.get('BURN-1').reservations.length, 0); // nothing written
});

test('runAction: fail closed when canBrowse/canEdit throw or answer non-true', async () => {
  const t = mk({ browsable: 'throw', editable: 'throw' });
  assert.deepEqual(await runAction('get_budget', { issueKey: 'BURN-1' }, t), DENIED);
  assert.deepEqual(await runAction('reserve_budget', { issueKey: 'BURN-1', amountUsd: 1 }, t), DENIED);
  const odd = mk(); odd.jira.canBrowse = async () => 'yes'; odd.jira.canEdit = async () => 1;
  assert.deepEqual(await runAction('get_budget', { issueKey: 'BURN-1' }, odd), DENIED);
  assert.deepEqual(await runAction('reserve_budget', { issueKey: 'BURN-1', amountUsd: 1 }, odd), DENIED);
  assert.deepEqual(odd.calls.load, []);
});

test('runAction: allowed paths work; invalid key gives the key reason without any Jira call', async () => {
  const deps = mk({ budget: 5 });
  const r = await runAction('reserve_budget', { issueKey: 'BURN-1', amountUsd: 2 }, deps, 'rovo-x');
  assert.equal(r.ok, true);
  assert.equal(deps.db.get('BURN-1').reservations[0].who, 'rovo-x');
  assert.equal((await runAction('spend_report', { issueKey: 'BURN-1' }, deps)).reservedUsd, 2);
  assert.equal((await runAction('release_budget', { issueKey: 'BURN-1', reservationId: r.reservationId }, deps, 'rovo-x')).ok, true); // owner releases; others cannot
  assert.equal((await runAction('request_increase', { issueKey: 'BURN-1', amountUsd: 3 }, deps)).ok, true);
  const before = { b: deps.calls.canBrowse.length, e: deps.calls.canEdit.length };
  for (const p of [{ issueKey: 'nope' }, {}, undefined]) assert.deepEqual(await runAction('get_budget', p, deps), { ok: false, code: 'INVALID_ISSUE_KEY', nextAction: 'fix_issue_key', reason: 'issueKey must look like BURN-1', advice: { reasonCode: 'INVALID_ISSUE_KEY', fixHint: 'Send the full Jira issue key, for example BURN-1.', allowedNextTools: ['get-budget'] } });
  assert.deepEqual([deps.calls.canBrowse.length, deps.calls.canEdit.length], [before.b, before.e]);
});

test('MCP batch: two reserves to one issue run sequentially with async load/save (distinct ids, budget enforced)', async () => {
  const batch = (amts) => JSON.stringify(amts.map((a, i) => ({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params: { name: 'reserve_budget', arguments: { issueKey: 'BURN-1', amountUsd: a } } })));
  const parse = (res) => res.body.map((x) => JSON.parse(x.result.content[0].text));
  const deps = mk({ budget: 10, delay: 5 });
  const [a, b] = parse(await handleMcpBody(batch([1, 1]), deps, 'BURN'));
  assert.ok(a.ok && b.ok);
  assert.notEqual(a.reservationId, b.reservationId);
  assert.equal(deps.db.get('BURN-1').reservations.length, 2);
  const tight = mk({ budget: 1.5, delay: 5 });
  const [c, d] = parse(await handleMcpBody(batch([1, 1]), tight, 'BURN'));
  assert.deepEqual([c.ok, d.ok], [true, false]);
  assert.equal(tight.db.get('BURN-1').reservations.length, 1);
});

test('blank/null/boolean/array amounts are refused and nothing is saved', async () => {
  const deps = mk({ budget: 5 });
  for (const bad of [null, '', '   ', true, [], undefined, {}]) {
    const out = await setBudget({ payload: { budgetUsd: bad }, ...ctx('BURN-1') }, deps);
    assert.equal(out.ok, false);
    assert.equal(reserve(emptyLedger('BURN-1', 5), bad).ok, false);
    assert.equal(requestIncrease(emptyLedger('BURN-1', 5), bad).ok, false);
  }
  assert.equal(deps.db.has('BURN-1'), false);
  assert.equal((await setBudget({ payload: { budgetUsd: ' 3.5 ' }, ...ctx('BURN-1') }, deps)).budgetUsd, 3.5);
  assert.equal((await setBudget({ payload: { budgetUsd: 0 }, ...ctx('BURN-1') }, deps)).ok, true);
});
