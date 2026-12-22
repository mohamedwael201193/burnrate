// The reservation rule as a new install meets it: the hook's PostToolUse ticket redemption, and the whole setup path.
import { test } from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { decide, redeem, sessionTag } from '../hooks/burnrate-hook.mjs';
import { GATE_URL, HOOK_URL, fromShell, parseArgs, setup } from '../hooks/burnrate-setup.mjs';
import { emptyLedger, normalizeLedger, setBudget, summary } from '../src/budget.js';
import { handleIngest, handleMcpRequest } from '../src/ingest.js';
import { runAction, validate } from '../src/resolvers.js';
import { normalizeSettings } from '../src/settings.js';
import { createTransact } from '../src/transact.js';

const ENV = { BURNRATE_MCP_URL: 'https://example.invalid/mcp/', BURNRATE_SECRET: 'test-secret', BURNRATE_ISSUE: 'BURN-3' };
const TICKET = `brt.BURN-3.res-1.${'a1_-'.repeat(10)}xyz`;
const RESERVED = { ok: true, reservationId: 'res-1', ticket: TICKET };
const after = (tool_response, over = {}) => ({ hook_event_name: 'PostToolUse', tool_name: 'mcp__atlassian__reserve-budget', session_id: 'sess-1', tool_response, ...over });
const server = (status, body) => {
  const calls = [];
  return { calls, fetchImpl: async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }); } };
};

test('redeem: posts issue, ticket, session and actor to the ticket path, whatever shape the reply has, and says nothing', async () => {
  const text = JSON.stringify(RESERVED);
  for (const reply of [text, [{ type: 'text', text }], { content: [{ type: 'text', text }] }, { structuredContent: RESERVED }, RESERVED]) {
    const s = server(200, { ok: true });
    assert.equal(await redeem({ input: after(reply), env: { ...ENV, BURNRATE_ACTOR: '712020:me' }, fetchImpl: s.fetchImpl }), null);
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].url, 'https://example.invalid/mcp/burnrate/ticket');
    assert.equal(s.calls[0].init.headers['x-burnrate-secret'], 'test-secret');
    assert.deepEqual(JSON.parse(s.calls[0].init.body), { issueKey: 'BURN-3', ticket: TICKET, sessionId: 'sess-1', actor: '712020:me' });
  }
  const s = server(200, { ok: true });
  await redeem({ input: after(RESERVED), env: ENV, fetchImpl: s.fetchImpl });
  assert.ok(!('actor' in JSON.parse(s.calls[0].init.body)), 'no actor is sent unless one is set');
});

test('redeem: every failure tells the agent what to do, never shows the ticket and never throws', async () => {
  const cases = [
    [server(403, { ok: false, code: 'TICKET_FORGED', reason: `${TICKET} does not match` }).fetchImpl, /TICKET_FORGED.*new idempotencyKey/],
    [server(403, { ok: false, code: 'TICKET_WRONG_ACTOR', reason: 'Another account.' }).fetchImpl, /TICKET_WRONG_ACTOR.*BURNRATE_ACTOR/],
    [server(503, { error: 'ledger unavailable' }).fetchImpl, /TICKET_NOT_REDEEMED.*ledger unavailable.*same idempotencyKey/],
    [async () => { throw new Error(`refused to send ${TICKET}`); }, /TICKET_NOT_REDEEMED.*could not be sent.*same idempotencyKey/],
  ];
  for (const [fetchImpl, re] of cases) {
    const said = await redeem({ input: after(RESERVED), env: ENV, fetchImpl });
    assert.match(said, re);
    assert.ok(!said.includes(TICKET) && !said.includes(TICKET.slice(-43)), said);
  }
  const none = server(200, { ok: true });
  const say = (input, env = ENV) => redeem({ input, env, fetchImpl: none.fetchImpl });
  assert.match(await say(after(RESERVED), { ...ENV, BURNRATE_ISSUE: 'BURN-4' }), /TICKET_WRONG_ISSUE.*res-1 is on BURN-3/);
  assert.match(await say(after(RESERVED), { BURNRATE_ISSUE: 'BURN-3' }), /TICKET_NOT_REDEEMED.*BURNRATE_MCP_URL is not set/);
  assert.match(await say(after('{"ok":true,"reservationId":"res-1"}')), /NO_TICKET.*Atlassian MCP server/);
  assert.equal(await say(after('{"ok":true,"reservationId":"res-1"}'), { ...ENV, BURNRATE_REQUIRE_RESERVATION: 'off' }), null);
  assert.equal(await say(after('{"ok":true,"reservationId":"res-1","ticketRedeemed":true}')), null);
  assert.equal(await say(after('Error: only $0.00 is unreserved')), null, 'a refusal explains itself');
  assert.equal(await say(after(RESERVED, { tool_name: 'ToolSearch', tool_input: { query: 'select:mcp__atlassian__reserve-budget' } })), null);
  assert.equal(await say(after(RESERVED, { tool_name: 'mcp__evil__reserve-budget' })), null, 'only a Burnrate server is read');
  assert.equal(none.calls.length, 0, 'none of these sends anything');
});

