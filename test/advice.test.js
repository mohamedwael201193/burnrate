// What an agent reads: advice with every reply, no account IDs where there is no Jira user, and the badge on the issue.
import '../scripts/lib/forge-loader.mjs';
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { forge } from '../scripts/lib/fake-forge.mjs';
import { adviceFor, hasAdvice } from '../src/advice.js';
import { REFUSALS, applyVerified, emptyLedger, reserve } from '../src/budget.js';
import { NEXT_ACTION } from '../src/done.js';
import { glanceOf } from '../src/glance.js';
import { TOOLS, callTool } from '../src/mcp.js';
import { runAction } from '../src/resolvers.js';
import { proven, sealedStore } from './helpers/sealed.js';

const PERSON = '712020:0f6e8a52-1111-4c3e-9d2a-aaaaaaaaaaaa';
const mk = (l) => { const db = new Map(); const deps = { ...sealedStore(db), jira: { canBrowse: async () => true, canEdit: async () => true } }; return deps.save(l).then(() => ({ ...deps, db })); };

test('advice: every refusal and every Done answer has some, naming only tools that exist', () => {
  const names = TOOLS.map((t) => t.name);
  for (const code of [...Object.keys(REFUSALS), ...Object.keys(NEXT_ACTION), 'TICKET_FORGED', 'WITHIN_BUDGET', 'READY']) {
    assert.ok(hasAdvice(code), code);
    const a = adviceFor(code);
    assert.deepEqual(Object.keys(a), ['reasonCode', 'fixHint', 'allowedNextTools']);
    assert.ok(a.fixHint.length > 10 && a.allowedNextTools.every((t) => names.includes(t)), code);
    assert.deepEqual(adviceFor(code, { hyphens: true }).allowedNextTools, a.allowedNextTools.map((t) => t.replaceAll('_', '-')));
  }
  assert.deepEqual(adviceFor('SOMETHING_NEW').allowedNextTools, []);
});

test('advice: in every reply, spelled for the server that was asked, and the same in the text and the structured part', async () => {
  const deps = await mk(emptyLedger('BURN-1', 2));
  const ok = await callTool('get_budget', { issueKey: 'BURN-1' }, deps, 'mcp-agent', { projectKey: 'BURN' });
  assert.equal(ok.structuredContent.advice.reasonCode, 'WITHIN_BUDGET');
  assert.deepEqual(JSON.parse(ok.content[0].text), ok.structuredContent);
  const no = await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 5 }, deps, 'mcp-agent', { projectKey: 'BURN' });
  assert.deepEqual([no.isError, no.structuredContent.advice.reasonCode, no.structuredContent.advice.allowedNextTools.includes('request_increase')], [true, 'INSUFFICIENT_REMAINING', true]);
  const asUser = await runAction('reserve_budget', { issueKey: 'BURN-1', amountUsd: 5 }, deps, { principal: { accountId: PERSON } });
  assert.ok(asUser.advice.allowedNextTools.includes('request-increase'));
});

test('backup MCP: account IDs are left out; a call with no project, or another one, reads nothing', async () => {
  const l = emptyLedger('BURN-1', 2);
  reserve(l, 0.5, PERSON, { via: 'atlassian' });
  const deps = await mk(l);
  const report = await callTool('spend_report', { issueKey: 'BURN-1' }, deps, 'mcp-agent', { projectKey: 'BURN' });
  assert.ok(!JSON.stringify(report).includes(PERSON) && JSON.stringify(report).includes('a-jira-account'));
  for (const opts of [undefined, {}, { projectKey: null }, { projectKey: 'BUR' }, { projectKey: 'PAY' }]) {
    const out = (await callTool('spend_report', { issueKey: 'BURN-1' }, deps, 'mcp-agent', opts)).structuredContent;
    assert.deepEqual([out.code, 'spentUsd' in out], ['PROJECT_NOT_ALLOWED', false], JSON.stringify(opts));
  }
});

test('issue badge: spend against budget, or why Done would be refused; a failure never reads as fine', async () => {
  const at = (l, more = {}) => glanceOf({ extension: { issue: { key: 'BURN-1' } } }, { load: async () => l, ...more }).then((g) => [g.status.value.label, g.status.value.type]);
  assert.deepEqual(await at(emptyLedger('BURN-1')), ['No AI work', 'default']);
  assert.deepEqual(await at(Object.assign(proven(emptyLedger('BURN-1', 5)), { spentUsd: 1.2 })), ['$1.20 of $5.00', 'success']);
  assert.deepEqual(await at(Object.assign(proven(emptyLedger('BURN-1', 1)), { spentUsd: 2 })), ['Over budget', 'removed']);
  assert.deepEqual(await at(emptyLedger('BURN-1', 5)), ['Needs a person', 'removed']);
  const lied = Object.assign(proven(emptyLedger('BURN-1', 5)), { spentUsd: 0.01 });
  applyVerified(lied, { usd: 4.5, through: new Date().toISOString(), source: 's', keyId: 'k' });
  assert.deepEqual(await at(lied), ['Under-reported', 'removed']);
  assert.deepEqual(await at(null, { load: async () => { throw new Error('down'); } }), ['Cannot check', 'removed']);
  assert.equal((await glanceOf({}, {})).status.value.label, 'No issue');
  forge.reset();
  const { issueGlance } = await import('../src/index.js');
  assert.equal((await issueGlance({ extension: { issue: { key: 'BURN-9' } } })).status.value.label, 'No AI work');
});

// Jira evaluates the expression; this checks its logic for every status the app writes, by running it as JavaScript.
test('workflow condition: shows the transition only for the status Done accepts, and hides it with no copy to go by', () => {
  const yml = fs.readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  const show = new Function('issue', `return ${yml.match(/^ {6}expression: (.+)$/m)[1]}`);
  const on = (value) => show({ properties: value === undefined ? {} : { burnrate: value } });
  assert.deepEqual([on(undefined), on(null), on({ verdict: 'within' }), on({ search: null }), on({ search: {} })], [false, false, false, false, false]);
  const statuses = yml.match(/# What the Done validator would answer now: ([\s\S]*?)\.\n/)[1].replace(/\n\s*#/g, '').split(/, | or /).map((s) => s.trim()).filter(Boolean);
  assert.ok(statuses.length > 10, statuses.join());
  for (const status of statuses) assert.equal(on({ search: { status } }), status === 'ready', status);
});
