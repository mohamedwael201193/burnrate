import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { emptyLedger, applyPoints, reserve, release, requestIncrease, approveIncrease, verdict, summary } from '../src/budget.js';
import { parseOtlpMetrics } from '../src/otel.js';
import { handleMcpBody, handleRpc, TOOLS } from '../src/mcp.js';
import { handleIngest, handleMcpRequest, checkSecret } from '../src/ingest.js';

const fx = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8'));
const pt = (o) => ({ issueKey: 'BURN-1', sessionId: 's1', metric: 'cost', type: '', model: 'm', temporality: 'delta', value: 0, startNano: '', timeNano: '', ...o });
const memDeps = () => { const db = new Map(); return { db, load: async (k) => db.get(k) || emptyLedger(k, 2), save: async (l) => { db.set(l.issueKey, JSON.parse(JSON.stringify(l))); } }; };
const SECRET = 'br1.BURN.budget-------------------------------------';
const req = (body, extra = {}) => ({ method: 'POST', headers: { 'X-Burnrate-Secret': [SECRET] }, body: typeof body === 'string' ? body : JSON.stringify(body), ...extra });

test('REAL captured Claude Code OTLP payload parses (cost, tokens, issue key, delta)', () => {
  const { points } = parseOtlpMetrics(fx('otlp-real-cost.json'));
  const cost = points.filter((p) => p.metric === 'cost');
  assert.equal(cost.length, 1);
  assert.ok(cost[0].value > 0 && cost[0].value < 0.1);
  assert.equal(cost[0].issueKey, 'BURN-1');
  assert.equal(cost[0].temporality, 'delta');
  assert.equal(cost[0].model, 'claude-haiku-5-5');
  const types = points.filter((p) => p.metric === 'tokens').map((p) => p.type).sort();
  assert.deepEqual(types, ['cacheCreation', 'cacheRead', 'input', 'output']);
});

test('real payload accumulates onto the ledger; retry of same payload does not double count', () => {
  const l = emptyLedger('BURN-1', 5);
  const { points } = parseOtlpMetrics(fx('otlp-real-cost.json'));
  const a = applyPoints(l, points);
  const spent = l.spentUsd;
  assert.ok(spent > 0);
  assert.ok(a.deltaTokens > 20000);
  const b = applyPoints(l, points);
  assert.equal(b.duplicates, points.length);
  assert.equal(l.spentUsd, spent);
});

test('DELTA temporality: every delta adds, even when smaller than the previous one', () => {
  const l = emptyLedger('BURN-1', 5);
  applyPoints(l, [pt({ value: 1.0, timeNano: '1' })]);
  applyPoints(l, [pt({ value: 0.25, timeNano: '2' })]);
  applyPoints(l, [pt({ value: 0.5, timeNano: '3' })]);
  assert.equal(l.spentUsd, 1.75);
});

test('CUMULATIVE temporality: only growth over the high-water mark, per session+metric+type', () => {
  const l = emptyLedger('BURN-1', 5);
  const c = (o) => pt({ temporality: 'cumulative', ...o });
  applyPoints(l, [c({ value: 1.2, timeNano: '1' })]);
  applyPoints(l, [c({ value: 1.2, timeNano: '2' })]);
  applyPoints(l, [c({ value: 2.0, timeNano: '3' })]);
  applyPoints(l, [c({ value: 1.5, timeNano: '4' })]); // regression ignored
  applyPoints(l, [c({ sessionId: 's2', value: 0.5, timeNano: '5' })]);
  assert.equal(l.spentUsd, 2.5);
  // token types keep separate high-water marks
  applyPoints(l, [c({ metric: 'tokens', type: 'input', value: 10, timeNano: '6' }), c({ metric: 'tokens', type: 'output', value: 5, timeNano: '6' })]);
  applyPoints(l, [c({ metric: 'tokens', type: 'input', value: 12, timeNano: '7' }), c({ metric: 'tokens', type: 'output', value: 5, timeNano: '7' })]);
  assert.equal(l.tokens, 17);
});

test('validator logic: over budget refused, within passes', () => {
  const l = emptyLedger('BURN-1', 2);
  applyPoints(l, [pt({ value: 1.0, timeNano: '1' })]);
  assert.equal(verdict(l), 'within');
  applyPoints(l, [pt({ value: 1.5, timeNano: '2' })]);
  assert.equal(verdict(l), 'over');
  assert.equal(reserve(l, 0.1).ok, false);
});

