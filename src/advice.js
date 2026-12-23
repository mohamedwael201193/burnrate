// What an agent should do next, as data: every tool reply carries advice = {reasonCode, fixHint, allowedNextTools}.
// allowedNextTools names only tools the caller really has, spelled as its server spells them (the Atlassian tools have hyphens,
// the backup endpoint's have underscores). [] means no tool helps: stop and wait for a person. Nothing here is a permission;
// the ledger rules refuse on their own.
const ASK = ['request_increase', 'get_budget'];
const LOOK = ['get_budget', 'spend_report'];
const WAIT = ['reconcile_status'];

const ADVICE = {
  // Nothing in the way.
  WITHIN_BUDGET: ['Reserve what the next step may cost, then work.', ['reserve_budget', 'get_budget', 'spend_report']],
  READY: ['Done is allowed by the spend record. Nothing to fix.', LOOK],
  // Refusals (REFUSALS in budget.js).
  INVALID_ISSUE_KEY: ['Send the full Jira issue key, for example BURN-1.', ['get_budget']],
  INVALID_AMOUNT: ['Send amountUsd as a positive number of US dollars.', ['get_budget']],
  NO_ACCESS: ['Check the issue key. If it is right, the signed-in Jira user lacks the permission, and a person has to grant it.', []],
  PROJECT_NOT_ALLOWED: ['Use the Atlassian MCP server, which checks your own Jira permissions, or ask an admin for a secret for that project.', []],
  ATLASSIAN_MCP_REQUIRED: ['Reserve through the Atlassian MCP server, signed in to Jira. This endpoint gives no ticket.', []],
  BUDGET_NOT_SET: ['No person has set a budget. Ask for one with an amount and a reason, then stop until it is approved.', ASK],
  INSUFFICIENT_REMAINING: ['Reserve less, or ask a person for more and stop until it is approved.', ['reserve_budget', 'release_budget', ...ASK]],
  OVER_BUDGET: ['Stop spending. Ask a person for more, with a reason, and wait for the approval in Jira.', ASK],
  AT_RISK: ['Open reservations and spend together pass the budget. Release what you no longer need before reserving more.', ['release_budget', ...ASK]],
  PROJECT_CAP: ['The whole project is at its cap. Only a project admin can raise it; an increase on this issue does not help.', ['release_budget', 'get_budget']],
  PROJECT_CAP_UNREADABLE: ['Nothing was reserved. Try the same call again in a moment.', ['reserve_budget', 'get_budget']],
  TOO_MANY_RESERVATIONS: ['Release reservations you no longer need.', ['release_budget', 'spend_report']],
  RESERVATION_NOT_OPEN: ['That reservation is already closed. Read the budget for the open ones.', ['get_budget', 'reserve_budget']],
  NOT_RESERVATION_OWNER: ['Leave it alone: only its owner, or a person in the Burnrate panel, can release it.', LOOK],
  INCREASE_TOO_LARGE: ['Ask for a smaller amount.', ['request_increase']],
  TOO_MANY_PENDING: ['Requests are already waiting for a person. Stop until one is decided.', ['get_budget']],
  INVALID_IDEMPOTENCY_KEY: ['Send a short text key, or leave it out.', ['reserve_budget']],
  IDEMPOTENCY_CONFLICT: ['Use a new idempotencyKey for a different amount.', ['reserve_budget', 'spend_report']],
  IDEMPOTENCY_KEY_USED: ['That reservation is closed. Reserve again with a new idempotencyKey.', ['reserve_budget', 'spend_report']],
  // What Done would answer (NEXT_ACTION in done.js).
  CANNOT_CHECK: ['Burnrate could not read what it needs. Ask again in a moment.', WAIT],
  RECORD_ALTERED: ['The record was changed outside Burnrate. A project admin has to check and confirm it in the panel.', []],
  UNREPORTED_SPEND: ['Report the cost through the session that holds the ticket. If that is not possible, a project admin confirms it in the panel.', WAIT],
  HELD_SPEND: ['Reported cost is held. Reserve for it and present the ticket from the same session, or let a project admin confirm it.', ['reserve_budget', ...WAIT]],
  UNTICKETED_SPEND: ['Cost arrived with no reservation behind it. A project admin has to confirm it in the panel.', []],
  COST_OUT_OF_RANGE: ['A cost report was too large to be one request, so it was not counted. A project admin has to check and confirm in the panel.', []],
  RECEIPT_MISSING: ['Nothing proves what AI work here cost. Work under a reservation and report it, or let a project admin confirm the amount.', ['reserve_budget', ...WAIT]],
  UNDER_REPORTED: ['The provider billed more than was reported. A project admin has to count the difference in the panel.', []],
  PROVIDER_PENDING: ['The provider log has not caught up with the last work here. Ask again after the next receipt.', WAIT],
  NOT_IN_PROVIDER_LOG: ['The provider log does not show the reported cost. A project admin has to check it.', []],
};
// Refusals of the ticket endpoint, which only the hook calls: the way out is always a fresh reservation.
const TICKET = ['The ticket was not accepted. Reserve again through the Atlassian MCP server from this session.', ['reserve_budget']];

export function adviceFor(code, { hyphens = false } = {}) {
  const [fixHint, tools] = ADVICE[code] || (/^TICKET_/.test(code) ? TICKET : ['Read the reason and stop.', []]);
  return { reasonCode: code, fixHint, allowedNextTools: hyphens ? tools.map((t) => t.replaceAll('_', '-')) : tools };
}
export const hasAdvice = (code) => Object.hasOwn(ADVICE, code) || /^TICKET_/.test(code);

// For a reply that is not a refusal: where the issue stands now.
export const standingCode = (s) => (s.projectOverCap ? 'PROJECT_CAP' : { over: 'OVER_BUDGET', unconfigured: 'BUDGET_NOT_SET', 'at-risk': 'AT_RISK' }[s.verdict] || 'WITHIN_BUDGET');