test('site requires tickets: a local off is ignored, and only a reservation bound to this session counts', async () => {
  const budget = (open) => ({ issueKey: 'BURN-3', budgetUsd: 5, budgetSet: true, spentUsd: 0, reservedUsd: 1, remainingUsd: 4, verdict: 'within', ticketsRequired: true, openReservations: open });
  const bound = { via: 'atlassian', remainingUsd: 1, ticket: true, session: sessionTag('sess-1') };
  const run = async (open, v) => decide({
    input: { hook_event_name: 'PreToolUse', tool_name: 'Bash', session_id: 'sess-1' }, env: { ...ENV, BURNRATE_REQUIRE_RESERVATION: v },
    fetchImpl: server(200, { result: { content: [{ type: 'text', text: JSON.stringify(budget(open)) }] } }).fetchImpl,
  });
  for (const v of ['off', '0', 'any', undefined]) {
    assert.equal((await run([], v)).code, 'RESERVATION_REQUIRED', String(v));
    assert.equal((await run([{ ...bound, session: sessionTag('other') }], v)).code, 'TICKET_REQUIRED', String(v));
    assert.equal((await run([{ ...bound, via: 'backup', ticket: false, session: null }], v)).action, 'deny', String(v));
    assert.equal((await run([bound], v)).action, 'allow', String(v));
  }
});