test('agent cannot self-approve (no approve in MCP tools); human approval turns within', async () => {
  assert.ok(!TOOLS.some((t) => /approve/.test(t.name)));
  const deps = memDeps();
  const l = await deps.load('BURN-1');
  applyPoints(l, [pt({ value: 2.41, timeNano: '1' })]);
  await deps.save(l);
  const r = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'request_increase', arguments: { issueKey: 'BURN-1', amountUsd: 3, reason: 'need more' } } }, deps, 'BURN');
  assert.equal(JSON.parse(r.result.content[0].text).verdict, 'over');
  const l2 = await deps.load('BURN-1');
  assert.equal(verdict(l2), 'over');
  const ap = approveIncrease(l2, 'inc-1', 'acct-123', undefined, { approverIsAdmin: true }); // MCP requester is unverified: admin approves
  assert.equal(ap.ok, true);
  assert.equal(verdict(l2), 'within');
  assert.equal(l2.budgetUsd, 5);
  assert.equal(approveIncrease(l2, 'inc-1').ok, false);
});

test('reservations are consumed by real spend and can be released', () => {
  const l = emptyLedger('BURN-1', 5);
  assert.equal(reserve(l, 3).ok, true);
  assert.equal(reserve(l, 3).ok, false); // only 2 unreserved
  assert.equal(summary(l).reservedUsd, 3);
  applyPoints(l, [pt({ value: 1.0, timeNano: '1' })]);
  let s = summary(l);
  assert.equal(s.reservedUsd, 2); // 1 consumed
  assert.equal(s.remainingUsd, 2);
  applyPoints(l, [pt({ value: 2.5, timeNano: '2' })]); // overruns the reservation
  s = summary(l);
  assert.equal(s.reservedUsd, 0);
  assert.equal(l.reservations[0].status, 'consumed');
  assert.equal(s.spentUsd, 3.5);
  const l2 = emptyLedger('BURN-2', 5);
  const { reservationId } = reserve(l2, 4);
  assert.equal(verdict(requestIncrease(l2, 1) && l2), 'within');
  assert.equal(release(l2, reservationId).releasedUsd, 4);
  assert.equal(summary(l2).reservedUsd, 0);
});

test('at-risk when spent + reserved exceeds budget only after budget shrinks', () => {
  const l = emptyLedger('BURN-1', 5);
  reserve(l, 4);
  l.budgetUsd = 3;
  assert.equal(verdict(l), 'at-risk');
});

test('MCP: initialize, notifications, tools/list, tools/call over the transport', async () => {
  const deps = memDeps();
  const init = await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), deps, 'BURN');
  assert.equal(init.status, 200);
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.ok(init.body.result.capabilities.tools);
  const note = await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), deps, 'BURN');
  assert.equal(note.status, 202);
  const list = await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), deps, 'BURN');
  assert.deepEqual(list.body.result.tools.map((t) => t.name).sort(), ['get_budget', 'reconcile_status', 'release_budget', 'request_increase', 'reserve_budget', 'spend_report']);
  const call = await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'reserve_budget', arguments: { issueKey: 'BURN-1', amountUsd: 1.5 } } }), deps, 'BURN');
  const out = JSON.parse(call.body.result.content[0].text);
  assert.equal(out.ok, true);
  assert.equal(out.reservedUsd, 1.5);
  assert.equal(call.body.result.isError, false);
  const refused = await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'reserve_budget', arguments: { issueKey: 'BURN-1', amountUsd: 9 } } }), deps, 'BURN');
  assert.equal(refused.body.result.isError, true);
  const bad = await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope', arguments: {} } }), deps, 'BURN');
  assert.equal(bad.body.error.code, -32602);
  const badKey = await handleMcpBody(JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'get_budget', arguments: { issueKey: '../x' } } }), deps, 'BURN');
  assert.equal(badKey.body.result.isError, true);
  assert.equal((await handleMcpBody('{nope', deps)).status, 400);
});

