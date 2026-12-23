// The gate: what a request may cost is held before it is sent, and nothing the issue cannot pay for leaves the machine.
import { afterEach, test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { MIN_ANSWER, Prefixes, authorise, costOf, createGate, missing, plainModel, priceOf, promptCeiling, readPrices, PRICES } from '../hooks/burnrate-gate.mjs';
import { decide } from '../hooks/burnrate-hook.mjs';
import { emptyLedger, setBudget, approveIncrease, reserve } from '../src/budget.js';
import { mintTicket, redeemTicket } from '../src/ticket.js';
import { handleIngest, handleMcpRequest } from '../src/ingest.js';

const OPUS = priceOf('claude-opus-5-5');
const SECRET = 'br1.BURN.gate---------------------------------------';
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m || ''} ${a} is not ${b}`);

test('gate price: the API usage block gives the same dollars as Claude Code\'s own report', () => {
  // Real numbers from a Claude Code 22 December 2026 session: total_cost_usd was 0.0032643999999999998
  near(costOf({ input_tokens: 2, cache_creation_input_tokens: 16311, cache_read_input_tokens: 0, output_tokens: 4, cache_creation: { ephemeral_1h_input_tokens: 16311, ephemeral_5m_input_tokens: 0 } }, priceOf('claude-haiku-5-5')), 0.0032644);
  near(costOf({ input_tokens: 0, cache_creation_input_tokens: 1000, output_tokens: 0 }, OPUS), 0.005, 'no TTL split: five minutes');
  near(costOf({ input_tokens: 100001, output_tokens: 0 }, priceOf('claude-haiku-5-5')), 100001 * 0.5 / 1e6, 'the long-prompt price');
  near(costOf({ input_tokens: 1000, output_tokens: 1000, speed: 'fast' }, OPUS), 0.048, 'fast mode is twice the price');
  near(costOf({ input_tokens: 1000, output_tokens: 1000, inference_geo: 'us' }, OPUS), 0.0264, 'US-only is a tenth more');
  for (const m of ['claude-fable-5-2', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5']) assert.ok(priceOf(m), `${m} is on sale today`);
  assert.equal(priceOf('some-new-model'), null);
  assert.deepEqual(priceOf('claude-opus-5-5[1m]'), OPUS);
  near(priceOf('x', { x: { in: 1, out: 2, read: 3 } }).out, 2);
});

test('gate rule: prompt plus the longest answer always fits in what is left', () => {
  const outUsd = OPUS.out / 1e6;
  for (const leftUsd of [0.031, 0.05, 0.2, 1, 10]) for (const promptUsd of [0, 0.0004, 0.02]) for (const askedTokens of [1, 4000, 128000]) {
    const d = authorise({ leftUsd, promptUsd, askedTokens, outUsd });
    if (d.send) assert.ok(d.holdUsd < leftUsd && d.maxTokens <= Math.min(askedTokens, 32000), JSON.stringify({ leftUsd, promptUsd, askedTokens, d }));
    else assert.ok(d.needUsd > leftUsd - 0.0002);
  }
  assert.equal(authorise({ leftUsd: 0, promptUsd: 0, askedTokens: 1, outUsd }).send, false, 'nothing left, nothing sent');
  assert.equal(authorise({ leftUsd: 0.029, promptUsd: 0, askedTokens: 32000, outUsd }).send, false, `under ${MIN_ANSWER} tokens is not worth sending`);
  assert.equal(authorise({ leftUsd: 5, promptUsd: 0.1, askedTokens: 128000, outUsd }).maxTokens, 32000);
});

test('gate prompt price: full write price unless this conversation was just cached', () => {
  const cc = { type: 'ephemeral', ttl: '1h' };
  const body = { model: 'claude-opus-5-5', system: [{ type: 'text', text: 's', cache_control: cc }], messages: [{ role: 'user', content: 'a' }] };
  near(promptCeiling({ tokens: 10000, body, p: OPUS }), 0.08);
  near(promptCeiling({ tokens: 10000, cached: 9000, body, p: OPUS }), 0.0018 + 0.008);
  near(promptCeiling({ tokens: 1000, body: { messages: [], tools: [{ type: 'web_search_20260318', max_uses: 3 }] }, p: OPUS }), 0.034);
  let now = 0;
  const px = new Prefixes(() => now);
  px.learn(px.marks(body), { cache_creation_input_tokens: 9000 }, true);
  const next = { ...body, system: [{ type: 'text', text: 's' }], messages: [...body.messages, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }] };
  assert.equal(px.cached(px.marks(next)), 9000, 'cache marks move from turn to turn and do not matter');
  assert.equal(px.cached(px.marks({ ...next, messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'edited' }, { role: 'user', content: 'c' }] })), 9000, 'only what was cached has to match');
  assert.equal(px.cached(px.marks({ ...next, messages: [{ role: 'user', content: [{ type: 'text', text: 'a' }] }, ...next.messages.slice(1)] })), 9000, 'plain text and a list with one text are the same message');
  assert.equal(px.cached(px.marks({ ...next, tools: [...(next.tools || []), { name: 'late', defer_loading: true }] })), 9000, 'a tool loaded later does not change the opening');
  assert.equal(px.cached(px.marks({ ...next, tools: [...(next.tools || []), { name: 'new' }] })), 0, 'any other new tool does');
  px.learn(px.marks(next), { cache_read_input_tokens: 9000, cache_creation_input_tokens: 500 }, true);
  assert.equal(px.cached(px.marks({ ...next, messages: [body.messages[0], { role: 'assistant', content: 'edited' }, body.messages[0], body.messages[0]] })), 0, 'an edited history is not cached');
  now = 56 * 60000;
  assert.equal(px.cached(px.marks(next)), 0, 'an hour later it is gone');
});

// A failed assertion skips the close() at the end of its test, and one server left listening keeps the run from ever
// ending. So every server is closed after its test, whatever happened in it.
const servers = new Set();
afterEach(() => {
  for (const s of servers) { s.close(() => {}); s.closeAllConnections(); }
  servers.clear();
});

// A gate in front of a scripted API, with the production ingest and MCP handlers behind it.
async function rig({ budgetUsd = 0.2, output = 1000, env = {}, api, tickets = false, clock } = {}) {
  let ledger = emptyLedger('BURN-1');
  setBudget(ledger, budgetUsd, 'a person');
  const deps = { getSettings: async () => ({ ticketsRequired: tickets }), load: async () => structuredClone(ledger), save: async (x) => { ledger = x; }, transact: async (k, f) => { const x = structuredClone(ledger); const r = await f(x); ledger = x; return r && 'value' in r ? r.value : r; } };
  const seen = { sent: [], count: 0 };
  let chain = Promise.resolve();
  const serial = (f) => { const p = chain.then(f, f); chain = p.catch(() => {}); return p; };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://budget.invalid/')) {
      const path = new URL(u).pathname;
      const reqst = { method: 'POST', headers: Object.fromEntries(Object.entries(init.headers).map(([k, v]) => [k.toLowerCase(), [v]])), body: init.body, path, userPath: path.replace(/^\/(ingest|mcp)/, ''), queryParameters: {} };
      const out = await serial(() => (path.startsWith('/ingest') ? handleIngest : handleMcpRequest)(reqst, deps, SECRET));
      return new Response(out.body, { status: out.statusCode });
    }
    if (u.startsWith('https://proxy.invalid/')) return new Response('forbidden', { status: 403 });
    if (u.includes('/count_tokens')) { seen.count += 1; return Response.json({ input_tokens: 1000 }); }
    const body = JSON.parse(init.body);
    seen.sent.push(body); seen.auth = init.headers.authorization; seen.labels = init.headers['x-litellm-spend-logs-metadata'];
    if (api) return api(body, seen.sent.length);
    const n = Math.min(output, body.max_tokens);
    const events = [{ type: 'message_start', message: { usage: { input_tokens: 1000, output_tokens: 1 } } }, { type: 'message_delta', usage: { output_tokens: n } }, { type: 'message_stop' }];
    return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream', 'request-id': `req_${seen.sent.length}` } });
  };
  const gate = createGate({ env: { BURNRATE_ISSUE: 'BURN-1', BURNRATE_SECRET: SECRET, BURNRATE_MCP_URL: 'https://budget.invalid/mcp', OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://budget.invalid/ingest', BURNRATE_GATE_WAIT: '0', ...env }, fetchImpl, pollMs: 10, ...(clock ? { clock } : {}) });
  servers.add(gate.server);
  await new Promise((r) => { gate.server.listen(0, '127.0.0.1', r); });
  const port = gate.server.address().port;
  const ask = (extra = {}, headers = {}) => fetch(`http://127.0.0.1:${port}/v1/messages?beta=true`, { method: 'POST', headers: { authorization: 'Bearer theirs', 'x-claude-code-session-id': 's1', ...headers }, body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 128000, stream: true, messages: [{ role: 'user', content: 'x' }], ...extra }) }).then(async (r) => ({ status: r.status, text: await r.text() }));
  return { gate, port, ask, seen, ledger: () => ledger, change: (f) => serial(async () => f(ledger)), close: () => new Promise((r) => { gate.server.close(r); gate.server.closeAllConnections(); }) };
}

