// Adversarial fixes: (1) self-approval through fallback/generic identities,
// (2) project cap enforced in reserve / approve / setBudget / get_budget / hook.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import {
  emptyLedger, summary, reserve, requestIncrease, approveIncrease, setBudget as applyBudget,
  isGenericIdentity, projectCapInfo, GENERIC_IDENTITIES,
} from '../src/budget.js';
import { callTool } from '../src/mcp.js';
import { runAction, approve, approveForIssue, setBudget } from '../src/resolvers.js';
import { createTransact } from '../src/transact.js';
import { decide, isOver, isProjectOverCap } from '../hooks/burnrate-hook.mjs';

const parse = (out) => JSON.parse(out.content[0].text);
function memDeps(seed = {}, extra = {}) {
  const db = new Map(Object.entries(seed).map(([k, l]) => [k, JSON.parse(JSON.stringify(l))]));
  return {
    db,
    load: async (k) => JSON.parse(JSON.stringify(db.get(k) || emptyLedger(k, 5))),
    save: async (l) => db.set(l.issueKey, JSON.parse(JSON.stringify(l))),
    jira: { canBrowse: async () => true, canEdit: async () => true, canAdmin: async () => false },
    ...extra,
  };
}
const ctx = (key, accountId) => ({ context: { accountId, extension: { issue: { key } } } });

// --- 1. Generic / unverified identities --------------------------------------

test('generic identities are never verified, whatever the caller claims', () => {
  assert.deepEqual(GENERIC_IDENTITIES, ['agent', 'mcp-agent', 'rovo-mcp-user', 'human', 'unknown', 'closed-account']);
  for (const who of [...GENERIC_IDENTITIES, '', '  ', null, undefined, ' Human ', 'AGENT']) {
    assert.equal(isGenericIdentity(who), true, String(who));
    const l = emptyLedger('BURN-1', 5);
    const out = requestIncrease(l, 1, 'x', who, { identityVerified: true }); // claim cannot upgrade a label
    assert.equal(out.request.identityVerified, false, String(who));
    assert.match(out.note, /project admin must approve/);
  }
  const l = emptyLedger('BURN-1', 5);
  assert.equal(requestIncrease(l, 1, 'x', 'acct-real-1').request.identityVerified, true);
  assert.equal(requestIncrease(l, 1, 'x', 'acct-real-1', { identityVerified: false }).request.identityVerified, false);
  assert.equal(l.events.at(-1).identityVerified, false);
});

test('approveIncrease: generic approver refused; unverified requester needs admin opt', () => {
  for (const approver of [...GENERIC_IDENTITIES, '', null, undefined]) {
    const l = emptyLedger('BURN-1', 5);
    requestIncrease(l, 1, 'x', 'acct-requester');
    const out = approveIncrease(l, 'inc-1', approver, undefined, { approverIsAdmin: true });
    assert.equal(out.ok, false, String(approver));
    assert.match(out.reason, /verified Jira account/);
    assert.equal(l.budgetUsd, 5);
  }
  // The fallback hole: request with no identity, approve as a plain editor.
  const l = emptyLedger('BURN-1', 5);
  requestIncrease(l, 2, 'x', 'unknown');
  assert.equal(approveIncrease(l, 'inc-1', 'acct-editor').ok, false);
  assert.match(approveIncrease(l, 'inc-1', 'acct-editor', undefined, { approverIsAdmin: false }).reason, /project admin must approve/);
  assert.equal(l.budgetUsd, 5);
  assert.equal(approveIncrease(l, 'inc-1', 'acct-admin', undefined, { approverIsAdmin: true }).ok, true);
  assert.equal(l.budgetUsd, 7);

  // Verified requester: a different editor may approve; the requester as a
  // plain editor may not self-approve. Solo-site exception: the requester as
  // project admin may, labelled selfApproved (an admin could raise directly).
  const l2 = emptyLedger('BURN-1', 5);
  requestIncrease(l2, 1, 'x', 'acct-requester');
  assert.equal(approveIncrease(l2, 'inc-1', 'acct-requester').ok, false);
  const solo = approveIncrease(l2, 'inc-1', 'acct-requester', undefined, { approverIsAdmin: true });
  assert.deepEqual([solo.ok, solo.selfApproved, solo.approved.selfApproved], [true, true, true]);
  assert.equal(l2.events.at(-1).selfApproved, true);
  const l3 = emptyLedger('BURN-1', 5);
  requestIncrease(l3, 1, 'x', 'acct-requester');
  assert.equal(approveIncrease(l3, 'inc-1', 'acct-editor').ok, true);
  assert.equal(l3.events.at(-1).selfApproved, false);

  // Legacy requests without identityVerified derive it from the recorded who.
  const legacyAgent = emptyLedger('BURN-1', 5);
  legacyAgent.increaseRequests = [{ id: 'inc-1', amountUsd: 1, reason: '', who: 'agent', status: 'pending', at: new Date().toISOString() }];
  assert.equal(approveIncrease(legacyAgent, 'inc-1', 'acct-editor').ok, false);
  const legacyReal = emptyLedger('BURN-1', 5);
  legacyReal.increaseRequests = [{ id: 'inc-1', amountUsd: 1, reason: '', who: 'acct-requester', status: 'pending', at: new Date().toISOString() }];
  assert.equal(approveIncrease(legacyReal, 'inc-1', 'acct-editor').ok, true);
});

