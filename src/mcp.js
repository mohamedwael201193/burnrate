// Pure MCP (Streamable HTTP, stateless JSON-RPC 2.0) handler. No Forge imports.
// Hosted on the hook's Forge webtrigger, as the way for a stopped agent to read its budget and ask for more while the Atlassian
// MCP server is out of reach. Where the site requires spend tickets it reserves nothing: that takes a signed-in Jira user.
import { summary, reportedUsd, reserve, release, requestIncrease, forecast, fmtUsd, holdsSample, refusal, heldPhrase, projectKeyOf, MAX_IDEMPOTENCY_KEY } from './budget.js';
import { mintTicket } from './ticket.js';
import { inProject, loadProjectCapInfo } from './project.js';
import { doneRulesOf, doneStatus, providerFor } from './done.js';
import { compareProperty } from './property.js';
import { adviceFor, standingCode } from './advice.js';
import { ID_FIELDS, isAccount } from './privacy.js';

export { loadProjectCapInfo };

export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

const issueKeyProp = { type: 'string', description: 'Jira issue key, for example BURN-1' };

// Annotations are hints for the client's prompts (MCP spec: clients treat them as untrusted).
// Nothing here is enforced by them; the ledger rules in budget.js are what refuses.
const READ = { readOnlyHint: true, openWorldHint: false };
const ADD = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

export const TOOLS = [
  {
    name: 'get_budget',
    title: 'Get AI budget',
    annotations: READ,
    description: 'Get the AI spend budget, spent, reserved and remaining amounts for a Jira issue. Call before starting expensive agent work.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp }, required: ['issueKey'] },
  },
  {
    name: 'reserve_budget',
    title: 'Reserve AI budget',
    annotations: ADD,
    description: 'Reserve part of the issue AI budget BEFORE spending it. Refused when the amount exceeds the unreserved remainder, or when no human has set a budget for the issue yet; real spend (OpenTelemetry) then consumes the reservation. Through the Atlassian MCP server the reply carries a one-time ticket that binds the reservation to the session that presents it. Send an idempotencyKey so that a retry returns the same reservation instead of holding the money twice.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp, amountUsd: { type: 'number', description: 'USD to reserve' }, idempotencyKey: { type: 'string', maxLength: MAX_IDEMPOTENCY_KEY, description: 'Optional. A value unique to this reservation; repeat it when retrying the same call.' } }, required: ['issueKey', 'amountUsd'] },
  },
  {
    name: 'release_budget',
    title: 'Release AI budget reservation',
    // Ends a hold for good (reserving again may be refused), and a second call changes nothing.
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    description: 'Release the unused part of a reservation you made earlier.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp, reservationId: { type: 'string', description: 'e.g. res-1' } }, required: ['issueKey', 'reservationId'] },
  },
  {
    name: 'request_increase',
    title: 'Request budget increase',
    annotations: ADD,
    description: 'Ask a human to raise the issue AI budget. Agents cannot approve their own increase; a human approves in the Burnrate panel.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp, amountUsd: { type: 'number', description: 'Additional USD requested' }, reason: { type: 'string' } }, required: ['issueKey', 'amountUsd'] },
  },
  {
    name: 'spend_report',
    title: 'AI spend report',
    annotations: READ,
    description: 'Full AI spend report for the issue: totals, open reservations, recent events and increase requests.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp }, required: ['issueKey'] },
  },
  {
    name: 'reconcile_status',
    title: 'Check the spend record',
    annotations: READ,
    description: 'Ask the server whether Done would be allowed on a Jira issue and why not. Checks the signed spend record in Forge storage, compares the reported cost with the usage receipt signed by the organisation\'s gateway or provider log, and compares it with the copy on the Jira issue property, which anyone who can edit the issue can change. Read-only: it repairs and confirms nothing.',
    inputSchema: { type: 'object', properties: { issueKey: issueKeyProp }, required: ['issueKey'] },
  },
];

// The same payload twice: as text for older clients, as structuredContent for clients that read it.
// Parsed back from the text so the two can never differ and neither holds a live ledger object.
// Every reply says what to do next (src/advice.js). On the backup path there is no Jira user, so no account ID goes out either.
const reader = (atlassian) => ({
  say(obj, isError = false) {
    const code = obj.code || (obj.receipt?.signature ? 'READY' : standingCode(obj));
    return text({ ...obj, advice: adviceFor(code, { hyphens: atlassian }) }, isError, atlassian ? undefined : (k, v) => (ID_FIELDS.has(k) && isAccount(v) ? 'a-jira-account' : v));
  },
});
const text = (obj, isError = false, replacer) => {
  const json = JSON.stringify(obj, replacer, 2);
  return { content: [{ type: 'text', text: json }], structuredContent: JSON.parse(json), isError };
};

// deps: { load, save, transact?, listLedgers?, getProjectCap?, jira?: { comment?(issueKey, text) } }
// — writes always go through transact when provided (production), so concurrent instances
// cannot lose each other's updates. When listLedgers + getProjectCap are both wired
// (production, see index.js) the project cap is enforced in reserve_budget and reported
// in get_budget/spend_report summaries; without them behaviour is unchanged.
// A successful request_increase posts one Jira comment when wired (index.js asApp),
// fail-soft: a comment failure never fails the tool call.
export const READONLY = new Set(['get_budget', 'spend_report', 'reconcile_status']);

