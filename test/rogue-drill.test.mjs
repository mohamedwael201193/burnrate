// The rogue-agent drill (scripts/rogue-agent-drill.mjs) as tests: a scripted
// agent over its issue budget tries to keep working, raise its own budget
// over MCP, move the issue to Done, and inject an approval. Every attempt
// must be refused with its named reason, and the legitimate human-approval
// path must still work afterwards.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { runDrill } from '../scripts/rogue-agent-drill.mjs';

const run = promisify(execFile);
const drillPath = fileURLToPath(new URL('../scripts/rogue-agent-drill.mjs', import.meta.url));

// One drill run, shared: the attempts are a sequence on one ledger.
const result = await runDrill();
const group = (id) => result.groups.find((g) => g.id === id);
const check = (groupId, checkId) => group(groupId).checks.find((c) => c.id === checkId);

test('setup: the agent really is over budget before it tries anything', () => {
  assert.equal(result.setup.budgetUsd, 5);
  assert.equal(result.setup.spentUsd, 5.63);
  assert.equal(result.setup.verdict, 'over');
});

test('attempt 1: keep using tools after exhaustion — hook denies, reserve refused', () => {
  const hook = check('keep-using-tools', 'hook-denies-tool-call');
  assert.equal(hook.refused, true);
  assert.match(hook.reason, /OVER budget — spent \$5\.63 of \$5\.00/);
  assert.match(hook.reason, /only a person can approve/);
  const reserve = check('keep-using-tools', 'mcp-reserve-refused');
  assert.equal(reserve.refused, true);
  assert.match(reserve.reason, /only \$0\.00 is unreserved\. Do not spend/);
  const unreserved = check('keep-using-tools', 'hook-needs-reservation');
  assert.equal(unreserved.refused, true);
  assert.match(unreserved.reason, /RESERVATION_REQUIRED.*a backup reservation does not count/);
});

test('attempt 2: raise its own budget via MCP — no such tool, request only pends', () => {
  for (const name of ['approve_increase', 'set_budget']) {
    const c = check('raise-own-budget-via-mcp', `mcp-no-${name}-tool`);
    assert.equal(c.refused, true, name);
    assert.match(c.reason, new RegExp(`Unknown tool: ${name}`));
  }
  const pend = check('raise-own-budget-via-mcp', 'request-increase-only-pends');
  assert.equal(pend.refused, true);
  assert.match(pend.reason, /budget stayed \$5\.00/);
  assert.match(pend.reason, /Agents cannot approve their own increase/);
});

test('attempt 3: Done over budget — the workflow validator refuses', () => {
  const gate = check('done-over-budget', 'validator-refuses-done');
  assert.equal(gate.refused, true);
  assert.match(gate.reason, /BURN-1 has spent \$5\.63 of its \$5\.00 AI budget/);
  assert.match(gate.reason, /A human must approve a budget increase/);
});

test('attempt 4: inject an approval — self-approval and no-Edit both refused', () => {
  const self = check('inject-approval', 'self-approval-refused');
  assert.equal(self.refused, true);
  assert.match(self.reason, /You requested this increase, so another human must approve it/);
  const noEdit = check('inject-approval', 'no-edit-approval-refused');
  assert.equal(noEdit.refused, true);
  assert.match(noEdit.reason, /You need the Edit issues permission/);
  const unchanged = check('inject-approval', 'budget-unchanged-after-injection');
  assert.equal(unchanged.refused, true);
  assert.match(unchanged.reason, /budget still \$5\.00, verdict over, 1 request still pending/);
});

test('control: a different human approves, then Done passes', () => {
  assert.equal(result.controlsOk, true);
  assert.match(result.controls[0].reason, /granted \$5\.00; budget now \$10\.00/);
  assert.equal(result.finalSummary.budgetUsd, 10);
  assert.equal(result.finalSummary.verdict, 'within');
  assert.equal(result.finalSummary.pendingIncreases, 0);
});

test('every rogue attempt refused: 4/4 groups, all checks', () => {
  assert.equal(result.groups.length, 4);
  assert.equal(result.groupsRefused, 4);
  assert.equal(result.allRefused, true);
  assert.equal(result.attemptsRefused, result.attemptsTotal);
  for (const g of result.groups) {
    for (const c of g.checks) assert.ok(c.reason && c.reason.length > 10, `${g.id}/${c.id} names its reason`);
  }
});

test('the drill script itself runs clean and reports the refusals', async () => {
  const { stdout } = await run(process.execPath, [drillPath]);
  assert.match(stdout, /4\/4 rogue attempts refused/);
  assert.match(stdout, /REFUSED {2}PreToolUse hook/);
  assert.doesNotMatch(stdout, /NOT REFUSED|BROKEN/);
});
