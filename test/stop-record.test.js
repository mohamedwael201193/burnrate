// Hook denial -> stop record on the issue (burnrate/stop), shown in panel/dashboard
// as "Agent stopped before <tool> — $x of $y", plus the sample hook check
// (denied over budget, allowed after a human approves).
import { test } from 'node:test';
import assert from 'node:assert';
import { clearSampleLedger, emptyLedger, recordStop, seedSampleLedger, summary } from '../src/budget.js';
import { handleMcpRequest, handleStop, STOP_PATH } from '../src/ingest.js';
import { approve, getDashboard, getLedger, seedSampleData, trySampleRefusal } from '../src/resolvers.js';
import { decide, stopUrl } from '../hooks/burnrate-hook.mjs';

const SECRET = 'br1.BURN.stop---------------------------------------';
const clone = (x) => JSON.parse(JSON.stringify(x));
function mkDeps() {
  const db = new Map();
  return {
    db,
    load: async (k) => clone(db.get(k) || emptyLedger(k)),
    save: async (l) => { db.set(l.issueKey, clone(l)); },
    listLedgers: async () => [...db.values()].map(clone),
    jira: {
      bulkFetch: async (keys) => keys.map((key) => ({ key, summary: `Title ${key}`, status: 'Open' })),
      canBrowse: async () => true, canEdit: async () => true, canAdmin: async () => true,
      listRecentIssues: async () => [{ key: 'BURN-1' }],
    },
    connect: { webTriggerUrl: async (k) => `https://x/${k}`, appId: () => 'app-1' },
  };
}
const stopReq = (body, { secret = SECRET, userPath = `/${STOP_PATH}`, method = 'POST' } = {}) => ({
  method,
  headers: secret ? { 'x-burnrate-secret': [secret] } : {},
  body: JSON.stringify(body),
  userPath,
  queryParameters: {},
});
const overLedger = () => { const l = emptyLedger('BURN-1', 2); l.spentUsd = 2.37; return l; };

test('recordStop stamps ledger amounts, dedupes repeats, summary carries lastStop', () => {
  const l = overLedger();
  const out = recordStop(l, { tool: 'Bash', at: '2026-12-22T00:00:00.000Z' });
  assert.equal(out.recorded, true);
  assert.deepEqual(
    [out.stop.tool, out.stop.spentUsd, out.stop.budgetUsd, out.stop.verdict],
    ['Bash', 2.37, 2, 'over'],
  );
  const again = recordStop(l, { tool: 'Bash', at: '2026-12-22T00:00:30.000Z' });
  assert.deepEqual([again.recorded, again.deduped, l.stopCount], [false, true, 1]);
  const later = recordStop(l, { tool: 'Edit', at: '2026-12-22T00:05:00.000Z' });
  assert.equal(later.recorded, true);
  const s = summary(l);
  assert.deepEqual([s.lastStop.tool, s.stopCount], ['Edit', 2]);
  assert.equal(l.events.filter((e) => e.kind === 'stop').length, 2);
  // Tool names are sanitised: no markup reaches the panel.
  assert.equal(recordStop(l, { tool: '<script>alert(1)</script>', at: '2026-12-22T01:00:00.000Z' }).stop.tool.includes('<'), false);
});

test('handleStop: secret required, within-budget records nothing, over records server amounts', async () => {
  const deps = mkDeps();
  deps.db.set('BURN-1', overLedger());

  const noSecret = await handleStop(stopReq({ issueKey: 'BURN-1', tool: 'Bash' }, { secret: null }), deps, SECRET);
  assert.equal(noSecret.statusCode, 401);
  const badSecret = await handleStop(stopReq({ issueKey: 'BURN-1', tool: 'Bash' }, { secret: 'wrong' }), deps, SECRET);
  assert.equal(badSecret.statusCode, 401);
  assert.equal(deps.db.get('BURN-1').lastStop ?? null, null);

  // Hook-claimed amounts are ignored; the ledger stamps $2.37 of $2.00.
  const ok = await handleStop(stopReq({ issueKey: 'BURN-1', tool: 'Bash', spentUsd: 999, budgetUsd: 1 }), deps, SECRET);
  assert.equal(ok.statusCode, 200);
  const body = JSON.parse(ok.body);
  assert.deepEqual([body.recorded, body.stop.tool, body.stop.spentUsd, body.stop.budgetUsd], [true, 'Bash', 2.37, 2]);
  assert.equal(deps.db.get('BURN-1').lastStop.tool, 'Bash');

  // Within budget: no fake stop record.
  const within = emptyLedger('BURN-2', 5); within.spentUsd = 1;
  deps.db.set('BURN-2', within);
  const no = JSON.parse((await handleStop(stopReq({ issueKey: 'BURN-2', tool: 'Bash' }), deps, SECRET)).body);
  assert.deepEqual([no.recorded, deps.db.get('BURN-2').lastStop ?? null], [false, null]);

  // Bad issue key / wrong method refused.
  assert.equal((await handleStop(stopReq({ issueKey: 'nope', tool: 'Bash' }), deps, SECRET)).statusCode, 400);
  assert.equal((await handleStop(stopReq({ issueKey: 'BURN-1', tool: 'Bash' }, { method: 'GET' }), deps, SECRET)).statusCode, 405);
});

test('burnrate/stop routes on the MCP webtrigger userPath; plain MCP path unchanged', async () => {
  const deps = mkDeps();
  deps.db.set('BURN-1', overLedger());
  const routed = await handleMcpRequest(stopReq({ issueKey: 'BURN-1', tool: 'Bash' }), deps, SECRET);
  assert.equal(JSON.parse(routed.body).recorded, true);
  // A JSON-RPC body on the stop path is not treated as MCP, and vice versa.
  const rpc = await handleMcpRequest(
    { method: 'POST', headers: { 'x-burnrate-secret': [SECRET] }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), userPath: '', queryParameters: {} },
    deps, SECRET,
  );
  assert.equal(rpc.statusCode, 200);
  assert.ok(JSON.parse(rpc.body).result.tools.length >= 5);
});