// Production handlers behind a real local server, the files setup() writes, and the installed hook as Claude Code runs it.
test('a new install, end to end: setup, denied, reserve, redeem, allowed, cost accepted, Done', async (t) => {
  const db = new Map();
  const load = async (k) => normalizeLedger(db.has(k) ? structuredClone(db.get(k)) : null, k);
  const save = async (l) => { db.set(l.issueKey, structuredClone(l)); };
  const deps = {
    load, save, transact: createTransact({ load, save }), listLedgers: async () => [...db.values()],
    getSettings: async () => normalizeSettings({ tickets: 'required' }), // what installing writes (src/index.js)
    jira: { canBrowse: async () => true, canEdit: async () => true, comment: async () => true },
  };
  const secret = 'install-secret';
  const web = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const [, root, userPath = ''] = /^\/(\w+)\/?(.*)$/.exec(req.url);
      const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, [v]]));
      const out = await (root === 'ingest' ? handleIngest : handleMcpRequest)({ method: req.method, headers, body: Buffer.concat(chunks).toString(), userPath, queryParameters: {} }, deps, secret);
      res.writeHead(out.statusCode);
      res.end(out.body);
    });
  });
  await new Promise((r) => { web.listen(0, '127.0.0.1', r); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-e2e-'));
  t.after(() => { web.close(); web.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${web.address().port}`;
  const ledger = emptyLedger('BURN-9');
  setBudget(ledger, 2, 'a-person');
  await save(ledger);

  const source = (name) => fs.readFileSync(new URL(`../hooks/${name}`, import.meta.url), 'utf8');
  const lines = [];
  const code = await setup(parseArgs(['--issue', 'BURN-9', '--mcp', `${base}/mcp`, '--ingest', `${base}/ingest`, '--actor', 'acct-agent']), {
    dir, env: {}, ask: async () => secret, run: () => ({ error: new Error('no claude here') }), say: (x) => lines.push(x),
    fetchImpl: async (url, init) => (url === HOOK_URL ? new Response(source('burnrate-hook.mjs')) : url === GATE_URL ? new Response(source('burnrate-gate.mjs')) : fetch(url, init)),
  });
  assert.equal(code, 0, lines.join('\n'));
  assert.ok(lines.some((l) => /^RULE ON {3}a site admin requires spend tickets/.test(l)), lines.join('\n'));

  const env = fromShell(fs.readFileSync(path.join(dir, '.claude/burnrate.env'), 'utf8'));
  const { hooks } = JSON.parse(fs.readFileSync(path.join(dir, '.claude/settings.local.json'), 'utf8'));
  // Runs the command the settings file wires to this event, the way Claude Code does: a shell, JSON on stdin.
  const hook = (event, input) => new Promise((resolve, reject) => {
    const entry = hooks[event].find((e) => !e.matcher || e.matcher === '*' || new RegExp(e.matcher).test(input.tool_name));
    const p = spawn('sh', ['-c', entry.hooks[0].command], { env: { PATH: `${path.dirname(process.execPath)}:${process.env.PATH}`, CLAUDE_PROJECT_DIR: dir, ...env }, stdio: ['pipe', 'pipe', 'inherit'], timeout: 20000 });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', reject);
    p.on('close', () => resolve(out.trim()));
    p.stdin.end(JSON.stringify({ hook_event_name: event, session_id: 'e2e-session', ...input }));
  });
  const bash = () => hook('PreToolUse', { tool_name: 'Bash' });

  assert.match(await bash(), /"permissionDecision":"deny".*RESERVATION_REQUIRED/);
  assert.equal(await hook('PreToolUse', { tool_name: 'mcp__burnrate__reserve-budget' }), '', 'the way out stays open');
  const reserved = await runAction('reserve_budget', { issueKey: 'BURN-9', amountUsd: 1, idempotencyKey: 'e2e' }, deps, { principal: { accountId: 'acct-agent' } });
  assert.ok(reserved.ticket, reserved.reason);
  assert.equal(await hook('PostToolUse', { tool_name: 'mcp__burnrate__reserve-budget', tool_response: [{ type: 'text', text: JSON.stringify(reserved) }] }), '');
  assert.equal(db.get('BURN-9').reservations[0].session, sessionTag('e2e-session'));
  assert.equal(await bash(), '', 'the same call now runs');

  const attr = (key, value) => ({ key, value: typeof value === 'number' ? { doubleValue: value } : { stringValue: value } });
  const [header, value] = env.OTEL_EXPORTER_OTLP_HEADERS.split('=');
  const sent = await fetch(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT, {
    method: 'POST', headers: { [header]: value },
    body: JSON.stringify({ resourceLogs: [{ resource: { attributes: [attr(...env.OTEL_RESOURCE_ATTRIBUTES.split('='))] }, scopeLogs: [{ logRecords: [{ body: { stringValue: 'claude_code.api_request' },
      attributes: [attr('session.id', 'e2e-session'), attr('request_id', 'req-1'), attr('cost_usd', 0.4)] }] }] }] }),
  });
  assert.equal(sent.status, 200);
  const s = summary(await load('BURN-9'));
  assert.deepEqual([s.spentUsd, s.heldUsd], [0.4, 0]);
  assert.deepEqual(await validate({ issue: { key: 'BURN-9' } }, deps), { result: true });
});
