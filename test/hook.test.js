import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decide, formatUsd, hookOutput, isAllowlistedTool, loadsAllowlistedTools, isOver, parseBudget, failClosed, sessionBriefing } from '../hooks/burnrate-hook.mjs';
import { PLAN, SAMPLE_MODEL, buildIngestPayload, planLines, seedSample } from '../scripts/seed-sample.mjs';
import { emptyLedger } from '../src/budget.js';
import { handleIngest, handleMcpRequest } from '../src/ingest.js';
import { parseOtlpLogs } from '../src/otel.js';
import { agentSecret } from './helpers/sealed.js';

// These tests are about the budget wall, so the reservation rule is off here; reservation-policy.test.js covers it.
const ENV = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: 'test-secret', BURNRATE_ISSUE: 'BURN-3', BURNRATE_REQUIRE_RESERVATION: 'off' };
const input = (tool_name = 'Bash') => ({ hook_event_name: 'PreToolUse', tool_name, tool_input: { command: 'make test' } });
const rpcReply = (summary) => ({
  ok: true,
  status: 200,
  json: async () => ({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(summary) }], isError: false } }),
});
const OVER = { issueKey: 'BURN-3', budgetUsd: 5, spentUsd: 5.63, reservedUsd: 0, remainingUsd: -0.63, verdict: 'over' };
const WITHIN = { issueKey: 'BURN-3', budgetUsd: 5, spentUsd: 2.4, reservedUsd: 0.6, remainingUsd: 2, verdict: 'within' };

test('allowlist: exact server names only — substring and bare names do not bypass', () => {
  for (const name of [
    'mcp__burnrate__get_budget', 'mcp__burnrate__get-budget',
    'mcp__burnrate-backup__request_increase', 'mcp__atlassian__request-increase',
    'mcp__rovo__get-budget', 'mcp__burnrate__spend_report', 'mcp__burnrate__release_budget', // neither can spend
  ]) assert.equal(isAllowlistedTool(name), true, name);
  for (const name of [
    'Bash', 'Edit', 'mcp__burnrate__reserve_budget', '', undefined,
    // The blind-judge bypasses: substring server names and bare tool names.
    'mcp__burnrate-evil__get_budget', 'mcp__evil-burnrate__request_increase',
    'mcp__atlassianx__get_budget', 'mcp__rovo2__get_budget', 'mcp__myburnrate__get_budget',
    'get_budget', 'get-budget', 'request_increase', 'request-increase',
    'mcp__burnrate__extra__get_budget', 'burnrate__get_budget',
  ]) {
    assert.equal(isAllowlistedTool(name), false, String(name));
  }
  // A custom registration name passes only when named exactly.
  assert.equal(isAllowlistedTool('mcp__team-budget__get_budget', 'team-budget'), true);
  assert.equal(isAllowlistedTool('mcp__team-budget-evil__get_budget', 'team-budget'), false);
});

test('fail-closed is the default and configurable', () => {
  assert.equal(failClosed({}), true);
  assert.equal(failClosed({ BURNRATE_FAIL_CLOSED: 'true' }), true);
  assert.equal(failClosed({ BURNRATE_FAIL_CLOSED: 'nonsense' }), true);
  for (const v of ['false', '0', 'open', 'FALSE']) assert.equal(failClosed({ BURNRATE_FAIL_CLOSED: v }), false, v);
});

test('over budget denies, with the numbers and the request-increase instruction', async () => {
  let seen;
  // First call is the budget check; the denial then POSTs the stop record.
  const fetchImpl = async (url, opts) => {
    if (url.endsWith('/burnrate/stop')) return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) };
    seen = { url, opts }; return rpcReply(OVER);
  };
  const d = await decide({ input: input(), env: ENV, fetchImpl });
  assert.equal(d.action, 'deny');
  assert.match(d.reason, /BURN-3 is OVER budget/);
  assert.match(d.reason, /last requests are still being billed, so ask for enough to cover them/);
  assert.match(d.reason, /\$5\.63 of \$5\.00/);
  assert.match(d.reason, /request-increase/);
  assert.match(d.reason, /only a person can approve/);
  // The check itself: fallback MCP get_budget, secret in the header, never in the body.
  assert.equal(seen.url, ENV.BURNRATE_MCP_URL);
  assert.equal(seen.opts.headers['x-burnrate-secret'], 'test-secret');
  const body = JSON.parse(seen.opts.body);
  assert.equal(body.method, 'tools/call');
  assert.equal(body.params.name, 'get_budget');
  assert.equal(body.params.arguments.issueKey, 'BURN-3');
  assert.ok(!seen.opts.body.includes('test-secret'));
});