test('gate end to end: an agent that never stops asking ends under its budget, and a person is asked once', async () => {
  const g = await rig({ budgetUsd: 0.2, output: 5000 });
  const answers = [];
  for (let i = 0; i < 6; i += 1) answers.push(await g.ask());
  const l = g.ledger();
  assert.deepEqual(answers.map((a) => a.status), [200, 402, 402, 402, 402, 402].map((s, i) => (i < g.seen.sent.length ? 200 : s)));
  assert.ok(l.spentUsd > 0.1 && l.spentUsd < 0.2, `${l.spentUsd} of 0.2`);
  assert.ok(g.seen.sent.every((b) => b.max_tokens <= 10000), 'every answer was capped at what the issue could pay');
  assert.match(answers.at(-1).text, /BURN-1 has \$0\.0\d+ left and the next request can cost .* was not sent\. A person has been asked in Jira/);
  const asks = l.increaseRequests.filter((r) => r.status === 'pending');
  assert.equal(asks.length, 1);
  assert.match(asks[0].reason, /^Stopped before sending/);
  assert.equal(g.seen.auth, 'Bearer theirs', 'the caller\'s own sign-in goes through unchanged');
  near(l.spentUsd, g.gate.total.usd, 'the issue has every cent');
  await g.close();
});

test('gate: the same request reported again by Claude Code is counted once', async () => {
  const g = await rig({ budgetUsd: 1 });
  await g.ask();
  const before = g.ledger().spentUsd;
  const a = (key, v) => ({ key, value: { stringValue: String(v) } });
  await fetch(`http://127.0.0.1:${g.port}/burnrate/gate`).then((r) => r.json());
  const { applied } = await g.change(async () => {
    const payload = { resourceLogs: [{ resource: { attributes: [a('burnrate.issue', 'BURN-1')] }, scopeLogs: [{ logRecords: [{ body: { stringValue: 'claude_code.api_request' }, attributes: [a('session.id', 's1'), a('model', 'claude-opus-5-5'), a('cost_usd', before), a('request_id', 'req_1')] }] }] }] };
    const { parseOtlp } = await import('../src/otel.js');
    const { applyPoints } = await import('../src/budget.js');
    return { applied: applyPoints(g.ledger(), parseOtlp(payload).points) };
  });
  assert.ok(applied);
  near(g.ledger().spentUsd, before);
  await g.close();
});

