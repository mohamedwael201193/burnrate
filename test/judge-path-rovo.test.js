// The judge path with no terminal: what the manifest declares exists in the code, the whole path runs through the same
// action wrapper and resolvers Forge calls, and the agent text and the written script name only things that are there.
// The Rovo agent itself has not been run live; nothing here can show how a model follows its prompt.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { emptyLedger } from '../src/budget.js';
import { TOOLS } from '../src/mcp.js';
import { approve, clearSampleData, confirmSpend, getLedger, runAction, seedSampleData, setBudget, trySampleRefusal, validate } from '../src/resolvers.js';

const root = (f) => new URL(`../${f}`, import.meta.url);
const read = (f) => fs.readFileSync(root(f), 'utf8');
const manifest = read('manifest.yml');
const indexJs = read('src/index.js');
const ui = ['static/issue-panel/src/Panel.jsx', 'static/shared/Ask.jsx', 'static/shared/TryChecks.jsx'].map(read).join('\n');

// Same line-based reading of manifest.yml as test/rovo-agent.test.js, plus one step: the items of a module list.
const block = (name) => manifest.match(new RegExp(`\\n  ${name}:\\n((?:(?: {4}.*)?\\n)+)`))[1];
const items = (name) => Object.fromEntries(`\n${block(name)}`.split(/\n {4}- key: /).slice(1).map((t) => [t.split('\n')[0].trim(), t]));
const list = (text, key) => [...text.match(new RegExp(`\\n +${key}:\\n((?: +- .+\\n)+)`))[1].matchAll(/- (.+)/g)].map((m) => m[1]);
const value = (text, key) => text.match(new RegExp(`\\n +${key}: (.+)`))?.[1];

const agent = items('rovo:agent')['burnrate-budget-desk'];
const prompt = agent.match(/\n {6}prompt: \|\n((?: {8}.*\n)+)/)[1].replace(/^ {8}/gm, '').replace(/\n(?!\d\.)/g, ' ');
const actions = items('action');
const functions = items('function');
// action key -> the tool name its exported handler passes to runAction.
const toolOf = Object.fromEntries(Object.entries(actions).map(([key, text]) => {
  const handler = value(functions[value(text, 'function')], 'handler').replace(/^index\./, '');
  return [key, indexJs.match(new RegExp(`export const ${handler} = viaAction\\('([a-z_]+)'\\)`))?.[1]];
}));

test('manifest: every agent action, its function, its export, its inputs and the skill exist', () => {
  for (const key of list(agent, 'actions')) {
    assert.ok(actions[key], `action ${key}`);
    const tool = TOOLS.find((t) => t.name === toolOf[key]);
    assert.equal(toolOf[key], key.replaceAll('-', '_'), `${key} is wired to the tool of the same name`);
    const inputs = [...actions[key].split('\n      inputs:\n')[1].split(/\n(?! {8})/)[0].matchAll(/^ {8}(\w+):\n((?: {10,}.*(?:\n|$))+)/gm)];
    assert.deepEqual(inputs.map((m) => m[1]).sort(), Object.keys(tool.inputSchema.properties).sort(), `${key} inputs`);
    assert.deepEqual(inputs.filter((m) => /required: true/.test(m[2])).map((m) => m[1]).sort(), [...tool.inputSchema.required].sort(), `${key} required inputs`);
  }
  assert.match(indexJs, /const viaAction = \(name\) => \(payload, context\) => runAction\(name, payload, resolverDeps, context\)/);
  for (const key of list(agent, 'skills')) {
    const dir = value(items('rovo:skill')[key], 'dir');
    assert.ok(fs.existsSync(root(`${dir}/SKILL.md`)), dir);
  }
});

test('prompt names only actions the agent has, and only panel labels that the UI draws', () => {
  const has = list(agent, 'actions');
  const named = [...prompt.matchAll(/\b(?:get|reserve|release|request|spend|approve|confirm|set)-[a-z]+\b/g)].map((m) => m[0]);
  for (const name of named) assert.ok(has.includes(name), `prompt names ${name}`);
  for (const name of ['get-budget', 'reserve-budget', 'request-increase', 'release-budget']) assert.ok(named.includes(name), name);

  const quoted = [...prompt.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...quoted].sort(), ['Approve +$1.00', 'Approve part', 'Confirm spend', 'Reject', 'Set budget', 'Set the limit']);
  for (const label of quoted) {
    // The approve button prints the amount asked, so its source is a template.
    const source = label.startsWith('Approve +') ? '`Approve +${fmtUsd(r.amountUsd)}`' : `>${label}<`;
    assert.ok(ui.includes(source) || ui.includes(`: '${label}'}<`), `no UI source draws "${label}"`);
  }
  for (const re of [/unknown, not zero/, /Never print, quote or pass it on/, /no cost report/, /Releasing records no cost, so Done still waits/, /cannot approve/]) assert.match(prompt, re);
});

