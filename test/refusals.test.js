// Refusals an agent can branch on: a stable code + nextAction beside the prose, the same
// payload as text and structuredContent, and tool annotations that match what the tools do.
import { test } from 'node:test';
import assert from 'node:assert';
import { REFUSALS, MAX_RESERVATIONS, applyPoints, emptyLedger, release, requestIncrease, reserve } from '../src/budget.js';
import { TOOLS, callTool } from '../src/mcp.js';
import { runAction } from '../src/resolvers.js';

const spend = (l, costUsd) => applyPoints(l, [{ source: 'logs', sessionId: 's', requestId: `r-${costUsd}`, costUsd, tokens: 1 }]);
const memory = (l) => ({ load: async () => l, save: async () => {} });

test('every refused agent call names a code and a next action', () => {
  const l = emptyLedger('BURN-1', 5);
  const expect = (out, code) => {
    assert.deepEqual([out.ok, out.code, out.nextAction], [false, code, REFUSALS[code]], code);
    assert.ok(out.reason && out.nextAction, code);
    assert.equal(out.issueKey, 'BURN-1'); // the budget numbers still travel with the refusal
  };
  expect(reserve(emptyLedger('BURN-1'), 1), 'BUDGET_NOT_SET');
  expect(reserve(l, 0), 'INVALID_AMOUNT');
  expect(reserve(l, 6), 'INSUFFICIENT_REMAINING');
  expect(reserve(l, 1, 'agent', { project: { projectCapUsd: 10, projectOtherSpentUsd: 9.5 } }), 'PROJECT_CAP');
  expect(release(l, 'res-99'), 'RESERVATION_NOT_OPEN');
  const mine = reserve(l, 1, 'acct-a');
  expect(release(l, mine.reservationId, 'acct-b'), 'NOT_RESERVATION_OWNER');
  expect(requestIncrease(l, -1), 'INVALID_AMOUNT');
  expect(requestIncrease(l, 1001), 'INCREASE_TOO_LARGE');
  for (const n of [1, 2, 3]) assert.equal(requestIncrease(l, n).ok, true);
  expect(requestIncrease(l, 4), 'TOO_MANY_PENDING');

  const full = emptyLedger('BURN-1', 5);
  for (let i = 0; i < MAX_RESERVATIONS; i += 1) assert.equal(reserve(full, 0.01).ok, true);
  expect(reserve(full, 0.01), 'TOO_MANY_RESERVATIONS');

  const over = emptyLedger('BURN-1', 2);
  spend(over, 2.37);
  expect(reserve(over, 0.5), 'OVER_BUDGET'); // not the same news as "that amount does not fit"
});

test('MCP reply: structuredContent equals the text payload, refusals stay isError', async () => {
  const l = emptyLedger('BURN-1', 2);
  spend(l, 2.37);
  const refused = await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 0.5 }, memory(l), 'mcp-agent', { projectKey: 'BURN' });
  assert.equal(refused.isError, true);
  assert.deepEqual(refused.structuredContent, JSON.parse(refused.content[0].text));
  assert.deepEqual([refused.structuredContent.code, refused.structuredContent.nextAction], ['OVER_BUDGET', 'request_increase']);

  const read = await callTool('get_budget', { issueKey: 'BURN-1' }, memory(l), 'mcp-agent', { projectKey: 'BURN' });
  assert.equal(read.isError, false);
  assert.deepEqual(read.structuredContent, JSON.parse(read.content[0].text));
  assert.ok(!('code' in read.structuredContent)); // reading an over-budget issue is not a refusal

  assert.equal((await callTool('get_budget', { issueKey: 'nope' }, memory(l), 'mcp-agent', { projectKey: 'BURN' })).structuredContent.code, 'INVALID_ISSUE_KEY');
  const noCap = { ...memory(l), getProjectCap: async () => 5, listLedgers: async () => { throw new Error('KVS down'); } };
  const unreadable = (await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 0.5 }, noCap, 'mcp-agent', { projectKey: 'BURN' })).structuredContent;
  assert.deepEqual([unreadable.code, unreadable.nextAction], ['PROJECT_CAP_UNREADABLE', 'retry']);
});

test('the rovo:mcp and Rovo agent path returns the same code', async () => {
  const l = emptyLedger('BURN-1', 1);
  const deps = { ...memory(l), jira: { canBrowse: async () => true, canEdit: async () => true } };
  const out = await runAction('reserve_budget', { issueKey: 'BURN-1', amountUsd: 5 }, deps, 'acct-agent');
  assert.deepEqual([out.ok, out.code, out.nextAction], [false, 'INSUFFICIENT_REMAINING', 'request_increase']);
});

test('tool annotations: titled, closed-world, only the three reads are read-only', () => {
  for (const t of TOOLS) {
    assert.ok(t.title, t.name);
    assert.equal(t.annotations.openWorldHint, false, t.name);
  }
  assert.deepEqual(TOOLS.filter((t) => t.annotations.readOnlyHint).map((t) => t.name).sort(), ['get_budget', 'reconcile_status', 'spend_report']);
  assert.equal(TOOLS.find((t) => t.name === 'release_budget').annotations.idempotentHint, true);
  assert.equal(TOOLS.find((t) => t.name === 'reserve_budget').annotations.idempotentHint, false); // each call holds more money
});