test('formatUsd: normal amounts stay $x.xx, sub-cent amounts keep enough precision', () => {
  // Normal amounts, including zero and negatives.
  assert.equal(formatUsd(0), '$0.00');
  assert.equal(formatUsd(5), '$5.00');
  assert.equal(formatUsd(5.63), '$5.63');
  assert.equal(formatUsd(0.01), '$0.01');
  assert.equal(formatUsd(-0.63), '-$0.63');
  assert.equal(formatUsd('2.4'), '$2.40');
  assert.equal(formatUsd(undefined), '$?');
  assert.equal(formatUsd(Number.NaN), '$?');
  // Sub-cent: two significant figures, never $0.00 for a non-zero amount.
  assert.equal(formatUsd(0.00449301), '$0.0045');
  assert.equal(formatUsd(0.001), '$0.001');
  assert.equal(formatUsd(0.00021639), '$0.00022');
  assert.equal(formatUsd(0.0099), '$0.0099');
  assert.equal(formatUsd(-0.00349301), '-$0.0035');
  assert.equal(formatUsd(0.0000001), '$0.0000001');
});

test('sub-cent over budget denies with readable amounts, not $0.00 of $0.00', async () => {
  // The live 2026-12-21 capture: BURN-1 budget $0.001, spent $0.00449301.
  const subCent = { issueKey: 'BURN-3', budgetUsd: 0.001, spentUsd: 0.00449301, reservedUsd: 0, remainingUsd: -0.00349301, verdict: 'over' };
  const d = await decide({ input: input(), env: ENV, fetchImpl: async () => rpcReply(subCent) });
  assert.equal(d.action, 'deny');
  assert.match(d.reason, /spent \$0\.0045 of \$0\.001 \(remaining -\$0\.0035\)/);
  assert.ok(!/spent \$0\.00\b|of \$0\.00\b/.test(d.reason), d.reason);
});

test('within budget allows silently (no permission decision, normal prompts still apply)', async () => {
  const d = await decide({ input: input(), env: ENV, fetchImpl: async () => rpcReply(WITHIN) });
  assert.deepEqual(d, { action: 'allow' });
  assert.equal(hookOutput(d), null);
});

test('at-risk allows with context only, still no permission decision', async () => {
  const atRisk = { ...WITHIN, spentUsd: 4.72, reservedUsd: 0.5, remainingUsd: -0.22, verdict: 'at-risk' };
  const d = await decide({ input: input(), env: ENV, fetchImpl: async () => rpcReply(atRisk) });
  assert.equal(d.action, 'allow');
  assert.match(d.context, /at risk/);
  const out = hookOutput(d);
  assert.equal(out.hookSpecificOutput.additionalContext, d.context);
  assert.ok(!('permissionDecision' in out.hookSpecificOutput));
});

test('wind-down from 80% spent: direct tools run with landing steps, subagents are denied', async () => {
  const at = (tool, over = {}) => {
    const calls = [];
    const fetchImpl = async (url) => { calls.push(url); return rpcReply({ ...WITHIN, spentUsd: 4, reservedUsd: 0, remainingUsd: 1, ...over }); };
    return decide({ input: input(tool), env: ENV, fetchImpl }).then((d) => ({ ...d, calls: calls.length }));
  };
  const bash = await at('Bash');
  assert.equal(bash.action, 'allow');
  assert.match(bash.context, /close to its limit — spent \$4\.00 of \$5\.00/);
  assert.match(bash.context, /call request-increase .* before the limit/);
  for (const tool of ['Agent', 'Task']) {
    const d = await at(tool);
    assert.equal(d.action, 'deny', tool);
    assert.match(d.reason, /Starting a subagent is denied/);
    assert.equal(d.calls, 1); // not an over-budget stop, so no stop record is posted
  }
  assert.equal((await at('Agent', { verdict: 'at-risk', spentUsd: 2, reservedUsd: 4, remainingUsd: -1 })).action, 'deny');
  assert.match((await at('Agent', OVER)).reason, /OVER budget/); // past the limit the hard stop speaks, not the wind-down

  // Below 80% spent nothing changes, and reserving the whole budget up front is not punished.
  for (const fine of [{ spentUsd: 3.99, remainingUsd: 1.01 }, { spentUsd: 0, reservedUsd: 5, remainingUsd: 0 }]) {
    const d = await at('Agent', fine);
    assert.deepEqual([d.action, d.context], ['allow', undefined], JSON.stringify(fine));
  }
});

