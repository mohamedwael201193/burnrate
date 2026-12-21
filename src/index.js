import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import Resolver from '@forge/resolver';
import { emptyLedger, approveIncrease, summary, verdict } from './budget.js';
import { handleIngest, handleMcpRequest } from './ingest.js';
import { callTool } from './mcp.js';

const key = (issueKey) => `ledger:${issueKey}`;

// NOTE: read-modify-write on one KVS key per issue. Concurrent writers to the same issue can lose an update;
// acceptable for one agent session per ticket (documented limitation).
const deps = {
  async load(issueKey) {
    return (await kvs.get(key(issueKey))) || emptyLedger(issueKey);
  },
  async save(ledger) {
    await kvs.set(key(ledger.issueKey), ledger);
    // Mirror the verdict to an issue property so it is visible/auditable in Jira.
    try {
      await api.asApp().requestJira(route`/rest/api/3/issue/${ledger.issueKey}/properties/burnrate`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(summary(ledger)),
      });
    } catch (e) {
      console.log('issue property mirror failed', String(e));
    }
  },
};

// Shared secret: `forge variables set --encrypt BURNRATE_SECRET <value> -e <env>`.
const secret = () => process.env.BURNRATE_SECRET;

// --- Webtrigger 1: Claude Code OTel exporter POSTs OTLP http/json metrics here.
export const ingest = (request) => handleIngest(request, deps, secret());

// --- Webtrigger 2: MCP Streamable-HTTP (stateless JSON-RPC) for `claude mcp add --transport http`.
export const mcp = (request) => handleMcpRequest(request, deps, secret());

// --- rovo:mcp actions (Rovo/Atlassian MCP path; same tool logic).
const viaAction = (name, who = 'rovo-mcp') => async (payload) => {
  const out = await callTool(name, payload, deps, who);
  return JSON.parse(out.content[0].text);
};
export const getBudget = viaAction('get_budget');
export const reserveBudget = viaAction('reserve_budget');
export const releaseBudget = viaAction('release_budget');
export const requestIncreaseAction = viaAction('request_increase');
export const spendReport = viaAction('spend_report');

// --- Workflow validator: refuse the transition while the issue is over budget.
export async function validate(args) {
  const issueKey = args?.issue?.key;
  if (!issueKey) return { result: true };
  const ledger = await deps.load(issueKey);
  if (verdict(ledger) === 'over') {
    return {
      result: false,
      errorMessage: `Burnrate: ${issueKey} has spent $${ledger.spentUsd.toFixed(2)} of its $${ledger.budgetUsd.toFixed(2)} AI budget. A human must approve a budget increase in the Burnrate panel before this can move on.`,
    };
  }
  return { result: true };
}

// --- Issue panel resolver (minimal; the final UI is built separately).
const resolver = new Resolver();
resolver.define('getLedger', async ({ context }) => {
  const l = await deps.load(context?.extension?.issue?.key);
  return { ...summary(l), events: (l.events || []).slice(-10), increaseRequests: l.increaseRequests || [] };
});
resolver.define('setBudget', async ({ payload, context }) => {
  const l = await deps.load(context?.extension?.issue?.key);
  const v = Number(payload.budgetUsd);
  if (!Number.isFinite(v) || v < 0) return { ok: false, reason: 'budget must be >= 0', ...summary(l) };
  l.budgetUsd = v;
  await deps.save(l);
  return summary(l);
});
// Human-only: the approver is the Jira user clicking in the panel. Not reachable from MCP/webtrigger.
resolver.define('approve', async ({ payload, context }) => {
  const l = await deps.load(context?.extension?.issue?.key);
  const out = approveIncrease(l, payload.id, context?.accountId || 'human');
  if (out.ok) await deps.save(l);
  return out;
});
export const panelResolver = resolver.getDefinitions();