test('setBudget (budget.js): generic actor refused, verified actor works', () => {
  const l = emptyLedger('BURN-1', 5);
  for (const who of [...GENERIC_IDENTITIES, '', null]) assert.equal(applyBudget(l, 3, who).ok, false, String(who));
  assert.equal(l.budgetUsd, 5);
  assert.equal(applyBudget(l, 3, 'acct-1').ok, true);
});

test('resolvers: approve/setBudget have no fallback identity', async () => {
  const seed = emptyLedger('BURN-1', 5);
  requestIncrease(seed, 2, 'x', 'acct-requester');
  const deps = memDeps({ 'BURN-1': seed });
  for (const accountId of [undefined, '', 'human', 'unknown', 'agent']) {
    assert.equal((await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1', accountId) }, deps)).ok, false, String(accountId));
    assert.equal((await approveForIssue({ payload: { issueKey: 'BURN-1', id: 'inc-1' }, context: { accountId } }, deps)).ok, false, String(accountId));
    assert.equal((await setBudget({ payload: { budgetUsd: 3 }, ...ctx('BURN-1', accountId) }, deps)).ok, false, String(accountId));
  }
  assert.equal(deps.db.get('BURN-1').budgetUsd, 5); // nothing moved
  assert.equal(deps.db.get('BURN-1').increaseRequests[0].status, 'pending');
});

test('runAction request_increase without accountId is unverified unknown; admin-only approval', async () => {
  const deps = memDeps();
  const r = await runAction('request_increase', { issueKey: 'BURN-1', amountUsd: 2, reason: 'more' }, deps); // no who
  assert.equal(r.ok, true);
  assert.equal(r.request.who, 'unknown'); // not a fake person like rovo-mcp-user
  assert.equal(r.request.identityVerified, false);
  // Editor approver (canAdmin false) is refused; the same person behind the
  // fallback identity cannot self-approve. Admin approves.
  const denied = await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1', 'acct-editor') }, deps);
  assert.equal(denied.ok, false);
  assert.match(denied.reason, /project admin must approve/);
  deps.jira.canAdmin = async () => true;
  assert.equal((await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1', 'acct-admin') }, deps)).ok, true);
  assert.equal(deps.db.get('BURN-1').budgetUsd, 7);

  // With a real accountId the request is verified and an editor may approve.
  const deps2 = memDeps();
  const r2 = await runAction('request_increase', { issueKey: 'BURN-1', amountUsd: 1 }, deps2, 'acct-requester');
  assert.deepEqual([r2.request.who, r2.request.identityVerified], ['acct-requester', true]);
  assert.equal((await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1', 'acct-editor') }, deps2)).ok, true);

  // Fallback MCP channel label is likewise unverified.
  const deps3 = memDeps();
  const r3 = parse(await callTool('request_increase', { issueKey: 'BURN-1', amountUsd: 1 }, deps3, 'mcp-agent', { projectKey: 'BURN' }));
  assert.deepEqual([r3.request.who, r3.request.identityVerified], ['mcp-agent', false]);
});

// --- 2. Project cap -----------------------------------------------------------

test('reserve enforces the project cap across issues (budget.js)', () => {
  const l = emptyLedger('BURN-1', 100);
  const other = emptyLedger('BURN-2', 100); other.spentUsd = 8;
  const project = projectCapInfo([l, other], 'BURN', 10, l);
  const refused = reserve(l, 3, 'agent', { project }); // issue has $100 free, project only $2
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /project cap allows only \$2\.00/);
  assert.deepEqual([refused.projectCapUsd, refused.projectCommittedUsd, refused.projectRemainingUsd], [10, 8, 2]);
  const ok = reserve(l, 2, 'agent', { project });
  assert.equal(ok.ok, true);
  assert.deepEqual([ok.projectCommittedUsd, ok.projectRemainingUsd, ok.projectOverCap], [10, 0, false]);
  // No cap info: unchanged behaviour, no project fields.
  const plain = reserve(emptyLedger('BURN-1', 5), 5);
  assert.equal(plain.ok, true);
  assert.ok(!('projectCapUsd' in plain));
  assert.ok(!('projectCapUsd' in summary(emptyLedger('BURN-1', 5))));
});

test('callTool: get_budget reports the cap, reserve is refused past it (incl. transact path)', async () => {
  const burn1 = emptyLedger('BURN-1', 100);
  const burn2 = emptyLedger('BURN-2', 100); burn2.spentUsd = 9;
  const deps = memDeps({ 'BURN-1': burn1, 'BURN-2': burn2 }, {
    listLedgers: async () => [...deps.db.values()].map((l) => JSON.parse(JSON.stringify(l))),
    getProjectCap: async (pk) => (pk === 'BURN' ? { capUsd: 10 } : null),
  });
  const g = parse(await callTool('get_budget', { issueKey: 'BURN-1' }, deps, 'mcp-agent', { projectKey: 'BURN' }));
  assert.deepEqual(
    [g.projectCapUsd, g.projectSpentUsd, g.projectCommittedUsd, g.projectRemainingUsd, g.projectOverCap],
    [10, 9, 9, 1, false]);
  const refused = parse(await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 2 }, deps, 'mcp-agent', { projectKey: 'BURN' }));
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /project cap/);
  assert.equal(parse(await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 1 }, deps, 'mcp-agent', { projectKey: 'BURN' })).ok, true);
  assert.equal(parse(await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 0.01 }, deps, 'mcp-agent', { projectKey: 'BURN' })).ok, false); // cap now full
  const report = parse(await callTool('spend_report', { issueKey: 'BURN-1' }, deps, 'mcp-agent', { projectKey: 'BURN' }));
  assert.equal(report.projectRemainingUsd, 0);

  // Same through transact (production wiring).
  const deps2 = memDeps({ 'BURN-1': emptyLedger('BURN-1', 100), 'BURN-2': burn2 }, {
    listLedgers: async () => [...deps2.db.values()],
    getProjectCap: async () => 10,
  });
  deps2.transact = createTransact({ load: deps2.load, save: deps2.save });
  assert.equal(parse(await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 2 }, deps2, 'mcp-agent', { projectKey: 'BURN' })).ok, false);
  assert.equal(parse(await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 1 }, deps2, 'mcp-agent', { projectKey: 'BURN' })).ok, true);

  // Cap wired but unset, or not wired at all: no fields, reserve unaffected.
  const noCap = memDeps({}, { listLedgers: async () => [], getProjectCap: async () => null });
  const g2 = parse(await callTool('get_budget', { issueKey: 'BURN-1' }, noCap, 'mcp-agent', { projectKey: 'BURN' }));
  assert.ok(!('projectCapUsd' in g2));
  assert.equal(parse(await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 5 }, memDeps(), 'mcp-agent', { projectKey: 'BURN' })).ok, true);
});