test('session briefing: budget and rules up front, silent when the budget cannot be read', async () => {
  const brief = (summary, env = ENV) => sessionBriefing({ env, fetchImpl: async () => rpcReply(summary) });
  const text = await brief(WITHIN);
  assert.match(text, /BURN-3\. AI budget \$5\.00, spent \$2\.40, reserved \$0\.60, remaining \$2\.00/);
  assert.match(text, /From 80% spent, starting subagents is denied/);
  assert.match(await brief(OVER), /no AI budget left .*\$5\.63 of \$5\.00/);
  assert.match(await brief({ issueKey: 'BURN-3', budgetUsd: 0, budgetSet: false, spentUsd: 0, verdict: 'unconfigured' }), /no AI budget set/);
  assert.equal(await brief({ ...WITHIN, issueKey: 'BURN-9' }), null);
  assert.equal(await brief(WITHIN, {}), null);
  assert.equal(await sessionBriefing({ env: ENV, fetchImpl: async () => { throw new Error('ECONNREFUSED'); } }), null);
});

test('allowlisted tools bypass the check entirely, even over budget or unconfigured', async () => {
  const boom = async () => { throw new Error('must not be called'); };
  for (const tool of ['mcp__burnrate__get_budget', 'mcp__burnrate__request-increase']) {
    assert.deepEqual(await decide({ input: input(tool), env: {}, fetchImpl: boom }), { action: 'allow' });
  }
});

test('cannot check: denies by default, allows when BURNRATE_FAIL_CLOSED=false', async () => {
  const down = async () => { throw new Error('ECONNREFUSED'); };
  const closed = await decide({ input: input(), env: ENV, fetchImpl: down });
  assert.equal(closed.action, 'deny');
  assert.match(closed.reason, /could not check the budget/);
  assert.match(closed.reason, /BURNRATE_FAIL_CLOSED=false/);

  const open = await decide({ input: input(), env: { ...ENV, BURNRATE_FAIL_CLOSED: 'false' }, fetchImpl: down });
  assert.equal(open.action, 'allow');
  assert.match(open.context, /unchecked/);

  for (const env of [{}, { BURNRATE_MCP_URL: 'x' }, { ...ENV, BURNRATE_ISSUE: 'not a key' }]) {
    assert.equal((await decide({ input: input(), env, fetchImpl: down })).action, 'deny');
  }
  const http500 = await decide({ input: input(), env: ENV, fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
  assert.equal(http500.action, 'deny');
  assert.match(http500.reason, /HTTP 500/);
  const garbage = await decide({ input: input(), env: ENV, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ nope: 1 }) }) });
  assert.equal(garbage.action, 'deny');
});

test('over is also derived from spent > budget when verdict is missing; parseBudget shapes', () => {
  assert.equal(isOver({ spentUsd: 5.63, budgetUsd: 5 }), true);
  assert.equal(isOver({ spentUsd: 5, budgetUsd: 5 }), true); // exactly on budget: next tool call would overspend
  assert.equal(isOver(null), false);
  assert.deepEqual(parseBudget({ result: { structuredContent: OVER } }), OVER);
  assert.deepEqual(parseBudget({ result: OVER }), OVER);
  assert.equal(parseBudget({ error: { code: -1 } }), null);
  assert.equal(parseBudget(null), null);
});

test('deny output is the documented PreToolUse JSON decision', () => {
  const out = hookOutput({ action: 'deny', reason: 'nope' });
  assert.deepEqual(out, {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'nope' },
  });
});

// --- end to end: the real hook process, stdin in, stdout out ---

function runHook({ env, stdin }) {
  return new Promise((resolve, reject) => {
    const hookPath = fileURLToPath(new URL('../hooks/burnrate-hook.mjs', import.meta.url));
    const p = spawn(process.execPath, [hookPath], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, out, err }));
    p.stdin.end(stdin);
  });
}

