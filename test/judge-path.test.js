// The judge path must be true, not only pretty: load a labelled sample, see both
// gates refuse, approve, see both pass, clear. The two "try" checks are read-only
// (no gate stamp, no Jira comment, no ledger write), sample data never comments in
// Jira, and never lands on an issue a person configured.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { emptyLedger, exportCsv, requestIncrease, summary } from '../src/budget.js';
import {
  SAMPLE_TARGET_JQL, approve, clearSampleData, getDashboard, getLedger, notifyOverBudget, reject,
  runAction, seedSampleData, trySampleRefusal, validate,
} from '../src/resolvers.js';
import { decide, isAllowlistedTool, isMainModule } from '../hooks/burnrate-hook.mjs';
import { resign, sealedStore } from './helpers/sealed.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
// save mirrors like production (src/index.js): every durable write may post the over-budget comment.
function mk({ recent = ['BURN-1', 'BURN-2', 'BURN-3'], ...jira } = {}) {
  const db = new Map(); const store = sealedStore(db); const comments = []; const claims = new Set(); let saves = 0;
  const comment = async (k, t) => { comments.push([k, t]); return true; };
  const claimOverComment = async (k, at) => { const id = `${k}|${at}`; if (claims.has(id)) return false; claims.add(id); return true; };
  return {
    db, comments, saves: () => saves,
    load: store.load,
    save: async (l) => { saves++; await store.save(l); await notifyOverBudget({ jira: { comment }, claimOverComment }, l); },
    listLedgers: async () => [...db.values()].map(clone),
    claimOverComment,
    jira: {
      bulkFetch: async (keys) => keys.map((k) => ({ key: k, summary: `Title ${k}`, status: 'Open' })),
      canBrowse: async () => true, canEdit: async () => true, canAdmin: async () => true,
      listRecentIssues: async () => recent.map((key) => ({ key })), comment, ...jira,
    },
    connect: { webTriggerUrl: async (k) => `https://x/${k}`, appId: () => 'app-1' },
  };
}
const ctx = (key, payload = {}) => ({ payload, context: { principal: { accountId: 'acct-judge' }, extension: key ? { issue: { key } } : {} } });
const tryIt = (deps, kind) => trySampleRefusal(ctx('BURN-1', { issueKey: 'BURN-1', kind }), deps);

test('judge arc in the panel: load, both refuse, approve, both pass, clear restores the issue', async () => {
  const deps = mk();
  const seeded = await seedSampleData(ctx('BURN-1', { issueKeys: ['BURN-1'] }), deps);
  assert.deepEqual([seeded.ok, seeded.seeded[0].verdict, seeded.seeded[0].spentUsd, seeded.seeded[0].budgetUsd], [true, 'over', 2.37, 2]);

  const r1 = await tryIt(deps, 'reserve');
  assert.deepEqual([r1.refused, r1.attemptedUsd, r1.dryRun], [true, 0.5, true]);
  assert.match(r1.reason, /requested \$0\.50 but only \$0\.00 is unreserved/);
  const d1 = await tryIt(deps, 'done');
  assert.equal(d1.refused, true);
  assert.match(d1.reason, /spent \$2\.37 of its \$2\.00/);

  const id = deps.db.get('BURN-1').increaseRequests[0].id;
  const ok = await approve(ctx('BURN-1', { id }), deps);
  assert.deepEqual([ok.ok, ok.budgetUsd], [true, 3]);

  // The old $5 attempt still refused here, so approving looked like it did nothing.
  const r2 = await tryIt(deps, 'reserve');
  assert.equal(r2.refused, false);
  assert.match(r2.reason, /\$0\.13 would be left/); // 3.00 - 2.37 - 0.50
  const d2 = await tryIt(deps, 'done');
  assert.equal(d2.refused, false);
  assert.match(d2.reason, /would let Done through/);

  const cleared = await clearSampleData(ctx('BURN-1', { issueKeys: ['BURN-1'] }), deps);
  assert.equal(cleared.cleared[0].budgetRestored, true);
  const after = summary(deps.db.get('BURN-1'));
  assert.deepEqual([after.verdict, after.spentUsd, after.budgetUsd, after.pendingIncreases, after.doneGate], ['unconfigured', 0, 0, 0, 'not-attached']);
  assert.equal(deps.comments.length, 0, 'the sample arc never posts to Jira');
});