test('gate: a log file that cannot be written changes nothing', async () => {
  const g = await rig({ budgetUsd: 1, env: { BURNRATE_GATE_LOG: '/no/such/folder/gate.log' } });
  assert.equal((await g.ask()).status, 200);
  near(g.ledger().spentUsd, g.gate.total.usd, 'the cost is on the issue');
  assert.ok(g.ledger().spentUsd > 0 && g.gate.idle(), 'and nothing stays held');
  await g.close();
});

test('gate: requests at the same moment cannot spend the same money', async () => {
  const g = await rig({ budgetUsd: 0.25, output: 4000 });
  await Promise.all(Array.from({ length: 5 }, () => g.ask()));
  assert.ok(g.ledger().spentUsd < 0.25, `${g.ledger().spentUsd} of 0.25`);
  assert.ok(g.seen.sent.length >= 2);
  await g.close();
});

test('gate: a stopped request waits, and goes on by itself when a person approves', async () => {
  const g = await rig({ budgetUsd: 0.02, env: { BURNRATE_GATE_WAIT: '5' } });
  const waiting = g.ask();
  let id;
  for (let i = 0; i < 200 && !id; i += 1) { await new Promise((r) => { setTimeout(r, 10); }); id = g.ledger().increaseRequests[0]?.id; }
  assert.equal(g.seen.sent.length, 0, 'nothing was sent while it waited');
  await g.change((l) => approveIncrease(l, id, '712020:a-person', undefined, { isAdmin: true }));
  assert.equal((await waiting).status, 200);
  assert.equal(g.seen.sent.length, 1);
  const status = () => fetch(`http://127.0.0.1:${g.port}/burnrate/gate`).then((r) => r.json());
  assert.ok((await status()).moreUsd > 0, 'the hook can tell the agent that more came');
  assert.equal((await status()).moreUsd, null, 'once');
  await g.close();
});