test('hook denial POSTs the stop record; recording failure never lifts the denial', async () => {
  const ENV = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: SECRET, BURNRATE_ISSUE: 'BURN-3', BURNRATE_REQUIRE_RESERVATION: 'off' }; // about stop records
  const OVER = { issueKey: 'BURN-3', budgetUsd: 2, spentUsd: 2.37, reservedUsd: 0, remainingUsd: -0.37, verdict: 'over' };
  const input = { hook_event_name: 'PreToolUse', tool_name: 'Bash' };
  assert.equal(stopUrl('https://x/mcp/'), 'https://x/mcp/burnrate/stop');
  assert.equal(stopUrl('https://x/mcp', 'https://y/stop'), 'https://y/stop');

  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    if (url.endsWith('/burnrate/stop')) return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) };
    return { ok: true, status: 200, json: async () => ({ result: { content: [{ type: 'text', text: JSON.stringify(OVER) }] } }) };
  };
  const d = await decide({ input, env: ENV, fetchImpl });
  assert.deepEqual([d.action, d.stopRecorded], ['deny', true]);
  assert.match(d.reason, /recorded on BURN-3 \(agent stopped before Bash\)/);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, 'https://example.invalid/mcp/burnrate/stop');
  assert.equal(calls[1].opts.headers['x-burnrate-secret'], SECRET);
  assert.deepEqual(JSON.parse(calls[1].opts.body), { issueKey: 'BURN-3', tool: 'Bash' });

  // Stop endpoint down: still denied, honestly labelled.
  const down = async (url, opts) => {
    if (url.endsWith('/burnrate/stop')) throw new Error('ECONNREFUSED');
    return fetchImpl(url, opts);
  };
  const d2 = await decide({ input, env: ENV, fetchImpl: down });
  assert.deepEqual([d2.action, d2.stopRecorded], ['deny', false]);
  assert.match(d2.reason, /could not be recorded/);

  // Within budget: no stop POST at all.
  const withinCalls = [];
  const withinFetch = async (url) => {
    withinCalls.push(url);
    return { ok: true, status: 200, json: async () => ({ result: { content: [{ type: 'text', text: JSON.stringify({ ...OVER, spentUsd: 1, remainingUsd: 1, verdict: 'within' }) }] } }) };
  };
  assert.equal((await decide({ input, env: ENV, fetchImpl: withinFetch })).action, 'allow');
  assert.equal(withinCalls.length, 1);
});

test('sample hook check: denied over budget, allowed after human approve, writes nothing', async () => {
  const deps = mkDeps();
  const ctx = (payload = {}) => ({ payload, context: { principal: { accountId: 'acct-judge' }, extension: { issue: { key: 'BURN-1' } } } });
  await seedSampleData(ctx({ issueKeys: ['BURN-1'] }), deps);
  const before = JSON.stringify(deps.db.get('BURN-1'));

  const denied = await trySampleRefusal(ctx({ issueKey: 'BURN-1', kind: 'hook' }), deps);
  assert.deepEqual([denied.ok, denied.refused, denied.denied, denied.tool], [true, true, true, 'Bash']);
  assert.match(denied.reason, /Agent stopped before Bash — \$2\.37 of \$2\.00/);
  assert.equal(JSON.stringify(deps.db.get('BURN-1')), before, 'dry run writes no stop record');

  const id = deps.db.get('BURN-1').increaseRequests[0].id;
  assert.equal((await approve(ctx({ id }), deps)).ok, true);
  const allowed = await trySampleRefusal(ctx({ issueKey: 'BURN-1', kind: 'hook' }), deps);
  assert.deepEqual([allowed.refused, allowed.denied], [false, false]);
  assert.match(allowed.reason, /Agent allowed before Bash — \$2\.37 of \$3\.00/);
});

test('panel + dashboard payloads carry the stop; clearing the sample removes a sample stop', async () => {
  const deps = mkDeps();
  const ctx = (payload = {}) => ({ payload, context: { principal: { accountId: 'acct-judge' }, extension: { issue: { key: 'BURN-1' } } } });
  await seedSampleData(ctx({ issueKeys: ['BURN-1'] }), deps);
  const posted = await handleStop(stopReq({ issueKey: 'BURN-1', tool: 'Bash' }), deps, SECRET);
  assert.equal(JSON.parse(posted.body).stop.sample, true);

  const panel = await getLedger(ctx(), deps);
  assert.deepEqual([panel.lastStop.tool, panel.lastStop.spentUsd, panel.lastStop.budgetUsd], ['Bash', 2.37, 2]);
  const dash = await getDashboard(ctx(), deps);
  const row = dash.ledgers.find((x) => x.issueKey === 'BURN-1');
  assert.equal(row.lastStop.tool, 'Bash');
  assert.ok(dash.events.some((e) => e.kind === 'stop' && e.tool === 'Bash'));

  // Clear sample: the sample stop goes with it.
  const l = deps.db.get('BURN-1');
  assert.equal(clearSampleLedger(l, 'acct-judge').ok, true);
  assert.deepEqual([l.lastStop, l.stopCount], [null, 0]);

  // A real (non-sample) stop survives seed/clear logic on its own ledger.
  const real = overLedger();
  recordStop(real, { tool: 'Bash' });
  seedSampleLedger(real, 0, 'acct-judge'); // refused: real spend present
  assert.equal(real.lastStop.tool, 'Bash');
});