test('skill keeps its frontmatter, stays short, and walks every step with tools it may use', () => {
  const skill = read('skills/budget-guard/SKILL.md');
  assert.deepEqual([...skill.split('---')[1].matchAll(/^([\w-]+):/gm)].map((m) => m[1]), ['name', 'description', 'allowed-tools']);
  assert.ok(skill.trimEnd().split('\n').length < 60);
  for (const re of [/## 1\. Check/, /Atlassian MCP server with a new `idempotencyKey`/, /Do not repeat it in chat or files|Do not repeat it in chat, files/, /only for the session that redeemed the ticket/, /before the hold runs out/i, /`release-budget`/, /## 6\. Ask a person/, /choose Confirm spend/]) assert.match(skill, re);
  const allowed = skill.match(/allowed-tools: (.+)/)[1].split(' ');
  for (const m of skill.matchAll(/`([a-z]+-[a-z]+)`/g)) assert.ok(allowed.includes(m[1]), m[1]);
});

// ---- the path itself, through the action wrapper logic and the resolvers ----

const clone = (x) => JSON.parse(JSON.stringify(x));
function site() {
  const db = new Map();
  const admin = 'acct-admin';
  let caller = admin;
  const deps = {
    load: async (k) => clone(db.get(k) || emptyLedger(k)),
    save: async (l) => { db.set(l.issueKey, clone(l)); },
    listLedgers: async () => [...db.values()].map(clone),
    jira: { canBrowse: async () => true, canEdit: async () => true, canAdmin: async () => caller === admin, comment: async () => true },
  };
  const panel = (fn, payload = {}, accountId = admin) => {
    caller = accountId;
    return fn({ payload, context: { principal: { accountId }, extension: { issue: { key: 'BURN-1' } } } }, deps);
  };
  // What the agent can do: an action key from the manifest, run as the person chatting with it.
  const agentCall = (action, inputs = {}) => {
    assert.ok(list(agent, 'actions').includes(action), action);
    return runAction(toolOf[action], { issueKey: 'BURN-1', ...inputs }, deps, { principal: { accountId: 'acct-asker' } });
  };
  const done = () => validate({ issue: { key: 'BURN-1' } }, deps);
  return { deps, db, panel, agentCall, done };
}

test('own budget: check, reserve, refused over budget, ask, only a person approves, check again, Done waits for confirm', async () => {
  const { deps, panel, agentCall, done } = site();
  assert.equal((await agentCall('get-budget')).budgetSet, false);
  assert.equal((await agentCall('reserve-budget', { amountUsd: 0.5 })).code, 'BUDGET_NOT_SET');
  assert.equal((await panel(setBudget, { budgetUsd: 1 })).ok, true);
  assert.equal((await done()).result, true, 'before any reservation nothing holds Done');

  const first = await agentCall('reserve-budget', { amountUsd: 0.5, idempotencyKey: 'chat-1' });
  assert.deepEqual([first.ok, first.reservationId, typeof first.ticket], [true, 'res-1', 'string']);
  const over = await agentCall('reserve-budget', { amountUsd: 5 });
  assert.deepEqual([over.ok, over.code], [false, 'INSUFFICIENT_REMAINING']);
  assert.match(over.reason, /only \$0\.50 is unreserved/);

  const asked = await agentCall('request-increase', { amountUsd: 1, reason: 'finish the change' });
  assert.equal(asked.ok, true);

  // No action approves, the tool behind the wrapper does not exist, and the asker cannot approve in the panel.
  assert.ok(!Object.keys(actions).some((k) => /approve|confirm/.test(k)));
  for (const name of ['approve', 'approve_increase', 'confirm_spend', 'set_budget']) assert.equal((await runAction(name, { issueKey: 'BURN-1', id: asked.request.id }, deps, { principal: { accountId: 'acct-asker' } })).ok, false, name);
  const self = await panel(approve, { id: asked.request.id }, 'acct-asker');
  assert.deepEqual([self.ok, /another human must approve/.test(self.reason)], [false, true]);
  assert.equal((await agentCall('get-budget')).budgetUsd, 1);

  const approved = await panel(approve, { id: asked.request.id });
  assert.deepEqual([approved.ok, approved.budgetUsd], [true, 2]);
  assert.equal((await agentCall('get-budget')).remainingUsd, 1.5);
  assert.equal((await agentCall('reserve-budget', { amountUsd: 1.2, idempotencyKey: 'chat-2' })).ok, true);

  // Done: a chat reservation has no cost report. Releasing frees the money and changes nothing about that.
  const waiting = await done();
  assert.equal(waiting.result, false);
  assert.match(waiting.errorMessage, /no cost was reported.*Confirm spend/);
  for (const reservationId of ['res-1', 'res-2']) assert.equal((await agentCall('release-budget', { reservationId })).ok, true);
  assert.equal((await done()).result, false, 'release alone does not open Done');
  assert.equal((await panel(confirmSpend, { amountUsd: '0' })).ok, true);
  assert.equal((await done()).result, true);
});

test('sample: one click to three refusals, approve opens both gates, a chat reservation holds Done until confirmed', async () => {
  const { panel, agentCall, done, db } = site();
  assert.equal((await panel(seedSampleData, { issueKeys: ['BURN-1'] })).ok, true);
  for (const kind of ['hook', 'reserve', 'done']) assert.equal((await panel(trySampleRefusal, { kind })).refused, true, kind);
  const before = await done();
  assert.deepEqual([before.result, /spent \$2\.37 of its \$2\.00/.test(before.errorMessage)], [false, true]);
  assert.equal((await agentCall('reserve-budget', { amountUsd: 0.5 })).code, 'OVER_BUDGET');

  const [ask] = (await panel(getLedger)).increaseRequests;
  assert.deepEqual([ask.amountUsd, ask.status], [1, 'pending']);
  assert.equal((await panel(approve, { id: ask.id })).budgetUsd, 3);
  for (const kind of ['hook', 'reserve', 'done']) assert.equal((await panel(trySampleRefusal, { kind })).refused, false, kind);
  assert.equal((await done()).result, true);

  assert.equal((await agentCall('reserve-budget', { amountUsd: 0.5 })).ok, true);
  assert.equal((await done()).result, false);
  assert.equal((await panel(confirmSpend, { amountUsd: 0 })).ok, true);
  assert.equal((await done()).result, true);
  assert.equal((await panel(clearSampleData, { issueKeys: ['BURN-1'] })).ok, true);
  assert.equal(db.get('BURN-1').sampleSpendUsd || 0, 0);
});

// ---- the written script ----

test('judge script: totals add up, first refusal within 6 clicks, labels and test names are real', () => {
  const doc = read('docs/JUDGE-NO-TERMINAL.md');
  // Each numbered table (parts A and C) keeps its own running total.
  const tables = doc.split(/\n## /).map((part) => [...part.matchAll(/^\| (\d+) \| (.+?) \| (\d+) \| (\d+) \| (.+?) \|$/gm)]
    .map((m) => ({ n: Number(m[1]), step: m[2], clicks: Number(m[3]), total: Number(m[4]), see: m[5] }))).filter((t) => t.length);
  assert.equal(tables.length, 2);
  for (const table of tables) {
    let sum = 0;
    table.forEach((r, i) => { sum += r.clicks; assert.deepEqual([r.n, r.total], [i + 1, sum], r.step); });
  }
  const [rows] = tables; // part A starts at the installed app
  const refusal = rows.find((r) => /refused/i.test(r.see));
  assert.ok(refusal.total <= 6, `first refusal at click ${refusal.total}`);
  // The refusal needs no click of its own: the checks run when the sample appears.
  assert.match(refusal.step, /Load sample/);
  assert.match(read('static/shared/TryChecks.jsx'), /check\(ALL\)/);
  for (const label of ['Load sample', 'Clear sample', 'Set budget', 'Confirm spend', 'Approve part']) assert.ok(doc.includes(label) && ui.includes(label), label);
  const tests = fs.readdirSync(root('test')).filter((f) => /\.test\.m?js$/.test(f)).map((f) => read(`test/${f}`)).join('\n');
  const cited = [...doc.matchAll(/`T: ([^`]+)`/g)].map((m) => m[1]);
  assert.ok(cited.length >= 6);
  for (const name of cited) assert.ok(tests.includes(`test('${name}'`), `no test named ${name}`);
  for (const [, file] of doc.matchAll(/\]\((evidence\/[^)#]+)/g)) assert.ok(fs.existsSync(root(`docs/${file}`)), file);
  assert.match(doc, /Rovo agent has \*\*not\*\* been run live/);
  assert.match(doc, /not deployed/);
});