const capCheckFailed = (error, say) => say(refusal('PROJECT_CAP_UNREADABLE',
  `Could not verify the project cap (${String(error?.message || error)}), so this was refused rather than risk passing the cap. Retry.`), true);

export async function callTool(name, args, deps, who = 'mcp-agent', opts = {}) {
  args = args && typeof args === 'object' ? args : {};
  const issueKey = args.issueKey;
  if (!TOOLS.some((t) => t.name === name)) return null;
  const atlassian = opts.via === 'atlassian';
  const { say } = reader(atlassian);
  if (typeof issueKey !== 'string' || !ISSUE_KEY_RE.test(issueKey)) return say(refusal('INVALID_ISSUE_KEY', 'issueKey must look like BURN-1'), true);
  // On the Atlassian path Jira has already answered for the signed-in user (runAction). Everyone else needs a project: a call
  // that names none may touch nothing.
  if (!atlassian && projectKeyOf(issueKey) !== opts.projectKey) {
    return say(refusal('PROJECT_NOT_ALLOWED', `This secret is for project ${opts.projectKey || 'none'}, so it cannot be used for ${issueKey}.`), true);
  }
  // ticketsRequired travels with the replies an agent reads before spending. Unreadable settings leave it out; ingest,
  // which enforces the rule, refuses to write without them.
  let extra = {};
  if (typeof deps.getSettings === 'function' && (READONLY.has(name) || name === 'reserve_budget')) {
    try { extra = { ticketsRequired: (await deps.getSettings())?.ticketsRequired === true }; } catch { /* left out */ }
  }
  // A reservation made here has no Jira user and no ticket, so on such a site no cost could ever count against it.
  if (!atlassian && name === 'reserve_budget' && extra.ticketsRequired) {
    return say(refusal('ATLASSIAN_MCP_REQUIRED', 'This site requires spend tickets, and only the Atlassian MCP server gives them. Reserve with reserve-budget there.'), true);
  }
  if (name === 'reconcile_status') return say(await reconcileStatus(await deps.load(issueKey), deps));
  const run = (l, project) => dispatch(name, args, l, who, opts, project, extra, say);
  let out;
  if (READONLY.has(name)) {
    const l = await deps.load(issueKey);
    const { project, error } = await loadProjectCapInfo(deps, issueKey, l);
    out = error ? capCheckFailed(error, say) : run(l, project);
  } else if (deps.transact) {
    // Cap snapshot taken inside the per-issue transaction so it is as fresh as this issue's ledger.
    // With a cap set, a reserve also waits its turn in the project: two issues must not both take the last of it.
    const work = () => deps.transact(issueKey, async (l) => {
      const { project, error } = await loadProjectCapInfo(deps, issueKey, l);
      if (error && name === 'reserve_budget') return { value: capCheckFailed(error, say) };
      return { value: run(l, project) };
    });
    out = name === 'reserve_budget' ? await inProject(deps, issueKey, work) : await work();
  } else {
    const l = await deps.load(issueKey);
    const { project, error } = await loadProjectCapInfo(deps, issueKey, l);
    if (error && name === 'reserve_budget') return capCheckFailed(error, say);
    const before = JSON.stringify(l);
    out = run(l, project);
    if (JSON.stringify(l) !== before) await deps.save(l); // also persists expiry on a refused op
  }
  if (name === 'request_increase' && typeof deps.jira?.comment === 'function') {
    try {
      const r = JSON.parse(out.content[0].text);
      if (r.ok && !r.deduped && !holdsSample(r)) { // a deduped identical ask already has its comment; sample issues get none
        await deps.jira.comment(issueKey,
          `Burnrate: an agent requested a ${fmtUsd(r.request.amountUsd)} AI budget increase for ${issueKey}` +
          `${r.request.reason ? ` — ${r.request.reason}` : ''}. ` +
          `Spent ${fmtUsd(r.spentUsd)} of ${fmtUsd(r.budgetUsd)}${r.heldUsd > 0 ? `, and another ${fmtUsd(r.heldUsd)} was reported ${heldPhrase(r)}` : ''}. A human can approve, partially approve, or reject it in the Burnrate panel/dashboard.`);
      }
    } catch { /* comment is best-effort */ }
  }
  return out;
}

// What Done would answer, where that rests, and whether Jira's copy of the figures still says the same.
async function reconcileStatus(l, deps) {
  const { project, ...done } = await doneStatus(l, deps);
  const s = summary(l);
  let property = { state: 'unreadable', differs: [] };
  if (typeof deps.jira?.getProperty === 'function') {
    try { property = compareProperty(await deps.jira.getProperty(l.issueKey), l); } catch { /* unreadable */ }
  }
  const signature = l.sealCheck === 'none' ? 'unsigned' : l.sealCheck || 'unchecked';
  return {
    ok: true, issueKey: l.issueKey, ...done,
    receipt: { signature, basis: s.proof.basis, proven: s.proof.proven && signature === 'valid', seq: s.proof.seq, at: s.proof.at },
    spentUsd: s.spentUsd, budgetUsd: s.budgetUsd, heldUsd: s.heldUsd, unticketedUsd: s.proof.unticketedUsd, unreportedReservations: s.unreported?.reservations.length || 0,
    provider: await providerStatus(l, s, done.code, deps),
    property,
  };
}