test('gate: no price, no budget or no answer from Burnrate means nothing is sent', async () => {
  const g = await rig();
  assert.match((await g.ask({ model: 'some-new-model' })).text, /does not know the price/);
  await g.close();
  const none = await rig({ budgetUsd: 0 });
  assert.equal((await none.ask()).status, 402);
  await none.close();
  const lost = await rig({ env: { BURNRATE_SECRET: 'wrong' } });
  assert.match((await lost.ask()).text, /could not read the budget of BURN-1/);
  const other = await fetch(`http://127.0.0.1:${lost.port}/v1/messages/batches`, { method: 'POST', body: '{}' });
  assert.equal(other.status, 402, 'a call it cannot price is not sent');
  assert.equal(g.seen.sent.length + none.seen.sent.length + lost.seen.sent.length, 0);
  await lost.close();
  assert.deepEqual(missing({ BURNRATE_ISSUE: 'BURN-1' }), ['BURNRATE_MCP_URL', 'BURNRATE_SECRET', 'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT']);
});

test('gate: a failed or refused API call costs nothing and gives the money back', async () => {
  const g = await rig({ budgetUsd: 0.1, api: (b, n) => (n < 3 ? new Response('{"type":"error"}', { status: 529 }) : Response.json({ usage: { input_tokens: 10, output_tokens: 10 } })) });
  assert.equal((await g.ask()).status, 529);
  assert.equal((await g.ask()).status, 529);
  assert.ok(g.gate.idle());
  assert.equal(g.ledger().spentUsd, 0);
  assert.equal((await g.ask({ stream: false })).status, 200, 'an answer in one piece is booked too');
  near(g.ledger().spentUsd, 0.00024);
  await g.close();
});

test('hook with the gate: says how long an answer the issue can still pay for, and to go on when the gate waits', async () => {
  let waits = true;
  let moreUsd = null;
  const status = http.createServer((q, r) => r.end(JSON.stringify({ outUsd: 0.00002, waits, moreUsd })));
  servers.add(status);
  await new Promise((r) => { status.listen(0, '127.0.0.1', r); });
  const url = `http://127.0.0.1:${status.address().port}`;
  const answer = (spentUsd) => async (u, init) => (String(u).startsWith(url) ? fetch(u, init) : Response.json({ result: { content: [{ type: 'text', text: JSON.stringify({ issueKey: 'BURN-1', budgetSet: true, budgetUsd: 1, spentUsd, reservedUsd: 0, remainingUsd: 1 - spentUsd, verdict: 'within' }) }] } }));
  const env = { BURNRATE_MCP_URL: 'https://b.invalid', BURNRATE_SECRET: 's', BURNRATE_ISSUE: 'BURN-1', BURNRATE_GATE_URL: url, BURNRATE_REQUIRE_RESERVATION: 'off' }; // about the gate's note
  const at = (spent, e = env) => decide({ input: { tool_name: 'Bash' }, env: e, fetchImpl: answer(spent) });
  assert.match((await at(0.9)).context, /about 5000 more tokens/);
  assert.match((await at(0.9)).context, /go on with the work: do not stop to wait/);
  moreUsd = 0.8;
  assert.match((await at(0.2)).context, /A person approved more while your last request waited: the issue had \$0\.80 left then\. Go on/);
  moreUsd = null;
  waits = false;
  assert.match((await at(0.9)).context, /start nothing new.*wait for a person/);
  assert.deepEqual(await at(0.2), { action: 'allow' });
  assert.doesNotMatch((await at(0.9, { ...env, BURNRATE_GATE_URL: 'https://evil.invalid' })).context, /tokens of output/);
  status.close();
});

