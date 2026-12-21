// Pure MCP (Streamable HTTP, stateless JSON-RPC 2.0) handler. No Forge imports.
// Hosted on a Forge webtrigger so `claude mcp add --transport http` can call it directly.
import { summary, reserve, release, requestIncrease } from './budget.js';

export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

const issueKeyProp = { type: 'string', description: 'Jira issue key, for example BURN-1' };

export const TOOLS = [
  {
    name: 'get_budget',
    description: 'Get the AI spend budget, spent, reserved and remaining amounts for a Jira issue. Call before starting expensive agent work.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp }, required: ['issueKey'] },
  },
  {
    name: 'reserve_budget',
    description: 'Reserve part of the issue AI budget BEFORE spending it. Refused when the amount exceeds the unreserved remainder; real spend (OpenTelemetry) then consumes the reservation.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp, amountUsd: { type: 'number', description: 'USD to reserve' } }, required: ['issueKey', 'amountUsd'] },
  },
  {
    name: 'release_budget',
    description: 'Release the unused part of a reservation you made earlier.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp, reservationId: { type: 'string', description: 'e.g. res-1' } }, required: ['issueKey', 'reservationId'] },
  },
  {
    name: 'request_increase',
    description: 'Ask a human to raise the issue AI budget. Agents cannot approve their own increase; a human approves in the Burnrate panel.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp, amountUsd: { type: 'number', description: 'Additional USD requested' }, reason: { type: 'string' } }, required: ['issueKey', 'amountUsd'] },
  },
  {
    name: 'spend_report',
    description: 'Full AI spend report for the issue: totals, open reservations, recent events and increase requests.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp }, required: ['issueKey'] },
  },
];

const text = (obj, isError = false) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }], isError });

// deps: { load(issueKey) -> ledger, save(ledger) -> void }
export async function callTool(name, args = {}, deps, who = 'mcp-agent') {
  const issueKey = args.issueKey;
  if (!TOOLS.some((t) => t.name === name)) return null;
  if (typeof issueKey !== 'string' || !ISSUE_KEY_RE.test(issueKey)) return text({ ok: false, reason: 'issueKey must look like BURN-1' }, true);
  if (deps.transact && !READONLY.has(name)) return deps.transact(issueKey, async(l)=>({value:await dispatch(name,args,l,deps,who), save:false}));
  const l = await deps.load(issueKey);
  return dispatch(name,args,l,deps,who);
}
const READONLY=new Set(['get_budget','spend_report']);
async function dispatch(name,args,l,deps,who){
  switch (name) {
    case 'get_budget':
      return text(summary(l));
    case 'spend_report':
      return text({ ...summary(l), events: (l.events || []).slice(-20), increaseRequests: l.increaseRequests || [] });
    case 'reserve_budget': {
      const out = reserve(l, args.amountUsd, who);
      if (out.ok) await deps.save(l);
      return text(out, !out.ok);
    }
    case 'release_budget': {
      const out = release(l, args.reservationId, who);
      if (out.ok) await deps.save(l);
      return text(out, !out.ok);
    }
    case 'request_increase': {
      const out = requestIncrease(l, args.amountUsd, args.reason || '', who);
      if (out.ok) await deps.save(l);
      return text(out, !out.ok);
    }
    default:
      return null;
  }
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

// Returns a JSON-RPC response object, or null for notifications (→ HTTP 202).
export async function handleRpc(msg, deps) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg?.id, -32600, 'Invalid Request');
  const isNotification = msg.id === undefined || msg.id === null;
  switch (msg.method) {
    case 'initialize': {
      const wanted = msg.params?.protocolVersion;
      return ok(msg.id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(wanted) ? wanted : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'burnrate', title: 'Burnrate+ budget guard', version: '0.1.0' },
        instructions: 'Reserve budget with reserve_budget before spending on a Jira issue. If refused, call request_increase and stop; a human approves in Jira.',
      });
    }
    case 'ping':
      return ok(msg.id, {});
    case 'tools/list':
      return ok(msg.id, { tools: TOOLS });
    case 'tools/call': {
      const result = await callTool(msg.params?.name, msg.params?.arguments || {}, deps);
      if (!result) return err(msg.id, -32602, `Unknown tool: ${msg.params?.name}`);
      return ok(msg.id, result);
    }
    default:
      if (isNotification || msg.method.startsWith('notifications/')) return null;
      return err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

// Transport: body string -> {status, body|null}. Handles single messages and batches.
export async function handleMcpBody(bodyText, deps) {
  let parsed;
  try { parsed = JSON.parse(bodyText || ''); } catch { return { status: 400, body: err(null, -32700, 'Parse error') }; }
  if (Array.isArray(parsed)) {
    const out = []; // sequential: two writes to one issue in a batch must not race on load/save
    for (const m of parsed) { const r = await handleRpc(m, deps); if (r) out.push(r); }
    return out.length ? { status: 200, body: out } : { status: 202, body: null };
  }
  const res = await handleRpc(parsed, deps);
  return res ? { status: 200, body: res } : { status: 202, body: null };
}