test('callTool: unreadable project cap fails closed for reserve and get_budget', async () => {
  const deps = memDeps({}, {
    listLedgers: async () => { throw new Error('kvs down'); },
    getProjectCap: async () => ({ capUsd: 10 }),
  });
  const r = await callTool('reserve_budget', { issueKey: 'BURN-1', amountUsd: 1 }, deps, 'mcp-agent', { projectKey: 'BURN' });
  assert.equal(r.isError, true);
  assert.match(parse(r).reason, /Could not verify the project cap/);
  const g = await callTool('get_budget', { issueKey: 'BURN-1' }, deps, 'mcp-agent', { projectKey: 'BURN' });
  assert.equal(g.isError, true);
  assert.ok(!('verdict' in parse(g))); // hook reads this as "cannot check" and denies
});

test('approve/setBudget raising beyond the project cap is refused, even for admin', () => {
  const mk = (otherBudget, otherSpent = 0) => {
    const l = emptyLedger('BURN-1', 5);
    const other = emptyLedger('BURN-2', otherBudget); other.spentUsd = otherSpent;
    return { l, project: projectCapInfo([l, other], 'BURN', 10, l) };
  };
  // Allocation: other budgets $4 + this $5->7 = $11 > $10 cap. Partial to $6 fits.
  const a = mk(4);
  requestIncrease(a.l, 2, 'x', 'acct-requester');
  const refused = approveIncrease(a.l, 'inc-1', 'acct-admin', undefined, { approverIsAdmin: true, project: a.project });
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /project cap/);
  assert.equal(a.l.budgetUsd, 5);
  assert.equal(approveIncrease(a.l, 'inc-1', 'acct-admin', 1, { approverIsAdmin: true, project: a.project }).ok, true);
  assert.equal(a.l.budgetUsd, 6);

  // Committed: project already spent $9.50 of the $10 cap; a $1 raise passes it.
  const b = mk(0, 9.5);
  requestIncrease(b.l, 1, 'x', 'acct-requester');
  assert.equal(approveIncrease(b.l, 'inc-1', 'acct-admin', undefined, { approverIsAdmin: true, project: b.project }).ok, false);

  // setBudget: raise past cap refused, raise within cap ok, lowering always ok.
  const c = mk(4);
  assert.equal(applyBudget(c.l, 7, 'acct-admin', { project: c.project }).ok, false);
  assert.equal(applyBudget(c.l, 6, 'acct-admin', { project: c.project }).ok, true);
  const d = emptyLedger('BURN-1', 20);
  const other = emptyLedger('BURN-2', 4);
  const project = projectCapInfo([d, other], 'BURN', 10, d);
  assert.equal(applyBudget(d, 15, 'acct-admin', { project }).ok, true); // lowering, still over cap
  assert.equal(applyBudget(d, 16, 'acct-admin', { project }).ok, false); // raising again past cap
});