test('try checks are read-only: no gate stamp, no save, no comment, Browse is enough', async () => {
  const deps = mk({ canEdit: async () => false });
  const l = emptyLedger('BURN-1', 2); l.spentUsd = 2.37; l.overBudgetAt = '2026-12-21T00:00:00.000Z';
  deps.db.set('BURN-1', l);
  const before = JSON.stringify(deps.db.get('BURN-1'));
  for (const kind of ['done', 'reserve', 'done']) assert.equal((await tryIt(deps, kind)).refused, true);
  assert.equal(JSON.stringify(deps.db.get('BURN-1')), before);
  assert.deepEqual([deps.saves(), deps.comments.length], [0, 0]);
  assert.equal((await getLedger(ctx('BURN-1'), deps)).doneGate, 'not-attached'); // the bug: a click claimed "attached"
  // A real Done transition does stamp it, and tells Jira exactly what the dry run showed.
  const dry = await tryIt(deps, 'done');
  const real = await validate({ issue: { key: 'BURN-1' } }, deps);
  assert.deepEqual([real.result, real.errorMessage], [false, dry.reason]);
  assert.equal((await getLedger(ctx('BURN-1'), deps)).doneGate, 'attached');

  const hidden = mk({ canBrowse: async () => false });
  const denied = await tryIt(hidden, 'done');
  assert.equal(denied.ok, false);
  assert.ok(!('spentUsd' in denied));
});

test('try reserve applies the project cap like the real tool', async () => {
  const deps = mk();
  deps.getProjectCap = async () => 1;
  deps.db.set('BURN-1', emptyLedger('BURN-1', 5));
  const other = emptyLedger('BURN-2', 5); other.spentUsd = 0.9; deps.db.set('BURN-2', other);
  const out = await tryIt(deps, 'reserve');
  assert.equal(out.refused, true);
  assert.match(out.reason, /project cap/);
  assert.equal(deps.db.get('BURN-1').reservations.length, 0);
});

test('sample data never comments in Jira; real overspend left after a clear still does', async () => {
  const deps = mk();
  await seedSampleData(ctx('BURN-1', { issueKeys: ['BURN-1'] }), deps);
  const refused = await validate({ issue: { key: 'BURN-1' } }, deps); // a real Done on a sample issue
  assert.equal(refused.result, false);
  assert.match(refused.errorMessage, /\$2\.37 of SAMPLE data: clear the sample/);
  await runAction('request_increase', { issueKey: 'BURN-1', amountUsd: 0.25, reason: 'x' }, deps, { principal: { accountId: 'agent-owner' } });
  await reject(ctx('BURN-1', { id: 'inc-1' }), deps);
  assert.equal(deps.comments.length, 0);

  const l = deps.db.get('BURN-1'); l.spentUsd += 1; deps.db.set('BURN-1', l); await resign(deps.db, 'BURN-1'); // real spend landed meanwhile
  await clearSampleData(ctx('BURN-1', { issueKeys: ['BURN-1'] }), deps);
  assert.equal(deps.db.get('BURN-1').spentUsd, 1);
  assert.equal(deps.comments.length, 1);
  assert.match(deps.comments[0][1], /over its AI budget — spent \$1\.00/);
  assert.ok(!deps.db.get('BURN-1').events.some((e) => e.kind === 'reject')); // the sample request's rejection went with it
});