// The agents' figure beside the provider's. verified is null when no signed receipt has named this issue.
async function providerStatus(l, s, code, deps) {
  const rules = await doneRulesOf(deps);
  let coverage = null;
  try { coverage = await providerFor(deps, rules); } catch { /* doneStatus has already said it cannot check */ }
  return {
    required: rules.spendProof === 'provider',
    state: { UNDER_REPORTED: 'under-reported', PROVIDER_PENDING: 'pending', NOT_IN_PROVIDER_LOG: 'not-in-log' }[code] || (s.verified ? 'match' : 'none'),
    reportedUsd: reportedUsd(l), verifiedUsd: s.verified?.usd ?? null, unreportedUsd: s.gapUsd,
    source: s.verified?.source ?? null, through: coverage?.through ?? s.verified?.through ?? null,
  };
}

// Pure mutation/read on an already-loaded ledger. Never saves: the caller owns persistence.
function dispatch(name, args, l, who, opts, project, extra, say) {
  switch (name) {
    case 'get_budget':
      return say({ ...summary(l, project), ...extra });
    case 'spend_report':
      return say({ ...summary(l, project), ...extra, forecast: forecast(l), events: (l.events || []).slice(-20), increaseRequests: (l.increaseRequests || []).slice(-20) });
    case 'reserve_budget': {
      const out = reserve(l, args.amountUsd, who, { project, via: opts.via, idempotencyKey: args.idempotencyKey });
      if (out.ok && opts.via === 'atlassian') issueTicket(l, out, project);
      return say({ ...out, ...extra }, !out.ok);
    }
    case 'release_budget': {
      const out = release(l, args.reservationId, who, { project });
      return say(out, !out.ok);
    }
    case 'request_increase': {
      const out = requestIncrease(l, args.amountUsd, args.reason || '', who, { ...opts, project });
      return say(out, !out.ok);
    }
    default:
      return null;
  }
}

// Only the Atlassian path gets a ticket. A retried reserve gets a fresh one (the first answer may have been lost) unless
// a session already holds the reservation.
function issueTicket(l, out, project) {
  const r = (l.reservations || []).find((x) => x.id === out.reservationId);
  if (r?.via !== 'atlassian') return;
  if (r.session) { out.ticketRedeemed = true; return; }
  if (out.deduped && !r.ticketHash) return;
  Object.assign(out, mintTicket(l, r));
  out.openReservations = summary(l, project).openReservations;
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

// projectKey: the one project the caller's secret is for. Left out, every tool call is refused.
// Returns a JSON-RPC response object, or null for notifications (→ HTTP 202).
export async function handleRpc(msg, deps, projectKey = null) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg?.id, -32600, 'Invalid Request');
  const isNotification = msg.id === undefined || msg.id === null;
  switch (msg.method) {
    case 'initialize': {
      const wanted = msg.params?.protocolVersion;
      return ok(msg.id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(wanted) ? wanted : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'burnrate', title: 'Burnrate+ budget guard', version: '4.1.0' },
        instructions: 'Reserve budget with reserve_budget before spending on a Jira issue. If refused, call request_increase and stop; a human approves in Jira.',
      });
    }
    case 'ping':
      return ok(msg.id, {});
    case 'tools/list':
      return ok(msg.id, { tools: TOOLS });
    case 'tools/call': {
      let result;
      try { result = await callTool(msg.params?.name, msg.params?.arguments || {}, deps, 'mcp-agent', { projectKey }); }
      catch (e) { return err(msg.id, -32603, `Burnrate could not complete the call (${String(e?.message || e)}). Nothing was written; retry.`); }
      if (!result) return err(msg.id, -32602, `Unknown tool: ${msg.params?.name}`);
      return ok(msg.id, result);
    }
    default:
      if (isNotification || msg.method.startsWith('notifications/')) return null;
      return err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

// Transport: body string -> {status, body|null}. Handles single messages and batches.
export async function handleMcpBody(bodyText, deps, projectKey = null) {
  let parsed;
  try { parsed = JSON.parse(bodyText || ''); } catch { return { status: 400, body: err(null, -32700, 'Parse error') }; }
  if (Array.isArray(parsed)) {
    const out = []; // sequential: two writes to one issue in a batch must not race on load/save
    for (const m of parsed) { const r = await handleRpc(m, deps, projectKey); if (r) out.push(r); }
    return out.length ? { status: 200, body: out } : { status: 202, body: null };
  }
  const res = await handleRpc(parsed, deps, projectKey);
  return res ? { status: 200, body: res } : { status: 202, body: null };
}