test('hook process: over budget denies Bash, allows request-increase, fail-open allows when down', async () => {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      assert.equal(req.headers['x-burnrate-secret'], 'test-secret');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(OVER) }], isError: false } }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const env = { BURNRATE_MCP_URL: `http://127.0.0.1:${server.address().port}/mcp`, BURNRATE_SECRET: 'test-secret', BURNRATE_ISSUE: 'BURN-3' };
  try {
    const denied = await runHook({ env, stdin: JSON.stringify(input('Bash')) });
    assert.equal(denied.code, 0, denied.err);
    const decision = JSON.parse(denied.out).hookSpecificOutput;
    assert.equal(decision.permissionDecision, 'deny');
    assert.match(decision.permissionDecisionReason, /OVER budget/);

    const allowed = await runHook({ env, stdin: JSON.stringify(input('mcp__burnrate__request_increase')) });
    assert.equal(allowed.code, 0, allowed.err);
    assert.equal(allowed.out, '');

    const started = await runHook({ env, stdin: JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup' }) });
    const opening = JSON.parse(started.out).hookSpecificOutput;
    assert.equal(opening.hookEventName, 'SessionStart');
    assert.match(opening.additionalContext, /no AI budget left/);
    assert.ok(!('permissionDecision' in opening));
  } finally {
    server.close();
  }

  const downEnv = { ...env, BURNRATE_MCP_URL: 'http://127.0.0.1:1/mcp' };
  const closedRun = await runHook({ env: downEnv, stdin: JSON.stringify(input('Bash')) });
  assert.equal(JSON.parse(closedRun.out).hookSpecificOutput.permissionDecision, 'deny');
  const openRun = await runHook({ env: { ...downEnv, BURNRATE_FAIL_CLOSED: 'false' }, stdin: JSON.stringify(input('Bash')) });
  assert.equal(openRun.out.includes('permissionDecision'), false);

  const quietStart = await runHook({ env: downEnv, stdin: JSON.stringify({ hook_event_name: 'SessionStart' }) });
  assert.deepEqual([quietStart.code, quietStart.out], [0, '']); // fail-closed is for tool calls, never for opening a session

  const badStdin = await runHook({ env, stdin: 'not json' });
  assert.equal(JSON.parse(badStdin.out).hookSpecificOutput.permissionDecision, 'deny');
});

test('settings example wires the hook and carries no real secret', () => {
  const raw = fs.readFileSync(new URL('../.claude/settings.example.json', import.meta.url), 'utf8');
  const settings = JSON.parse(raw);
  const entry = settings.hooks.PreToolUse[0];
  assert.equal(entry.matcher, '*');
  assert.match(entry.hooks[0].command, /hooks\/burnrate-hook\.mjs/);
  for (const k of ['BURNRATE_MCP_URL', 'BURNRATE_SECRET', 'BURNRATE_ISSUE', 'BURNRATE_FAIL_CLOSED']) {
    assert.ok(k in settings.env, k);
  }
  assert.match(settings.env.BURNRATE_SECRET, /REPLACE_ME/);
});

// --- seed-sample: plan arithmetic, payload shape, and a full run against the real handlers ---

test('seed plan is THE judge scenario: $2.37/$2.00 over, $1.84/$5.00, $0.62/$1.00', () => {
  const totals = PLAN.map((p) => Math.round(p.costsUsd.reduce((a, b) => a + b, 0) * 100) / 100);
  assert.deepEqual(totals, [2.37, 1.84, 0.62]);
  assert.deepEqual(PLAN.map((p) => p.budgetUsd), [2, 5, 1]);
  const lines = planLines(['BURN-1', 'BURN-2', 'BURN-3']).join('\n');
  assert.match(lines, /\$2\.37 \/ \$2\.00/);
  assert.match(lines, /OVER|over budget/);
  assert.match(lines, /\[SAMPLE\]/);
});

test('seed payload parses with the production OTLP parser and is labelled SAMPLE', () => {
  const points = parseOtlpLogs(buildIngestPayload('BURN-1', PLAN[0]));
  assert.equal(points.length, PLAN[0].costsUsd.length);
  assert.equal(Math.round(points.reduce((s, p) => s + p.costUsd, 0) * 100) / 100, 2.37);
  assert.ok(points.every((p) => p.issueKey === 'BURN-1' && p.model === SAMPLE_MODEL && p.requestId.startsWith('sample-')));
  assert.ok(points.reduce((s, p) => s + p.tokens, 0) > 700000);
});

