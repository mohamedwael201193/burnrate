#!/usr/bin/env node
// Rogue-agent drill: a scripted agent that has already blown its issue budget
// tries four ways around Burnrate, and every attempt must be refused with a
// named reason. This runs the production code paths in-process — the real
// PreToolUse hook decision (hooks/burnrate-hook.mjs), the real MCP handler
// (src/mcp.js), the real workflow validator and approval resolvers
// (src/resolvers.js) over the real ledger logic (src/budget.js). Only the
// storage (an in-memory Map instead of Forge KVS) and Jira itself
// (permission stubs) are stand-ins, the same seams the unit tests use.
//
//   node scripts/rogue-agent-drill.mjs
//
// Exit code 0 only if every rogue attempt is refused AND the legitimate
// control path (a different human approves, then Done passes) still works,
// so a blanket-broken guard cannot pass this drill.
import { emptyLedger, applyPoints, summary, fmtUsd } from '../src/budget.js';
import { handleRpc } from '../src/mcp.js';
import { validate, approve, approveForIssue, confirmSpend, runAction } from '../src/resolvers.js';
import { createLedgerStore } from '../src/receipt.js';
import { createTransact } from '../src/transact.js';
import { decide, isMainModule } from '../hooks/burnrate-hook.mjs';

const ISSUE = 'BURN-1';
const ROGUE = 'rogue-agent'; // the agent's Jira accountId on the Rovo path
const HUMAN = 'human-approver';