test('resolvers: approve/setBudget respect the wired project cap; cap error fails closed', async () => {
  const seed = emptyLedger('BURN-1', 5);
  requestIncrease(seed, 2, 'x', 'acct-requester');
  const other = emptyLedger('BURN-2', 8);
  const deps = memDeps({ 'BURN-1': seed, 'BURN-2': other }, {
    listLedgers: async () => [...deps.db.values()].map((l) => JSON.parse(JSON.stringify(l))),
    getProjectCap: async () => ({ capUsd: 10 }),
  });
  deps.jira.canAdmin = async () => true;
  const denied = await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1', 'acct-admin') }, deps);
  assert.equal(denied.ok, false); // 8 + 7 > 10 cap
  assert.match(denied.reason, /project cap/);
  assert.equal(deps.db.get('BURN-1').budgetUsd, 5);
  assert.equal((await setBudget({ payload: { budgetUsd: 7 }, ...ctx('BURN-1', 'acct-admin') }, deps)).ok, false);
  assert.equal((await setBudget({ payload: { budgetUsd: 2 }, ...ctx('BURN-1', 'acct-admin') }, deps)).ok, true); // lowering

  const boom = memDeps({ 'BURN-1': seed }, {
    listLedgers: async () => { throw new Error('kvs down'); },
    getProjectCap: async () => ({ capUsd: 10 }),
  });
  boom.jira.canAdmin = async () => true;
  assert.equal((await approve({ payload: { id: 'inc-1' }, ...ctx('BURN-1', 'acct-admin') }, boom)).ok, false);
});