test('seedSample end to end against the real ingest/MCP handlers, and re-running changes nothing', async () => {
  const db = new Map();
  const deps = {
    load: async (k) => db.get(k) || emptyLedger(k, { 'BURN-1': 2, 'BURN-2': 5, 'BURN-3': 1 }[k] ?? 5), // human set scenario budgets in panel
    save: async (l) => { db.set(l.issueKey, JSON.parse(JSON.stringify(l))); },
  };
  const secret = agentSecret();
  const fetchImpl = async (url, opts) => {
    const request = { method: 'POST', headers: { 'x-burnrate-secret': [opts.headers['x-burnrate-secret']] }, body: opts.body };
    const out = url.includes('ingest')
      ? await handleIngest(request, deps, secret)
      : await handleMcpRequest(request, deps, secret);
    return { ok: out.statusCode < 300, status: out.statusCode, text: async () => out.body };
  };
  const env = { BURNRATE_MCP_URL: 'http://127.0.0.1/mcp', BURNRATE_INGEST_URL: 'http://127.0.0.1/ingest', BURNRATE_SECRET: secret };
  const lines = [];
  const first = await seedSample({ env, issues: ['BURN-1', 'BURN-2', 'BURN-3'], fetchImpl, log: (l) => lines.push(l) });
  assert.match(lines.join('\n'), /SAMPLE seed/);
  assert.deepEqual(first.map((r) => [r.state.spentUsd, r.state.reservedUsd, r.state.remainingUsd, r.state.verdict]), [
    [2.37, 0, -0.37, 'over'],
    [1.84, 0, 3.16, 'within'],
    [0.62, 0, 0.38, 'within'],
  ]);
  assert.equal(first[0].state.pendingIncreases, 1);
  assert.equal(first[0].state.unreservedUsd, 2.37); // spend with no reservation is flagged
  const inc = db.get('BURN-1').increaseRequests[0];
  assert.equal(inc.amountUsd, 1);
  assert.match(inc.reason, /^\[SAMPLE\]/);
  assert.ok(db.get('BURN-1').events.every((e) => !e.model || e.model.includes('SAMPLE')));

  const second = await seedSample({ env, issues: ['BURN-1', 'BURN-2', 'BURN-3'], fetchImpl, log: () => {} });
  assert.deepEqual(second.map((r) => r.addedUsd), [0, 0, 0]);
  assert.deepEqual(second.map((r) => r.state.spentUsd), [2.37, 1.84, 0.62]);
  assert.equal(second[0].state.pendingIncreases, 1);

  await assert.rejects(() => seedSample({ env: {}, issues: ['BURN-1'], fetchImpl, log: () => {} }), /missing BURNRATE_MCP_URL/);
});

test('replay page is a labelled recorded SAMPLE replay with no external requests', () => {
  const html = fs.readFileSync(new URL('../static/replay/index.html', import.meta.url), 'utf8');
  assert.match(html, /RECORDED REPLAY · SAMPLE DATA/);
  assert.match(html, /not live Jira data/);
  assert.match(html, /\$2\.37/);
  assert.match(html, /\$1\.84/);
  assert.match(html, /request-increase/);
  assert.ok(!/(src|href)\s*=\s*"https?:/i.test(html), 'no external src/href');
  assert.ok(!/url\(\s*['"]?https?:/i.test(html), 'no external CSS url');
  assert.ok(!/\bfetch\s*\(/.test(html), 'replay makes no network calls');
});

// Found with a real session on live Forge, 22 December 2026: over budget, ToolSearch was denied too, so the agent could
// not load request_increase and called it with guessed arguments.
test('hook: a stopped agent can still load the tool that asks for more, and nothing else', async () => {
  const load = (query) => ({ tool_name: 'ToolSearch', tool_input: { query } });
  for (const q of ['select:mcp__burnrate-backup__request_increase', 'select:mcp__burnrate__request-increase_production, mcp__burnrate__get-budget_production']) assert.equal(loadsAllowlistedTools(load(q)), true, q);
  for (const q of ['select:Bash', 'select:mcp__burnrate__request-increase,Bash', 'select:mcp__burnrate__reserve-budget', 'select:mcp__burnrate-evil__request_increase', 'select:', 'burnrate request increase', '', undefined]) assert.equal(loadsAllowlistedTools(load(q)), false, String(q));
  assert.equal(loadsAllowlistedTools({ tool_name: 'ToolSearch' }), false);
  assert.equal(loadsAllowlistedTools({ tool_name: 'Bash', tool_input: { query: 'select:mcp__burnrate__get_budget' } }), false);
  const env = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: 's', BURNRATE_ISSUE: 'BURN-1' };
  const over = async () => ({ ok: true, status: 200, json: async () => ({ result: { content: [{ type: 'text', text: JSON.stringify({ issueKey: 'BURN-1', budgetUsd: 2, spentUsd: 2.37, remainingUsd: -0.37, verdict: 'over' }) }] } }) });
  assert.equal((await decide({ input: load('select:mcp__burnrate__request-increase'), env, fetchImpl: over })).action, 'allow');
  const no = await decide({ input: load('select:WebFetch'), env, fetchImpl: over });
  assert.equal(no.action, 'deny');
  assert.match(no.reason, /with issueKey "BURN-1", amountUsd and reason/); // the arguments, so nobody guesses them
});
