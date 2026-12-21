// Regression tests for the blind-judge findings (BLIND-A/B/C, 2026-12-21):
// hook allowlist substring bypass, forecast nonsense on tiny bursts, dedupe
// window + session-source double counts, sample labelling, gateLastSeenAt.
import { test } from 'node:test';
import assert from 'node:assert';
import { emptyLedger, applyPoints, summary, forecast, normalizeLedger, MAX_REQ } from '../src/budget.js';
import { validate } from '../src/resolvers.js';
import { decide, isAllowlistedTool } from '../hooks/burnrate-hook.mjs';

const logPt = (id, costUsd = 1, sessionId = 's1', model = 'claude-haiku-5-5') =>
  ({ source: 'logs', sessionId, requestId: id, costUsd, tokens: 10, model });

test('hook: mcp__burnrate-evil__get_budget is checked, not allowlisted (blind probe)', async () => {
  assert.equal(isAllowlistedTool('mcp__burnrate-evil__get_budget'), false);
  assert.equal(isAllowlistedTool('get_budget'), false);
  // Over budget, the evil-named tool must be denied like Bash.
  const over = { issueKey: 'BURN-3', budgetUsd: 5, spentUsd: 5.63, reservedUsd: 0, remainingUsd: -0.63, verdict: 'over' };
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ result: { content: [{ type: 'text', text: JSON.stringify(over) }] } }) });
  const env = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: 'x', BURNRATE_ISSUE: 'BURN-3' };
  for (const tool of ['mcp__burnrate-evil__get_budget', 'get_budget', 'mcp__atlassianx__request_increase']) {
    const d = await decide({ input: { hook_event_name: 'PreToolUse', tool_name: tool }, env, fetchImpl });
    assert.equal(d.action, 'deny', tool);
  }
  // The real names still pass unchecked.
  for (const tool of ['mcp__burnrate__get_budget', 'mcp__burnrate-backup__request_increase']) {
    const d = await decide({ input: { hook_event_name: 'PreToolUse', tool_name: tool }, env, fetchImpl: async () => { throw new Error('must not be called'); } });
    assert.equal(d.action, 'allow', tool);
  }
});

test('forecast: tiny burst is suppressed, never "runs out in about 0 days"', () => {
  const l = emptyLedger('BURN-1', 0.033);
  // Fractions of a cent in one minute — the harness screen the judges saw.
  applyPoints(l, [logPt('r1', 0.004, 's', 'm')], '2026-01-01T00:00:00Z');
  applyPoints(l, [logPt('r2', 0.0048, 's', 'm')], '2026-01-01T00:01:00Z');
  const fc = forecast(l, '2026-01-01T00:02:00Z');
  assert.equal(fc.burnRateUsdPerDay, null);
  assert.equal(fc.daysToExhaustion, null);
  assert.equal(fc.projectedExhaustionAt, null);
  assert.equal(fc.suppressed, 'insufficient-data');
  assert.equal(fc.basedOnEvents, 2);
  // Even many events inside one day do not make a daily rate.
  const burst = emptyLedger('BURN-2', 2);
  for (let i = 0; i < 10; i++) applyPoints(burst, [logPt(`b${i}`, 0.2)], `2026-01-01T0${i}:00:00Z`);
  assert.equal(forecast(burst, '2026-01-01T12:00:00Z').suppressed, 'insufficient-data');
  // A real record (3+ events, 1+ day, real money) still forecasts.
  const real = emptyLedger('BURN-3', 10);
  applyPoints(real, [logPt('a', 1)], '2026-01-01T00:00:00Z');
  applyPoints(real, [logPt('b', 1)], '2026-01-02T00:00:00Z');
  applyPoints(real, [logPt('c', 1)], '2026-01-03T00:00:00Z');
  const ok = forecast(real, '2026-01-03T00:00:00Z');
  assert.equal(ok.suppressed, null);
  assert.equal(ok.burnRateUsdPerDay, 1.5);
  assert.ok(ok.daysToExhaustion > 4);
});