test('an agent cannot silence the over-budget comment by labelling its spend SAMPLE', async () => {
  const deps = mk();
  const l = emptyLedger('BURN-1', 2); l.spentUsd = 2.5; l.sampleSpendUsd = 0.01; l.overBudgetAt = '2026-12-21T00:00:00.000Z';
  deps.db.set('BURN-1', l);
  await validate({ issue: { key: 'BURN-1' } }, deps);
  assert.equal(deps.comments.length, 1);
});

test('sample refuses an issue a person configured, or with a real request or hold', async () => {
  const deps = mk();
  deps.db.set('BURN-1', emptyLedger('BURN-1', 100));
  const asked = emptyLedger('BURN-2'); requestIncrease(asked, 1, 'real', 'acct-x'); deps.db.set('BURN-2', asked);
  const out = await seedSampleData(ctx(null, {}), deps);
  assert.deepEqual(out.seeded.map((x) => x.issueKey), ['BURN-3']);
  assert.match(out.skipped[0].reason, /already has a \$100\.00 budget set by a person/);
  assert.match(out.skipped[1].reason, /real request or reservation/);
  assert.equal(deps.db.get('BURN-1').budgetUsd, 100);
});

test('clear restores the budget after a PARTIAL sample approval, and reseeding works', async () => {
  const deps = mk();
  await seedSampleData(ctx('BURN-1', { issueKeys: ['BURN-1'] }), deps);
  const part = await approve(ctx('BURN-1', { id: 'inc-1', amountUsd: 0.38 }), deps); // the panel's "cheapest" button
  assert.deepEqual([part.ok, part.budgetUsd, part.partial, part.verdict], [true, 2.38, true, 'within']);
  assert.equal((await tryIt(deps, 'done')).refused, false);
  assert.equal((await tryIt(deps, 'reserve')).refused, true); // honest: one cent of room is not $0.50
  const cleared = await clearSampleData(ctx('BURN-1', { issueKeys: ['BURN-1'] }), deps);
  assert.equal(cleared.cleared[0].budgetRestored, true);
  assert.equal(summary(deps.db.get('BURN-1')).budgetSet, false);
  assert.equal(deps.db.get('BURN-1').reqSeen.length, 0);
  const again = await seedSampleData(ctx('BURN-1', { issueKeys: ['BURN-1'] }), deps);
  assert.deepEqual([again.ok, again.seeded[0].alreadySeeded, again.seeded[0].spentUsd], [true, false, 2.37]);
});

test('dashboard names the over-budget sample issue, and keeps it after approval', async () => {
  const deps = mk({ recent: ['BURN-3', 'BURN-1', 'BURN-2'] });
  await seedSampleData(ctx(null, {}), deps);
  assert.equal((await getDashboard(ctx(null), deps)).sample.tryIssueKey, 'BURN-3');
  await approve(ctx('BURN-3', { id: 'inc-1' }), deps);
  const dash = await getDashboard(ctx(null), deps);
  assert.deepEqual([dash.sample.tryIssueKey, dash.sample.seededIssueKeys], ['BURN-3', ['BURN-3', 'BURN-1', 'BURN-2']]);
});