test('gate with tickets required: it books under the session ID the hook binds, so it needs no ticket of its own', async () => {
  const g = await rig({ budgetUsd: 1, tickets: true });
  await g.change((l) => {
    const r = reserve(l, 0.5, 'a-person', { via: 'atlassian' });
    const { ticket } = mintTicket(l, l.reservations.find((x) => x.id === r.reservationId));
    assert.ok(redeemTicket(l, { ticket, sessionId: 's1', actor: 'a-person' }).ok); // 's1' is the x-claude-code-session-id the rig sends
  });
  await g.ask();
  const l = g.ledger();
  assert.ok(l.spentUsd > 0 && !(l.held || []).length, 'counted as spend, nothing held');
  near(l.reservations[0].usedUsd, l.spentUsd);
});

test('gate: cost the ledger holds (403) counts as booked, once, and cannot be spent again', async () => {
  const lines = [];
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-gate-')), 'gate.log');
  const g = await rig({ budgetUsd: 0.1, output: 3000, tickets: true, env: { BURNRATE_GATE_LOG: file } });
  assert.equal((await g.ask()).status, 200);
  lines.push(...fs.readFileSync(file, 'utf8').trim().split('\n').map((x) => JSON.parse(x)));
  assert.deepEqual(lines.map((x) => x.kind), ['request', 'held'], 'not retried, and not left as not-booked');
  assert.ok(g.gate.idle(), 'the hold is freed, or the same money would be counted twice');
  const held = g.ledger().held[0].usd;
  assert.ok(held > 0 && g.ledger().spentUsd === 0);
  await g.change((l) => { l.held[0].usd = 0.1; });
  assert.equal((await g.ask()).status, 402, 'held money is not spent twice');
  assert.equal(g.seen.sent.length, 1);
});

