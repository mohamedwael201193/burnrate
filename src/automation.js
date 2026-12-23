// Jira Automation actions. A rule gets the facts, can stop on them, or can ask a person for more budget. Neither action
// approves or confirms anything. They run as the person whose connection the rule uses, through the same permission check
// as the MCP tools (runAction): Browse to check, Edit to ask.
import { statusOf } from './property.js';
import { runAction } from './resolvers.js';

// Automation stops the rule and shows the message in its audit log for this shape; a thrown error shows only a generic one.
const stop = (message) => ({ errors: [{ message }] });
// Atlassian's page shows the inputs both bare and under `payload`.
const inputsOf = (p) => (p?.payload && typeof p.payload === 'object' ? p.payload : p) || {};
const keyOf = (input) => String(input.workItemKey ?? '').trim().toUpperCase();
const isTrue = (v) => v === true || String(v).trim().toLowerCase() === 'true';

export async function checkTicketBudget(payload, deps, context) {
  const input = inputsOf(payload);
  const out = await runAction('reconcile_status', { issueKey: keyOf(input) }, deps, context);
  if (!out.ok) return stop(`Burnrate: ${out.reason}`);
  if (out.code === 'CANNOT_CHECK') return stop(out.reason);
  if (isTrue(input.stopWhenRefused) && !out.doneAllowed) return stop(out.reason);
  return {
    status: statusOf(out),
    doneAllowed: out.doneAllowed,
    spentUsd: out.spentUsd,
    budgetUsd: out.budgetUsd,
    heldUsd: out.heldUsd,
    reason: out.reason || `Burnrate would let ${out.issueKey} move to Done.`,
  };
}

export async function askForBudget(payload, deps, context) {
  const input = inputsOf(payload);
  const reason = `Jira Automation: ${String(input.reason ?? '').trim() || 'a rule asked for more AI budget'}`;
  const out = await runAction('request_increase', { issueKey: keyOf(input), amountUsd: input.amountUsd, reason }, deps, context);
  if (!out.ok) return stop(`Burnrate: ${out.reason}`);
  return { requestId: out.request.id, amountUsd: out.request.amountUsd, alreadyWaiting: out.deduped === true, result: `Waiting for a person: ${out.issueKey} asks for more AI budget.` };
}