test('seed target JQL is bounded: /search/jql rejects a bare ORDER BY', () => {
  assert.match(SAMPLE_TARGET_JQL, /^created >= -\d+d ORDER BY created DESC$/);
  const index = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.ok(!/jql:\s*['"`]\s*ORDER BY/i.test(index));
  assert.match(index, /jql: SAMPLE_TARGET_JQL/);
});

test('CSV export neutralises formulas in text cells and leaves numbers alone', () => {
  const l = emptyLedger('BURN-1', 2); l.spentUsd = 2.37;
  const row = (title) => exportCsv([{ ...summary(l), title, status: 'Open' }]).split('\n')[1];
  for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1+1', '\t=1+1', '=HYPERLINK("http://x","y")']) {
    assert.match(row(bad), /^BURN-1,BURN,"?'/, JSON.stringify(bad));
  }
  assert.match(row('Fix login = broken'), /^BURN-1,BURN,Fix login = broken,/);
  assert.match(row('ok'), /,-0\.37,/); // remainingUsd stays a number, not text
});

test('hook: the five tools that cannot spend pass, reserve and lookalikes are checked', async () => {
  for (const tool of ['get-budget', 'spend-report', 'request-increase', 'release-budget', 'reconcile-status', 'release_budget', 'spend_report', 'reconcile_status']) {
    for (const suffix of ['', '_development', '_production']) assert.equal(isAllowlistedTool(`mcp__burnrate__${tool}${suffix}`), true, tool + suffix);
    assert.equal(isAllowlistedTool(`mcp__burnrate-evil__${tool}`), false);
    assert.equal(isAllowlistedTool(`mcp__burnrate__${tool}_evil`), false);
    assert.equal(isAllowlistedTool(tool), false);
  }
  for (const tool of ['mcp__burnrate__reserve-budget', 'mcp__burnrate__reserve_budget_production', 'Bash']) assert.equal(isAllowlistedTool(tool), false, tool);

  const sample = { issueKey: 'BURN-1', budgetUsd: 2, spentUsd: 2.37, remainingUsd: -0.37, sampleSpendUsd: 2.37, verdict: 'over' };
  const d = await decide({
    input: { tool_name: 'Bash' }, env: { BURNRATE_MCP_URL: 'https://x.invalid', BURNRATE_SECRET: 's', BURNRATE_ISSUE: 'BURN-1' },
    fetchImpl: async () => ({ ok: true, json: async () => ({ result: { content: [{ type: 'text', text: JSON.stringify(sample) }] } }) }),
  });
  assert.equal(d.action, 'deny');
  assert.match(d.reason, /including \$2\.37 of SAMPLE data/);
});

test('hook still denies when started through a symlink or an odd path', async () => {
  const real = fileURLToPath(new URL('../hooks/burnrate-hook.mjs', import.meta.url));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnrate-link-'));
  const link = path.join(dir, 'hook.mjs');
  const odd = path.join(dir, 'odd #1 %20', 'hook.mjs');
  fs.symlinkSync(real, link);
  fs.mkdirSync(path.dirname(odd)); fs.copyFileSync(real, odd);
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => res.end(JSON.stringify({ result: { content: [{ type: 'text', text: JSON.stringify({ issueKey: 'BURN-1', budgetUsd: 2, spentUsd: 2.37, verdict: 'over' }) }] } })));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const env = { ...process.env, BURNRATE_MCP_URL: `http://127.0.0.1:${server.address().port}/`, BURNRATE_SECRET: 's', BURNRATE_ISSUE: 'BURN-1' };
  const run = (file) => new Promise((resolve, rej) => {
    const p = spawn(process.execPath, [file], { env, stdio: ['pipe', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('error', rej); p.on('close', () => resolve(out));
    p.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash' }));
  });
  try {
    for (const file of [real, link, odd]) assert.match(await run(file), /"permissionDecision":"deny"/, file);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  assert.equal(isMainModule(undefined, import.meta.url), false);
  assert.equal(isMainModule(real, import.meta.url), false);
});

test('panel decides fully: approve, approve part, reject, sample and try checks (UI source)', () => {
  const panel = fs.readFileSync(new URL('../static/issue-panel/src/Panel.jsx', import.meta.url), 'utf8');
  for (const re of [/onApprove=/, /onPart=/, /onReject=/, /Load sample/, /Clear sample/, /<TryChecks/]) assert.match(panel, re);
  const lib = fs.readFileSync(new URL('../static/shared/lib.jsx', import.meta.url), 'utf8');
  assert.match(lib, /unconfigured: 'No budget set'/); // used to print "—" and "Inside budget"
  assert.match(fs.readFileSync(new URL('../static/dashboard/src/Issues.jsx', import.meta.url), 'utf8'), /'unconfigured'/); // used to vanish from the list
});