test('gate: a 403 that is not the ledger holding the cost is retried and stays held here', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-gate-')), 'gate.log');
  const g = await rig({ budgetUsd: 1, env: { BURNRATE_GATE_LOG: file, OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://proxy.invalid/refuse' } });
  await g.ask();
  for (let i = 0; i < 600 && !/not-booked/.test(fs.readFileSync(file, 'utf8')); i += 1) await new Promise((r) => { setTimeout(r, 20); });
  assert.match(fs.readFileSync(file, 'utf8'), /"kind":"not-booked"/);
  assert.ok(!g.gate.idle());
});

test('gate prices: the many spellings of one model, versions nobody listed, and models nobody knows', () => {
  for (const [spelled, plain] of [
    ['us.anthropic.claude-opus-4-5-20251101-v1:0', 'claude-opus-4-5'], ['bedrock/global.anthropic.claude-sonnet-4-20250514-v1:0', 'claude-sonnet-4'],
    ['vertex_ai/claude-opus-4-1@20250805', 'claude-opus-4-1'], ['anthropic/claude-sonnet-4.5', 'claude-sonnet-4-5'], ['Claude-Opus-5-6[1m]', 'claude-opus-5-6'], ['claude-haiku-4-5-latest', 'claude-haiku-4-5'],
  ]) { assert.equal(plainModel(spelled), plain); assert.deepEqual(priceOf(spelled), PRICES[plain], spelled); }
  const dearest = (k) => Math.max(...Object.values(PRICES).map((p) => p[k]));
  for (const m of ['claude-opus-9', 'claude-newfamily-1', 'claude-3-5-sonnet-20241022', 'claude-haiku-5-5-turbo']) assert.deepEqual(priceOf(m), { in: dearest('in'), out: dearest('out'), read: dearest('read'), guess: true }, m);
  for (const m of ['gpt-6', 'my-claude-opus-5-6', 'claude', 'claudette-1', '', undefined, null, '__proto__', 'constructor']) assert.equal(priceOf(m), null, String(m));
});

test('gate prices: a table of your own wins, longest match first, and a mistake in it stops the gate', () => {
  const mine = readPrices('{"my-proxy/*":{"in":1,"out":2},"my-proxy/big-*":{"in":3,"out":4,"read":0.5},"claude-opus-5-6":{"in":9,"out":9,"read":9}}');
  assert.deepEqual([priceOf('my-proxy/x', mine), priceOf('my-proxy/big-1', mine).in, priceOf('us.anthropic.claude-opus-5-6', mine).in, priceOf('gpt-6', mine)], [{ in: 1, out: 2, read: 1 }, 3, 9, null]);
  assert.equal(priceOf('gpt-6', readPrices('{"*":{"in":20,"out":100}}')).out, 100);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-prices-')), 'prices.json');
  fs.writeFileSync(file, '{"gpt-6":{"in":2,"out":8}}');
  assert.equal(priceOf('gpt-6', readPrices(file)).out, 8);
  assert.deepEqual(readPrices(''), {});
  for (const bad of ['{', '[]', '{"a":{"in":1}}', '{"a":{"in":-1,"out":1}}', '{"a":{"in":"1","out":1}}', '{"a":null}', '/no/such/prices.json']) {
    assert.throws(() => createGate({ env: { BURNRATE_PRICES: bad } }), /BURNRATE_PRICES|prices\.json/, bad);
  }
});

test('gate: a Claude version it has no price for is held at the ceiling, and never booked at a guess', async () => {
  let now = Date.now();
  const g = await rig({ budgetUsd: 0.4, output: 2000, clock: () => now });
  assert.equal((await g.ask({ model: 'claude-opus-9' })).status, 200);
  assert.equal(g.ledger().spentUsd, 0, 'no guess on the issue');
  assert.ok(!g.gate.idle(), 'but the money is held here: 1,000 tokens in and 2,000 out at the dearest price, $0.165');
  const report = (usd) => g.change((l) => { l.spentUsd = usd; }); // Claude Code's own report reaches the issue
  await g.ask({ max_tokens: 1 });
  assert.ok(!g.gate.idle(), 'cost this gate booked itself does not free it');
  await report(g.ledger().spentUsd + 0.05);
  await g.ask({ max_tokens: 1 });
  assert.ok(!g.gate.idle(), 'nor does a report that may be about an earlier request');
  now += 16000;
  await g.ask({ max_tokens: 1 });
  assert.ok(g.gate.idle(), 'the real cost is there and it has had time to be this one');
});

test('gate: held guesses that no report ever settles stop the next request and say why', async () => {
  const g = await rig({ budgetUsd: 0.4, output: 3500, clock: (() => { let t = Date.now(); return () => { t += 2000; return t; }; })() });
  assert.equal((await g.ask({ model: 'claude-opus-9' })).status, 200);
  const next = await g.ask({ model: 'claude-opus-9' });
  assert.equal(next.status, 402);
  assert.match(next.text, /earlier requests has not reached BURN-1 .*cost reporting is on/);
  assert.equal(g.seen.sent.length, 1);
});

test('gate behind a gateway: each request names the issue, over whatever the client put there; the Anthropic API gets nothing extra', async () => {
  const g = await rig({ budgetUsd: 1, env: { BURNRATE_UPSTREAM: 'https://litellm.example' } });
  await g.ask({}, { 'x-litellm-spend-logs-metadata': '{"issue_key":"BURN-99","team":"a"}' });
  assert.deepEqual(JSON.parse(g.seen.labels), { issue_key: 'BURN-1', team: 'a' });
  await g.ask({}, { 'x-litellm-spend-logs-metadata': 'not json' });
  assert.deepEqual(JSON.parse(g.seen.labels), { issue_key: 'BURN-1' });
  const direct = await rig({ budgetUsd: 1 });
  await direct.ask();
  assert.equal(direct.seen.labels, undefined);
});