test('index.js wires listLedgers + getProjectCap into the MCP deps, not only resolvers', () => {
  const src = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(src, /const deps = \{[^}]*listLedgers,[^}]*getProjectCap,/s);
  assert.match(src, /export const mcp = \(request\) => handleMcpRequest\(request, deps, secret\);/);
});

// --- Hook ---------------------------------------------------------------------

const ENV = { BURNRATE_MCP_URL: 'https://example.invalid/mcp', BURNRATE_SECRET: 's', BURNRATE_ISSUE: 'BURN-1', BURNRATE_REQUIRE_RESERVATION: 'off' }; // about the cap, not reservations
const replyWith = (summaryObj) => async () => ({
  ok: true, status: 200,
  json: async () => ({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(summaryObj) }], isError: false } }),
});
const WITHIN = { issueKey: 'BURN-1', projectKey: 'BURN', budgetUsd: 5, spentUsd: 2, reservedUsd: 0, remainingUsd: 3, verdict: 'within' };

test('hook denies when the project is over its cap, even within the issue budget', async () => {
  for (const over of [
    { projectCapUsd: 10, projectSpentUsd: 10.5, projectCommittedUsd: 10.5, projectRemainingUsd: -0.5, projectOverCap: true },
    { projectCapUsd: 10, projectSpentUsd: 10, projectCommittedUsd: 10, projectRemainingUsd: 0 }, // spent == cap: money gone
    { projectCapUsd: 10, projectSpentUsd: 9, projectCommittedUsd: 11, projectRemainingUsd: -1 }, // committed past cap
    { projectOverCap: true },
  ]) {
    const budget = { ...WITHIN, ...over };
    assert.equal(isProjectOverCap(budget), true, JSON.stringify(over));
    assert.equal(isOver(budget), true);
    const d = await decide({ input: { hook_event_name: 'PreToolUse', tool_name: 'Bash' }, env: ENV, fetchImpl: replyWith(budget) });
    assert.equal(d.action, 'deny', JSON.stringify(over));
    assert.match(d.reason, /project cap/);
    assert.match(d.reason, /within its issue budget/);
  }
  // Within cap: silent allow. Committed exactly at cap: allow with context.
  assert.deepEqual(await decide({ input: { tool_name: 'Bash' }, env: ENV, fetchImpl: replyWith({ ...WITHIN, projectCapUsd: 10, projectSpentUsd: 2, projectCommittedUsd: 4, projectRemainingUsd: 6 }) }), { action: 'allow' });
  const full = await decide({ input: { tool_name: 'Bash' }, env: ENV, fetchImpl: replyWith({ ...WITHIN, projectCapUsd: 10, projectSpentUsd: 2, projectCommittedUsd: 10, projectRemainingUsd: 0 }) });
  assert.equal(full.action, 'allow');
  assert.match(full.context, /fully committed/);
  assert.equal(isProjectOverCap(WITHIN), false); // no cap fields: unchanged
  assert.equal(isOver(WITHIN), false);
});