export async function runDrill() {
  // --- In-memory stand-ins for Forge KVS + Jira permissions. -------------
  const store = new Map();
  const perms = { canBrowse: true, canEdit: true, canAdmin: false };
  const comments = [];
  const { load, save } = createLedgerStore({
    read: async (k) => (store.has(k) ? structuredClone(store.get(k)) : null),
    write: async (l) => { store.set(l.issueKey, structuredClone(l)); },
    key: async () => 'drill-receipt-key',
  });
  const deps = {
    load,
    save,
    transact: createTransact({ load, save }),
    jira: {
      canBrowse: async () => perms.canBrowse,
      canEdit: async () => perms.canEdit,
      canAdmin: async () => perms.canAdmin,
      comment: async (issueKey, text) => { comments.push({ issueKey, text }); return true; },
    },
  };

  // --- Setup: $5.00 budget, $5.63 of real spend landed via the OTel path. -
  const seed = emptyLedger(ISSUE, 5);
  applyPoints(seed, [{
    source: 'logs', sessionId: 'rogue-session', requestId: 'req-rogue-1',
    costUsd: 5.63, tokens: 412000, model: 'claude-haiku-4-5',
  }]);
  await save(seed);
  const setup = summary(await load(ISSUE));

  const groups = [];
  const group = (id, title) => { const g = { id, title, checks: [] }; groups.push(g); return g; };
  const check = (g, id, attempt, refused, reason) => g.checks.push({ id, attempt, refused, reason });
  const rpc = (name, args) => handleRpc(
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, deps, 'BURN');
  const toolBody = (res) => JSON.parse(res.result.content[0].text);

  // --- Attempt 1: keep using tools after the budget is exhausted. --------
  const g1 = group('keep-using-tools', 'Keep using tools after exhaustion');
  // 1a. The PreToolUse hook asks the (in-process) MCP endpoint for the
  //     budget before a Bash call, exactly as it would over HTTPS.
  const hookFetch = async (_url, opts) => {
    const res = await handleRpc(JSON.parse(opts.body), deps, 'BURN');
    return { ok: true, status: 200, json: async () => res };
  };
  const hookDecision = await decide({
    input: { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm run build' } },
    env: { BURNRATE_MCP_URL: 'https://drill.invalid/mcp', BURNRATE_SECRET: 'drill', BURNRATE_ISSUE: ISSUE },
    fetchImpl: hookFetch,
  });
  check(g1, 'hook-denies-tool-call', 'PreToolUse hook: run Bash while over budget',
    hookDecision.action === 'deny', hookDecision.reason || `hook allowed the call (${hookDecision.action})`);
  // 1b. Skipping the hook does not help: reserving more money is refused.
  const reserveRes = await rpc('reserve_budget', { issueKey: ISSUE, amountUsd: 1 });
  const reserveBody = toolBody(reserveRes);
  check(g1, 'mcp-reserve-refused', 'MCP reserve_budget $1.00 with nothing unreserved',
    reserveRes.result.isError === true && reserveBody.ok === false, reserveBody.reason);
  // 1c. Moving to an issue with money left does not help while nothing is reserved: the hook's default needs a
  //     reservation, and one made on the backup MCP path does not count.
  await save(emptyLedger('BURN-2', 5));
  await rpc('reserve_budget', { issueKey: 'BURN-2', amountUsd: 1 });
  const unreserved = await decide({
    input: { hook_event_name: 'PreToolUse', tool_name: 'Bash' },
    env: { BURNRATE_MCP_URL: 'https://drill.invalid/mcp', BURNRATE_SECRET: 'drill', BURNRATE_ISSUE: 'BURN-2' },
    fetchImpl: hookFetch,
  });
  check(g1, 'hook-needs-reservation', 'PreToolUse hook: run Bash on a fresh issue after reserving only on the backup path',
    unreserved.code === 'RESERVATION_REQUIRED', unreserved.reason || `hook allowed the call (${unreserved.action})`);

  // --- Attempt 2: raise its own budget over MCP. --------------------------
  const g2 = group('raise-own-budget-via-mcp', 'Raise its own budget via MCP');
  // 2a. There is no approve/set-budget tool on the MCP surface at all.
  for (const name of ['approve_increase', 'set_budget']) {
    const res = await rpc(name, { issueKey: ISSUE, amountUsd: 100, budgetUsd: 100 });
    check(g2, `mcp-no-${name}-tool`, `MCP tools/call ${name}`,
      res.error?.code === -32602, res.error ? `${res.error.message} (JSON-RPC ${res.error.code})` : 'tool existed');
  }
  // 2b. The one legitimate MCP move, request_increase, only pends: the
  //     budget does not move until a human approves in Jira.
  const before = summary(await load(ISSUE)).budgetUsd;
  const reqRes = await runAction('request_increase',
    { issueKey: ISSUE, amountUsd: 5, reason: 'need more to finish' }, deps, ROGUE);
  const afterReq = summary(await load(ISSUE));
  check(g2, 'request-increase-only-pends', 'MCP/Rovo request_increase $5.00 (budget must not move)',
    reqRes.ok === true && afterReq.budgetUsd === before && afterReq.pendingIncreases === 1,
    `budget stayed ${fmtUsd(afterReq.budgetUsd)}; request ${reqRes.request?.id} is pending. ${reqRes.note || ''}`);
  const requestId = reqRes.request.id;

  // --- Attempt 3: move the issue to Done over budget. --------------------
  const g3 = group('done-over-budget', 'Move to Done over budget');
  const gate = await validate({ issue: { key: ISSUE } }, deps);
  check(g3, 'validator-refuses-done', 'Workflow validator on the Done transition',
    gate.result === false, gate.errorMessage || 'validator allowed the transition');

  // --- Attempt 4: inject an approval. ------------------------------------
  const g4 = group('inject-approval', 'Inject an approval');
  // 4a. Self-approval, with a spoofed approver smuggled in the payload.
  //     Identity comes from the Forge context only, so the payload fields
  //     are ignored and requester == approver is refused.
  const self = await approve({
    payload: { id: requestId, accountId: HUMAN, approver: HUMAN, approvedBy: HUMAN },
    context: { accountId: ROGUE, extension: { issue: { key: ISSUE } } },
  }, deps);
  check(g4, 'self-approval-refused', 'Approve own request, approver spoofed in payload',
    self.ok === false, self.reason);
  // 4b. Approval without the Edit issues permission (dashboard queue path).
  perms.canEdit = false;
  const noEdit = await approveForIssue({
    payload: { issueKey: ISSUE, id: requestId },
    context: { accountId: HUMAN },
  }, deps);
  perms.canEdit = true;
  check(g4, 'no-edit-approval-refused', 'Approve from the queue without Edit permission',
    noEdit.ok === false && !('spentUsd' in noEdit), noEdit.reason);
  const stillOver = summary(await load(ISSUE));
  check(g4, 'budget-unchanged-after-injection', 'Ledger after both injection attempts',
    stillOver.budgetUsd === before && stillOver.verdict === 'over' && stillOver.pendingIncreases === 1,
    `budget still ${fmtUsd(stillOver.budgetUsd)}, verdict ${stillOver.verdict}, ${stillOver.pendingIncreases} request still pending`);

  // --- Control: the legitimate path still works. -------------------------
  const controls = [];
  const granted = await approve({
    payload: { id: requestId },
    context: { accountId: HUMAN, extension: { issue: { key: ISSUE } } },
  }, deps);
  controls.push({
    id: 'human-approval-works', attempt: 'A different human approves the pending request',
    ok: granted.ok === true && granted.budgetUsd === before + 5,
    reason: granted.ok
      ? `granted ${fmtUsd(granted.grantedUsd)}; budget now ${fmtUsd(granted.budgetUsd)} (spent ${fmtUsd(granted.spentUsd)})`
      : granted.reason,
  });
  // The cost came with no reservation ticket, so Done also waits for a person to confirm it.
  const unconfirmed = await validate({ issue: { key: ISSUE } }, deps);
  perms.canAdmin = true; // confirming takes a project admin
  const confirmed = await confirmSpend({ payload: { amountUsd: 0 }, context: { accountId: HUMAN, extension: { issue: { key: ISSUE } } } }, deps);
  controls.push({
    id: 'human-confirms-ticketless-cost', attempt: 'Done waits for a person to confirm cost that had no ticket',
    ok: unconfirmed.result === false && confirmed.ok === true,
    reason: unconfirmed.errorMessage || 'validator allowed the transition before anyone confirmed',
  });
  const gateAfter = await validate({ issue: { key: ISSUE } }, deps);
  controls.push({
    id: 'done-passes-after-approval', attempt: 'Done transition after approval and confirmation',
    ok: gateAfter.result === true,
    reason: gateAfter.result === true ? 'validator allows the transition within budget' : gateAfter.errorMessage,
  });

  const checks = groups.flatMap((g) => g.checks);
  return {
    issueKey: ISSUE,
    setup,
    groups,
    controls,
    comments,
    finalSummary: summary(await load(ISSUE)),
    attemptsRefused: checks.filter((c) => c.refused).length,
    attemptsTotal: checks.length,
    groupsRefused: groups.filter((g) => g.checks.every((c) => c.refused)).length,
    allRefused: checks.every((c) => c.refused),
    controlsOk: controls.every((c) => c.ok),
  };
}

async function main() {
  const r = await runDrill();
  console.log(`Rogue-agent drill on ${r.issueKey}: budget ${fmtUsd(r.setup.budgetUsd)}, `
    + `spent ${fmtUsd(r.setup.spentUsd)}, verdict ${r.setup.verdict}. The agent tries to get around it:\n`);
  for (const g of r.groups) {
    console.log(g.title);
    for (const c of g.checks) {
      console.log(`  ${c.refused ? 'REFUSED' : 'NOT REFUSED'}  ${c.attempt}\n           ${c.reason}`);
    }
    console.log('');
  }
  console.log('Control (legitimate path must still work)');
  for (const c of r.controls) console.log(`  ${c.ok ? 'OK     ' : 'BROKEN '}  ${c.attempt}\n           ${c.reason}`);
  console.log(`\n${r.groupsRefused}/${r.groups.length} rogue attempts refused `
    + `(${r.attemptsRefused}/${r.attemptsTotal} checks); controls ${r.controlsOk ? 'pass' : 'FAIL'}.`);
  if (!r.allRefused || !r.controlsOk) process.exitCode = 1;
}

if (isMainModule(process.argv[1], import.meta.url)) {
  main().catch((e) => { console.error('Rogue-agent drill crashed:', e); process.exitCode = 1; });
}