test('dedupe: retry of request #1 after 401 requests does not double count (blind probe)', () => {
  const l = emptyLedger('BURN-1', 10000);
  const pts = Array.from({ length: 401 }, (_, i) => logPt(`req-${i + 1}`, 1));
  applyPoints(l, pts, '2026-01-01T00:00:00Z');
  assert.equal(l.spentUsd, 401);
  const again = applyPoints(l, [logPt('req-1', 1)], '2026-01-01T01:00:00Z');
  assert.equal(again.duplicates, 1);
  assert.equal(l.spentUsd, 401); // was $402 before the hashed 5,000-id window
  assert.ok(l.reqSeen.length <= MAX_REQ);
  assert.ok(l.reqSeen.every((x) => x.startsWith('h'))); // hashes, not raw ids
});

test('session source: evicting display totals cannot recount via the other source (blind probe)', () => {
  const l = emptyLedger('BURN-1', 10000);
  applyPoints(l, [logPt('v1', 5, 'victim')], '2026-01-01T00:00:00Z');
  assert.equal(l.spentUsd, 5);
  // 41 newer sessions evict 'victim' from the 40-session display map.
  for (let i = 0; i < 41; i++) {
    applyPoints(l, [logPt(`n${i}`, 0.01, `newer-${i}`)], `2026-01-02T00:${String(i).padStart(2, '0')}:00Z`);
  }
  assert.equal(l.sessions.victim, undefined); // display eviction really happened
  assert.equal(l.sessionSrc.victim, 'logs'); // source memory survives it
  const before = l.spentUsd;
  const replay = applyPoints(l, [{
    source: 'metrics', sessionId: 'victim', metric: 'cost', type: 'total',
    temporality: 'delta', value: 5, timeNano: '123', startNano: '100', model: 'm',
  }], '2026-01-03T00:00:00Z');
  assert.equal(replay.skippedOtherSource, 1);
  assert.equal(l.spentUsd, before); // no +$5 double count
});

test('sample spend is tracked on the ledger and exposed in the summary', () => {
  const l = emptyLedger('BURN-1', 2);
  applyPoints(l, [
    logPt('sample-burn-1-req-1', 0.31, 'sample-session-burn-1', 'claude-haiku-5-5 (SAMPLE)'),
    logPt('sample-burn-1-req-2', 0.42, 'sample-session-burn-1', 'claude-haiku-5-5 (SAMPLE)'),
    logPt('real-req-1', 0.10, 'real-session', 'claude-haiku-5-5'),
  ], '2026-01-01T00:00:00Z');
  const s = summary(l);
  assert.equal(s.sampleSpendUsd, 0.73);
  assert.equal(s.hasSampleSpend, true);
  assert.equal(s.spentUsd, 0.83);
  assert.equal(l.events.filter((e) => e.sample).length, 2);
  // A ledger with only real spend reports no sample.
  const real = emptyLedger('BURN-2', 5);
  applyPoints(real, [logPt('r1', 1)], '2026-01-01T00:00:00Z');
  assert.equal(summary(real).hasSampleSpend, false);
  // Legacy ledger (sample events, no counter) derives it on normalize.
  const legacy = normalizeLedger({ issueKey: 'BURN-9', spentUsd: 0.31, events: [{ at: '2026-01-01T00:00:00Z', kind: 'spend', deltaUsd: 0.31, model: 'x (SAMPLE)', requestId: 'sample-burn-9-req-1' }] }, 'BURN-9');
  assert.equal(summary(legacy).sampleSpendUsd, 0.31);
});

test('validator refreshes gateLastSeenAt on every run', async () => {
  const l = emptyLedger('BURN-1', 5);
  const deps = { load: async () => l, save: async () => {} };
  await validate({ issue: { key: 'BURN-1' } }, deps);
  const first = l.gateLastSeenAt;
  assert.ok(first && l.gateSeenAt === first);
  l.gateLastSeenAt = '2026-01-01T00:00:00.000Z'; // pretend the last run was long ago
  await validate({ issue: { key: 'BURN-1' } }, deps);
  assert.notEqual(l.gateLastSeenAt, '2026-01-01T00:00:00.000Z');
  assert.equal(l.gateSeenAt, first); // first-seen stamp is kept
  const s = summary(l);
  assert.equal(s.doneGate, 'attached');
  assert.equal(s.gateLastSeenAt, l.gateLastSeenAt);
});