test('webtrigger MCP + ingest require the shared secret (fail closed)', async () => {
  const deps = memDeps();
  const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  assert.equal((await handleMcpRequest(req(body), deps, undefined)).statusCode, 401, 'no secret was ever made');
  assert.equal((await handleMcpRequest(req(body), deps, async () => null)).statusCode, 401);
  assert.equal((await handleMcpRequest(req(body), deps, async () => { throw new Error('down'); })).statusCode, 503);
  assert.equal((await handleMcpRequest({ method: 'POST', headers: {}, body: JSON.stringify(body) }, deps, SECRET)).statusCode, 401);
  assert.equal((await handleMcpRequest({ method: 'POST', headers: { 'x-burnrate-secret': ['wrong'] }, body: JSON.stringify(body) }, deps, SECRET)).statusCode, 401);
  assert.equal((await handleMcpRequest(req(body), deps, SECRET)).statusCode, 200);
  assert.equal((await checkSecret({ headers: { Authorization: [`Bearer ${SECRET}`] } }, SECRET)).ok, true);
  assert.equal((await handleIngest({ method: 'POST', headers: {}, body: '{}' }, deps, SECRET)).statusCode, 401);
});

test('ingest end-to-end: real payload -> ledger by resource-attribute issue key, idempotent on retry', async () => {
  const deps = memDeps();
  const raw = fs.readFileSync(new URL('./fixtures/otlp-real-cost.json', import.meta.url), 'utf8');
  const res = await handleIngest(req(raw), deps, SECRET);
  assert.equal(res.statusCode, 200);
  const out = JSON.parse(res.body);
  assert.equal(out.results[0].issueKey, 'BURN-1');
  assert.ok(out.results[0].spentUsd > 0);
  const again = JSON.parse((await handleIngest(req(raw), deps, SECRET)).body);
  assert.equal(again.results[0].spentUsd, out.results[0].spentUsd);
  const noKey = JSON.parse(raw);
  for (const rm of noKey.resourceMetrics) { rm.resource.attributes = rm.resource.attributes.filter((a) => a.key !== 'burnrate.issue'); for (const sm of rm.scopeMetrics) for (const m of sm.metrics) for (const dp of m.sum.dataPoints) dp.attributes = dp.attributes.filter((a) => a.key !== 'burnrate.issue'); }
  assert.equal((await handleIngest(req(noKey), deps, SECRET)).statusCode, 400);
  assert.equal((await handleIngest(req(noKey, { userPath: '/BURN-7' }), deps, SECRET)).statusCode, 200);
  assert.equal((await handleIngest(req('not json'), deps, SECRET)).statusCode, 400);
  assert.equal((await handleIngest(req(fx('otlp-real-session.json')), deps, SECRET)).statusCode, 200); // session.count only → ignored
});

test('REAL captured api_request LOG event: cost_usd + request_id parse, jira.issue key, idempotent by request_id', async () => {
  const { parseOtlpLogs } = await import('../src/otel.js');
  const pts = parseOtlpLogs(fx('otlp-real-logs.json'));
  assert.equal(pts.length, 1);
  assert.equal(pts[0].issueKey, 'BURN-1');
  assert.match(pts[0].requestId, /^req_/);
  assert.ok(pts[0].costUsd > 0 && pts[0].tokens > 1000);
  const deps = memDeps();
  const raw = fs.readFileSync(new URL('./fixtures/otlp-real-logs.json', import.meta.url), 'utf8');
  const a = JSON.parse((await handleIngest(req(raw), deps, SECRET)).body);
  assert.equal(a.results[0].spentUsd, pts[0].costUsd);
  const b = JSON.parse((await handleIngest(req(raw), deps, SECRET)).body);
  assert.equal(b.results[0].spentUsd, pts[0].costUsd); // retry: no double count
});

test('logs + metrics for the SAME session never double count (first source wins per session)', () => {
  const l = emptyLedger('BURN-1', 5);
  applyPoints(l, [{ source: 'logs', sessionId: 's1', requestId: 'req_1', costUsd: 0.5, tokens: 100, model: 'm' }]);
  const r = applyPoints(l, [pt({ value: 0.5, timeNano: '9' })]); // metrics for same session → skipped
  assert.equal(r.skippedOtherSource, 1);
  assert.equal(l.spentUsd, 0.5);
  applyPoints(l, [pt({ sessionId: 's2', value: 0.2, timeNano: '10' })]); // other session via metrics still counts
  assert.equal(l.spentUsd, 0.7);
});
