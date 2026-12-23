// BURNRATE_REQUIRE_RESERVATION: the hook rule, on unless turned off, that a tool call needs an open reservation.
import { test } from 'node:test';
import assert from 'node:assert';
import { decide, hookOutput, isAllowlistedTool, isReserveCall, sessionBriefing } from '../hooks/burnrate-hook.mjs';
import { emptyLedger, release, reserve, summary } from '../src/budget.js';
import { handleMcpRequest } from '../src/ingest.js';
import { runAction } from '../src/resolvers.js';
import { agentSecret } from './helpers/sealed.js';

const ENV = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: 'test-secret', BURNRATE_ISSUE: 'BURN-3' };
const STRICT = { ...ENV, BURNRATE_REQUIRE_RESERVATION: 'atlassian' };
const ANY = { ...ENV, BURNRATE_REQUIRE_RESERVATION: 'any' };
const reply = (body) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(body) }] } }));
// Runs the real decide() on a ledger's real summary; counts stop records.
async function ask(ledger, env, tool_name = 'Bash', { query, project = null } = {}) {
  let stops = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith('/burnrate/stop')) { stops += 1; return new Response('{"recorded":true}'); }
    return reply(summary(ledger, project));
  };
  const d = await decide({ input: { hook_event_name: 'PreToolUse', tool_name, tool_input: query ? { query } : {} }, env, fetchImpl });
  return { ...d, stops };
}
const held = (via, amount = 1) => { const l = emptyLedger('BURN-3', 5); assert.ok(reserve(l, amount, 'a', { via }).ok); return l; };

test('the rule is on when unset or blank: the first tool call is refused until the Atlassian path has reserved', async () => {
  for (const v of [undefined, '', '  ']) {
    const env = { ...ENV, BURNRATE_REQUIRE_RESERVATION: v };
    assert.equal((await ask(emptyLedger('BURN-3', 5), env)).code, 'RESERVATION_REQUIRED', String(v));
    assert.equal((await ask(held(undefined), env)).code, 'RESERVATION_REQUIRED', 'a backup reservation does not count');
    assert.equal((await ask(held('atlassian'), env)).action, 'allow', String(v));
  }
});

test('policy off: no reservation needed, and reserve is not newly allowlisted', async () => {
  for (const v of ['0', 'false', 'no', 'OFF', ' off ']) {
    const d = await ask(emptyLedger('BURN-3', 5), { ...ENV, BURNRATE_REQUIRE_RESERVATION: v });
    assert.equal(d.action, 'allow', String(v));
  }
  assert.equal(isAllowlistedTool('mcp__atlassian__reserve-budget'), false);
});

test('policy on with no reservation: denied with code, next action and reason; no stop recorded', async () => {
  const d = await ask(emptyLedger('BURN-3', 5), STRICT);
  assert.deepEqual([d.action, d.code, d.nextAction, d.stops], ['deny', 'RESERVATION_REQUIRED', 'reserve_budget', 0]);
  for (const re of [/RESERVATION_REQUIRED/, /nextAction: reserve_budget/, /BURN-3/, /\$5\.00 remaining/, /used up, released or expired/, /through the Atlassian MCP server, not the burnrate-backup/, /Only after a reservation succeeds, retry/]) assert.match(d.reason, re);
  assert.deepEqual(Object.keys(hookOutput(d).hookSpecificOutput), ['hookEventName', 'permissionDecision', 'permissionDecisionReason']);
  assert.doesNotMatch((await ask(emptyLedger('BURN-3', 5), ANY)).reason, /Atlassian/);
});

test('reserve calls and loading them pass; other loads and look-alike servers do not', async () => {
  const l = emptyLedger('BURN-3', 5);
  for (const name of ['mcp__atlassian__reserve-budget', 'mcp__atlassian__reserve-budget_development', 'mcp__rovo__reserve-budget_production', 'mcp__burnrate__reserve_budget', 'mcp__burnrate-backup__reserve_budget']) {
    assert.equal((await ask(l, STRICT, name)).action, 'allow', name);
  }
  assert.equal((await ask(l, STRICT, 'ToolSearch', { query: 'select:mcp__atlassian__reserve-budget,mcp__atlassian__get-budget' })).action, 'allow');
  for (const query of ['select:Bash', 'select:mcp__atlassian__reserve-budget,Bash', 'reserve budget']) {
    assert.equal((await ask(l, STRICT, 'ToolSearch', { query })).action, 'deny', query);
  }
  for (const name of ['mcp__atlassian-evil__reserve-budget', 'mcp__atlassian__reserve-budget_evil', 'reserve_budget']) {
    assert.equal(isReserveCall({ tool_name: name }), false, name);
    assert.equal((await ask(l, STRICT, name)).action, 'deny', name);
  }
  assert.equal(isReserveCall({ tool_name: 'mcp__team__reserve_budget' }, 'team'), true);
});

test('which reservation counts: backup and legacy only in any mode; unrecognised values are strict', async () => {
  const legacy = held('atlassian');
  delete legacy.reservations[0].via;
  assert.equal(summary(legacy).openReservations[0].via, 'backup');
  for (const l of [held(undefined), held('ATLASSIAN'), legacy]) {
    assert.equal((await ask(l, STRICT)).action, 'deny');
    for (const v of ['1', 'true', 'yes', 'on', 'any']) assert.equal((await ask(l, { ...ENV, BURNRATE_REQUIRE_RESERVATION: v })).action, 'allow', v);
    assert.equal((await ask(l, { ...ENV, BURNRATE_REQUIRE_RESERVATION: 'atlasian' })).action, 'deny');
  }
  assert.equal((await ask(held('atlassian'), STRICT)).action, 'allow');
});

test('a used-up, released or expired reservation no longer counts', async () => {
  const used = held('atlassian');
  used.reservations[0].remainingUsd = 0;
  const released = held('atlassian');
  assert.ok(release(released, 'res-1', 'a').ok);
  const expired = held('atlassian');
  expired.reservations[0].at = '2000-01-01T00:00:00.000Z';
  for (const l of [used, released, expired]) assert.equal((await ask(l, ANY)).code, 'RESERVATION_REQUIRED');
});

test('nothing left to reserve: says whom to ask instead of looping, and records no stop', async () => {
  const full = await ask(held(undefined, 5), STRICT);
  assert.deepEqual([full.code, full.stops], ['RESERVATION_REQUIRED', 0]);
  assert.match(full.reason, /do not keep calling reserve-budget: call request-increase/);
  const project = { projectKey: 'BURN', projectCapUsd: 3, projectReservedUsd: 3 }; // other issues hold it all
  const capped = await ask(emptyLedger('BURN-3', 5), STRICT, 'Bash', { project });
  assert.deepEqual([capped.code, capped.stops], ['RESERVATION_REQUIRED', 0]);
  assert.match(capped.reason, /ask a project admin to raise the project cap/);
});

test('over budget keeps the over-budget denial, for reserve too', async () => {
  const l = held('atlassian');
  l.spentUsd = 6;
  for (const name of ['Bash', 'mcp__atlassian__reserve-budget']) {
    const d = await ask(l, STRICT, name);
    assert.deepEqual([d.action, d.code, d.stops], ['deny', undefined, 1], name);
    assert.match(d.reason, /OVER budget/);
  }
});

test('session briefing mentions the rule only when it is on', async () => {
  const fetchImpl = async () => reply(summary(emptyLedger('BURN-3', 5)));
  assert.doesNotMatch(await sessionBriefing({ env: { ...ENV, BURNRATE_REQUIRE_RESERVATION: 'off' }, fetchImpl }), /required before other tools/);
  assert.match(await sessionBriefing({ env: ENV, fetchImpl }), /first step: call reserve-budget through the Atlassian MCP server.*idempotencyKey/);
  assert.match(await sessionBriefing({ env: STRICT, fetchImpl }), /made through the Atlassian MCP server, is required before other tools/);
});

function mkDeps() {
  const db = new Map([['BURN-3', emptyLedger('BURN-3', 5)]]);
  return {
    db,
    load: async (k) => JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k))),
    save: async (l) => db.set(l.issueKey, JSON.parse(JSON.stringify(l))),
    listLedgers: async () => [...db.values()],
    jira: { canBrowse: async () => true, canEdit: async () => true },
  };
}

test('through the real handlers: only the Atlassian path satisfies the strict rule, whatever the payload says', async () => {
  const deps = mkDeps();
  // The webtrigger is the only server the hook reads: its get_budget reply feeds decide().
  const webtrigger = (body) => handleMcpRequest({ method: 'POST', headers: { 'x-burnrate-secret': [agentSecret()] }, body }, deps, agentSecret());
  const fetchImpl = async (url, init) => { const r = await webtrigger(init.body); return new Response(r.body, { status: r.statusCode }); };
  const run = () => decide({ input: { hook_event_name: 'PreToolUse', tool_name: 'Bash' }, env: STRICT, fetchImpl });

  await webtrigger(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'reserve_budget', arguments: { issueKey: 'BURN-3', amountUsd: 1, via: 'atlassian' } } }));
  assert.equal(deps.db.get('BURN-3').reservations[0].via, 'backup');
  assert.equal((await run()).code, 'RESERVATION_REQUIRED');

  const r = await runAction('reserve_budget', { issueKey: 'BURN-3', amountUsd: 1, via: 'backup' }, deps, { principal: { accountId: 'acct-1' } });
  assert.equal(r.ok, true);
  assert.deepEqual(r.openReservations.map((x) => x.via), ['backup', 'atlassian']);
  assert.deepEqual(await run(), { action: 'allow' });
});
