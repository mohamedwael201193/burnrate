#!/usr/bin/env node
// Burnrate+ PreToolUse hook for Claude Code: the hard stop the Done validator cannot be.
// Before every tool call it asks the Burnrate fallback MCP endpoint for the issue budget.
// While the issue is OVER budget — or its project is over the project cap reported
// in the same get_budget summary — it denies the tool call, so the agent stops
// spending instead of finishing the work and only then discovering Done is refused.
//
// Before the wall there is a wind-down zone: from 80% of the budget spent, or once spend plus
// reservations pass the budget, the agent is told to finish, summarise and ask, and starting a
// subagent (Agent / Task) is denied because each one spends on its own. Other tools still run.
// Wired to SessionStart as well, it opens the session with the budget and these rules; that
// part only ever adds context and prints nothing if the budget cannot be read.
//
// By default a tool call also needs an open reservation, made with reserve-budget through the Atlassian MCP server. Wired to
// PostToolUse for that tool, the hook takes the one-time ticket out of the reply and redeems it for this session
// (POST <BURNRATE_MCP_URL>/burnrate/ticket), so the reservation is bound to the session and its reported cost counts against
// it. It never prints the ticket, and a failure there only adds context: it cannot stop or crash a session. Where a site
// admin requires tickets, only a reservation bound to this session counts, whatever BURNRATE_REQUIRE_RESERVATION says.
// A subagent is taken to carry its parent's session id (not measured), so it works on that reservation; a new session has its own id and
// must reserve its own. The ticket depends on the hook's session_id being the session.id in Claude Code's telemetry. The hooks
// page does not say so; it was measured on 22 December 2026 (UTC) in a local session (Claude Code 2.1.356): the same id in both.
//
// The four Burnrate tools that cannot spend money are always allowed through, unchecked:
//   get-budget / get_budget             (read the verdict)
//   spend-report / spend_report         (read the ledger)
//   request-increase / request_increase (ask a human for more; no agent tool can approve)
//   release-budget / release_budget     (hand back a reservation; it can only free budget)
// reserve-budget is not one of them: over budget it would be refused anyway. It is let past the
// reservation rule only, and still denied over budget.
// Atlassian's Forge MCP gateway suffixes tool names with the environment
// (request-increase_development, get-budget_production), so those two exact
// suffixes pass too — any other suffix (request-increase_evil) is checked.
// The server segment must match a known Burnrate server name EXACTLY
// (mcp__burnrate__get_budget, mcp__burnrate-backup__request_increase,
// mcp__atlassian__request-increase, mcp__rovo__get-budget). Substring matches
// do not pass: mcp__burnrate-evil__get_budget is checked like any other tool,
// and a bare get_budget (no server segment) does not bypass either. ToolSearch passes only
// when it loads exactly these tools (see loadsAllowlistedTools). If you
// registered the server under a different name, set BURNRATE_MCP_SERVER to
// that exact name.
//
// Environment (set before starting Claude Code, or in .claude/settings.json "env"):
//   BURNRATE_MCP_URL       fallback MCP webtrigger URL (the mcp-endpoint URL from the Setup tab)
//   BURNRATE_SECRET        the agent secret of that issue's project, from the Setup tab. It opens no other project
//   BURNRATE_ISSUE         the Jira issue this session works on, e.g. BURN-1
//   BURNRATE_STOP_URL      optional. Where an over-budget denial is recorded so the
//                          panel/dashboard can show "Agent stopped before <tool>".
//                          Default: BURNRATE_MCP_URL + "/burnrate/stop" (same webtrigger).
//   BURNRATE_FAIL_CLOSED   optional. Default true: if the budget cannot be checked (missing env,
//                          network error, bad reply) the tool call is denied. Set to "false"
//                          (or "0" / "open") to fail open and let work continue unchecked.
//   BURNRATE_HOOK_TIMEOUT_MS  optional, default 4000.
//   BURNRATE_REQUIRE_RESERVATION  optional. On when unset or blank. "atlassian": a tool call needs an open
//                          reservation with money left, made with reserve-budget through the Atlassian MCP server.
//                          1, true, yes, on or any: an open reservation from either server counts. Off only for
//                          0, false, no or off. Anything else is treated as "atlassian". Ignored where the site
//                          requires spend tickets.
//   BURNRATE_ACTOR         the Atlassian account ID that reserves. Without it, or with another account's, no ticket is redeemed.
//   BURNRATE_MCP_SERVER    optional. Exact MCP server name if you registered Burnrate
//                          under a name other than burnrate / burnrate-backup / atlassian / rovo.
//
//   BURNRATE_GATE_URL      set by burnrate-gate.mjs when it runs. The hook then also tells the agent how long an answer the
//                          issue can still pay for, once that gets short.
//
// Allow means NO output and exit 0: the hook makes no permission decision, so Claude Code's
// normal permission prompts still apply. It never auto-approves a tool call.
// Deny is the documented PreToolUse JSON decision on stdout, exit 0. PostToolUse only ever prints additionalContext.
//
// Wiring: copy .claude/settings.example.json to .claude/settings.json (see that file).

import crypto from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ALLOWLISTED_RE = /^(get[-_]budget|spend[-_]report|request[-_]increase|release[-_]budget|reconcile[-_]status)(_(development|production))?$/;
// Exact server names only. 'burnrate' is the rovo:mcp registration in the docs,
// 'burnrate-backup' the fallback registration; 'atlassian'/'rovo' cover clients
// that name the Forge MCP server that way. Anything else must be named
// explicitly via BURNRATE_MCP_SERVER (exact match, never substring).
export const ALLOWLISTED_SERVERS = new Set(['burnrate', 'burnrate-backup', 'atlassian', 'rovo']);
const RESERVE_RE = /^reserve[-_]budget(_(development|production))?$/;
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

// Tool names arrive as e.g. "Bash", "mcp__burnrate__get_budget", "mcp__burnrate__get-budget".
// extraServer: optional exact server name (or list) from BURNRATE_MCP_SERVER.
export function isAllowlistedTool(toolName, extraServer) {
  return isBurnrateTool(toolName, ALLOWLISTED_RE, extraServer);
}

function isBurnrateTool(toolName, nameRe, extraServer) {
  if (typeof toolName !== 'string' || !toolName) return false;
  const parts = toolName.split('__').map((x) => x.trim().toLowerCase());
  if (parts.length !== 3 || parts[0] !== 'mcp') return false; // bare names never bypass
  if (!nameRe.test(parts[2])) return false;
  if (ALLOWLISTED_SERVERS.has(parts[1])) return true;
  const extra = (Array.isArray(extraServer) ? extraServer : [extraServer])
    .map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  return extra.includes(parts[1]);
}

// Claude Code loads an MCP tool's schema with ToolSearch on first use. Denying that lookup shut the way out: a stopped
// agent could not learn how to call request-increase. It passes only as "select:" plus exact names from the list above.
export function loadsAllowlistedTools(input = {}, extraServer) {
  if (input.tool_name !== 'ToolSearch') return false;
  const m = /^\s*select:(.+)$/.exec(String(input.tool_input?.query || ''));
  return Boolean(m) && m[1].split(',').every((name) => isAllowlistedTool(name.trim(), extraServer));
}

// Only for the reservation rule: a call that makes a reservation, or a ToolSearch that loads one (with or without
// the tools above). It is not on the allowlist, so over budget it is denied like any other tool.
export function isReserveCall(input = {}, extraServer) {
  const reserves = (name) => isBurnrateTool(name, RESERVE_RE, extraServer);
  if (input.tool_name !== 'ToolSearch') return reserves(input.tool_name);
  const m = /^\s*select:(.+)$/.exec(String(input.tool_input?.query || ''));
  return Boolean(m) && m[1].split(',').every((name) => reserves(name.trim()) || isAllowlistedTool(name.trim(), extraServer));
}

// null = off; 'any' = any open reservation; 'atlassian' = only one made through the Atlassian MCP server.
// A site admin who requires spend tickets has decided for every machine, so a local setting cannot loosen it.
export function reservationPolicy(env = {}, budget = null) {
  if (budget?.ticketsRequired === true) return 'atlassian';
  const v = String(env.BURNRATE_REQUIRE_RESERVATION ?? '').trim().toLowerCase();
  if (['0', 'false', 'no', 'off'].includes(v)) return null;
  return ['1', 'true', 'yes', 'on', 'any'].includes(v) ? 'any' : 'atlassian'; // unset, blank or unrecognised is strict
}

// The name a ledger gives a session (sessionTag in src/ticket.js): the raw id is never on it.
export const sessionTag = (id) => (typeof id === 'string' && id.trim() ? crypto.createHash('sha256').update(id).digest('hex').slice(0, 16) : null);

// Money reported without a ticket that covers it. It is not spend, but it may have been spent, so it is explained
// wherever it changes what the agent may do.
function heldNote(budget) {
  const gap = Number(budget?.gapUsd);
  const billed = gap > 0 ? ` The provider billed another ${fmt(gap)} that was never reported: it counts against the budget, and a person must count it before Done.` : '';
  const held = Number(budget?.heldUsd);
  if (!(held > 0)) return billed;
  const codes = (budget.held || []).map((h) => h.code);
  const over = codes.filter((c) => c === 'TICKET_OVER_AMOUNT').length;
  const why = over && over === codes.length ? 'beyond what its reservation covers' : over ? 'without a valid ticket or beyond what one covers' : 'without a valid ticket';
  return ` Another ${fmt(held)} was reported ${why}: it is not counted as spend until a ticket covers it or a person confirms it, but it counts against the budget.${billed}`;
}

export function failClosed(env = {}) {
  const v = String(env.BURNRATE_FAIL_CLOSED ?? '').trim().toLowerCase();
  if (['false', '0', 'no', 'open', 'fail-open'].includes(v)) return false;
  return true; // default, and for "true"/"1"/"closed"/anything unrecognised
}

// Normal amounts stay $x.xx. A non-zero sub-cent amount gets enough decimals to show
// two significant figures ($0.0045, $0.001, $0.00022) instead of rounding to $0.00 —
// real test-session spend is fractions of a cent, and "spent $0.00 of $0.00" reads as a bug.
export function formatUsd(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '$?';
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs === 0 || abs >= 0.01) return `${sign}$${abs.toFixed(2)}`;
  if (abs < 1e-12) return `${sign}$${abs.toExponential(1)}`;
  const decimals = Math.min(12, Math.max(3, -Math.floor(Math.log10(abs)) + 1));
  // Trim trailing zeros, but keep at least 3 decimals so $0.001 stays visibly sub-cent.
  const text = abs.toFixed(decimals).replace(/(\.\d{3}\d*?)0+$/, '$1');
  return `${sign}$${text}`;
}
const fmt = formatUsd;

// Pull the budget summary out of an MCP tools/call reply. The fallback endpoint returns the
// summary as JSON text in result.content[0].text; structuredContent and a bare summary object
// are accepted too so the hook keeps working if the endpoint shape ever grows one.
export function parseBudget(rpc) {
  if (!rpc || typeof rpc !== 'object') return null;
  if (rpc.error) return null;
  const result = rpc.result ?? rpc;
  const candidates = [result?.structuredContent, result];
  const text = result?.content?.find?.((c) => c && c.type === 'text')?.text;
  if (typeof text === 'string') {
    try { candidates.unshift(JSON.parse(text)); } catch { /* not JSON: fall through */ }
  }
  for (const c of candidates) {
    if (c && typeof c === 'object' && ('verdict' in c || 'spentUsd' in c || 'budgetUsd' in c || 'projectCapUsd' in c || 'projectOverCap' in c)) return c;
  }
  return null;
}

// Project over its cap, from the get_budget project fields: the server's explicit
// flag, project spend at/past the cap (money gone, same rule as the issue), or
// committed (spent + reserved) past the cap / negative project remainder.
// Committed exactly AT the cap is not over: reserved work may still proceed.
export function isProjectOverCap(budget) {
  if (!budget) return false;
  if (budget.projectOverCap === true || budget.projectCommittedOverCap === true) return true;
  const cap = Number(budget.projectCapUsd);
  if (!Number.isFinite(cap) || cap < 0) return false;
  const spent = Number(budget.projectSpentUsd);
  if (Number.isFinite(spent) && spent >= cap && (spent > 0 || cap === 0)) return true;
  const committed = Number(budget.projectCommittedUsd);
  if (Number.isFinite(committed) && committed > cap) return true;
  const remaining = Number(budget.projectRemainingUsd);
  return Number.isFinite(remaining) && remaining < 0;
}

export function isIssueOver(budget) {
  if (!budget) return false;
  if (budget.verdict === 'over') return true;
  // No human ever set a budget: there is no approved money to spend against.
  if (budget.verdict === 'unconfigured' || budget.budgetSet === false) return true;
  const spent = Number(budget.spentUsd);
  const cap = Number(budget.budgetUsd);
  // One exact-budget rule everywhere (verdict, hook, Done validator, project
  // cap): spent AT the budget is exhausted, so this denies and Done refuses.
  // An explicit $0 budget with $0 spent is exhausted by the same rule.
  if (Number.isFinite(spent) && Number.isFinite(cap) && spent >= cap && cap >= 0) return true;
  const remaining = Number(budget.remainingUsd);
  return Number.isFinite(remaining) && remaining < 0 && budget.verdict !== 'at-risk';
}

export function isOver(budget) {
  return isIssueOver(budget) || isProjectOverCap(budget);
}

// Close to the limit but not over it. Measured on money spent, not on money reserved: an agent
// that reserves its whole budget up front did the right thing and must not be punished for it.
export const WIND_DOWN_SHARE = 0.8;
export function isWindDown(budget) {
  if (!budget || isOver(budget)) return false;
  if (budget.verdict === 'at-risk') return true;
  const spent = Number(budget.spentUsd);
  const cap = Number(budget.budgetUsd);
  return Number.isFinite(spent) && Number.isFinite(cap) && cap > 0 && spent >= WIND_DOWN_SHARE * cap - 1e-9;
}
// Claude Code's subagent tool: Agent today, Task in older versions.
const SPAWN_TOOLS = new Set(['Agent', 'Task']);

async function fetchBudget({ url, secret, issue, timeoutMs, fetchImpl }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-burnrate-secret': secret },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_budget', arguments: { issueKey: issue } },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`budget check answered HTTP ${res.status}`);
    const budget = parseBudget(await res.json());
    if (!budget) throw new Error('budget check reply had no budget summary');
    return budget;
  } finally {
    clearTimeout(timer);
  }
}

// Where a denial is recorded: the burnrate/stop userPath on the same MCP
// webtrigger, so no extra URL has to be configured. An explicit
// BURNRATE_STOP_URL wins (e.g. a separately deployed stop endpoint).
export function stopUrl(mcpUrl, override) {
  const o = String(override || '').trim();
  if (o) return o;
  const base = String(mcpUrl || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  return base.endsWith('/burnrate/stop') ? base : `${base}/burnrate/stop`;
}

const safeUrl = (u) => /^https:\/\//i.test(u) || /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])([:/]|$)/i.test(u);

// Best-effort stop record: the hook sends only the tool name (the server stamps
// spent/budget from the ledger). Never throws and never changes the denial —
// a recording failure is reported in the deny reason, the stop still stands.
export async function reportStop({ url, secret, issue, tool, timeoutMs, fetchImpl }) {
  if (!url || !safeUrl(url)) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.min(timeoutMs || 2000, 2000));
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-burnrate-secret': secret },
      body: JSON.stringify({ issueKey: issue, tool: String(tool || 'tool call').slice(0, 80) }),
      signal: ctrl.signal,
    });
    if (!res.ok) return false;
    const body = await res.json().catch(() => null);
    return body?.recorded === true || body?.deduped === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// { url, secret, issue, timeoutMs } or { error } saying which setting cannot be used.
function readConfig(env) {
  const url = String(env.BURNRATE_MCP_URL || '').trim();
  const secret = String(env.BURNRATE_SECRET || '').trim();
  const issue = String(env.BURNRATE_ISSUE || '').trim();
  if (!url) return { error: 'BURNRATE_MCP_URL is not set' };
  if (!safeUrl(url)) return { error: 'BURNRATE_MCP_URL must be https (the secret is sent to it); plain http is only allowed for localhost' };
  if (!secret) return { error: 'BURNRATE_SECRET is not set' };
  if (!ISSUE_KEY_RE.test(issue)) return { error: `BURNRATE_ISSUE ${JSON.stringify(issue)} does not look like a Jira issue key (e.g. BURN-1)` };
  return { url, secret, issue, timeoutMs: Math.max(250, Number(env.BURNRATE_HOOK_TIMEOUT_MS) || 4000) };
}

// With the gate running, an answer is cut where the money ends. Say so while there is still time to take smaller steps.
export const SHORT_ANSWER = 12000;
async function gateNote({ env, budget, fetchImpl }) {
  const url = String(env.BURNRATE_GATE_URL || '');
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) return {};
  try {
    const { outUsd, waits, moreUsd } = await (await fetchImpl(`${url}/burnrate/gate`, { signal: AbortSignal.timeout(1000) })).json();
    const tokens = Math.floor((Number(budget.budgetUsd) - Number(budget.spentUsd)) / outUsd / 500 + 1e-6) * 500;
    const news = moreUsd > 0 ? `A person approved more while your last request waited: the issue had ${fmt(moreUsd)} left then. Go on with the work.` : '';
    if (!(outUsd > 0) || !(tokens < SHORT_ANSWER)) return { waits, note: news };
    return { waits, note: `${news}${news ? ' ' : ''}The issue can pay for about ${Math.max(0, tokens)} more tokens of output in all, and a longer answer is cut off and wasted. Write one small file or edit per step.` };
  } catch { return {}; }
}

// SessionStart: one paragraph so the agent plans inside the budget from its first turn.
// Returns null whenever the budget cannot be read. Never throws, never blocks a session.
export async function sessionBriefing({ env = {}, fetchImpl = fetch } = {}) {
  const cfg = readConfig(env);
  if (cfg.error) return null;
  let b;
  try { b = await fetchBudget({ ...cfg, fetchImpl }); } catch { return null; }
  if (b.issueKey && b.issueKey !== cfg.issue) return null;
  const ask = 'Call the Burnrate request-increase tool (fallback name: request_increase), then wait: only a person can approve, in Jira.';
  if (b.verdict === 'unconfigured' || b.budgetSet === false) return `Burnrate: ${cfg.issue} has no AI budget set, so tool calls will be denied. ${ask}`;
  if (isOver(b)) return `Burnrate: ${cfg.issue} has no AI budget left (issue spend ${fmt(b.spentUsd)} of ${fmt(b.budgetUsd)}), so tool calls will be denied.${heldNote(b)} ${ask}`;
  const policy = reservationPolicy(env, b);
  const first = policy
    ? `Your first step: call reserve-budget${policy === 'atlassian' ? ' through the Atlassian MCP server' : ''} with issueKey "${cfg.issue}", amountUsd and an idempotencyKey. `
      + `A reservation${policy === 'atlassian' ? ', made through the Atlassian MCP server,' : ''} is required before other tools. `
    : 'Reserve with reserve-budget before expensive work. ';
  return `Burnrate: this session works on ${cfg.issue}. AI budget ${fmt(b.budgetUsd)}, spent ${fmt(b.spentUsd)}, reserved ${fmt(b.reservedUsd)}, remaining ${fmt(b.remainingUsd)}.${heldNote(b)} `
    + first
    + `From ${WIND_DOWN_SHARE * 100}% spent, starting subagents is denied; at 100% every tool call is denied. Only a person can approve more.`
    + (env.BURNRATE_GATE_URL ? ' Each request is also priced before it is sent. If the issue cannot pay for the next one, the gate asks a person for more by itself, so do not stop early to ask: do the work in small steps, one small file or edit each.' : '');
}

// The denial for a session with no reservation that counts. unbound: an Atlassian reservation with a ticket is open,
// but this session does not hold it, so the way out is a ticket of its own.
function noReservation({ budget, issue, policy, unbound }) {
  // Cost this issue has on hold is taken over by a ticket, so it does not block the reservation that ticket belongs to.
  const adopted = policy === 'atlassian' ? Number(budget.heldUsd) || 0 : 0;
  const capped = budget.projectRemainingUsd != null && Number(budget.projectRemainingUsd) + adopted <= 0;
  const empty = capped || Number(budget.remainingUsd) + adopted <= 0;
  const where = policy === 'atlassian' ? ' It must be made with reserve-budget through the Atlassian MCP server, not the burnrate-backup server: a backup reservation does not count.' : '';
  const ask = `call request-increase (fallback name: request_increase) with issueKey "${issue}", amountUsd and reason, then wait for a person.`;
  const key = 'an idempotencyKey (a value new to this reservation; repeat it if you retry)';
  const code = unbound ? 'TICKET_REQUIRED' : 'RESERVATION_REQUIRED';
  let text;
  if (unbound) {
    text = `${issue} has an open reservation, but it is not bound to this session, and this site requires spend tickets. `
      + 'Call reserve-budget again through the Atlassian MCP server, with the same idempotencyKey if you made that reservation a moment ago, or a new one, so that this session gets its own ticket. '
      + (empty ? `There may be nothing left to reserve: if a new reservation is refused, ${ask} ` : '');
  } else {
    const next = capped
      ? 'There is nothing left to reserve because the project cap is fully committed, so do not keep calling reserve-budget: ask a project admin to raise the project cap, then wait.'
      : empty
        ? `There is nothing left to reserve, so do not keep calling reserve-budget: ${ask}`
        : `Call reserve-budget with issueKey "${issue}", amountUsd and ${key}.`;
    text = `${issue} has no open reservation that counts, with ${fmt(budget.remainingUsd)} remaining to reserve. `
      + `An earlier reservation may have been used up, released or expired.${where} ${next} `;
  }
  return {
    action: 'deny',
    code,
    nextAction: 'reserve_budget',
    reason: `Burnrate budget guard: ${code} (nextAction: reserve_budget). ${text.trim()}${heldNote(budget)} `
      + 'Only after a reservation succeeds, retry this tool call. This tool call is denied.',
  };
}

// --- PostToolUse: redeem the ticket a reservation came with ------------------
// The reply's shape for an MCP tool is not documented (a string, a content array, structuredContent), so its JSON text is
// searched. A ticket is brt.<ISSUE>.<res-id>.<43 characters of base64url> (src/ticket.js).
const TICKET_IN_TEXT = /brt\.([A-Z][A-Z0-9_]+-\d+)\.(res-\d+)\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/;
const scrub = (text) => String(text ?? '').replace(new RegExp(TICKET_IN_TEXT, 'g'), '[ticket]');
const RESERVE_AGAIN = 'Call reserve-budget again through the Atlassian MCP server with a new idempotencyKey.';
const TICKET_HELP = {
  TICKET_WRONG_ACTOR: 'The account that reserved is not the one in BURNRATE_ACTOR. A person has to fix that setting.',
  TICKET_NO_ACTOR: 'A person has to set BURNRATE_ACTOR to the Atlassian account ID that reserves; Burnrate Setup shows it.',
  TICKET_FORGED: RESERVE_AGAIN,
  TICKET_EXPIRED: RESERVE_AGAIN,
  TICKET_CLOSED: RESERVE_AGAIN,
  TICKET_REUSED: RESERVE_AGAIN,
};

// Returns the text to add to the agent's context, or null when there is nothing to say. Never throws.
export async function redeem({ input = {}, env = {}, fetchImpl = fetch } = {}) {
  try {
    if (input.tool_name === 'ToolSearch' || !isReserveCall(input, env.BURNRATE_MCP_SERVER)) return null;
    const reply = typeof input.tool_response === 'string' ? input.tool_response : JSON.stringify(input.tool_response ?? '');
    const found = TICKET_IN_TEXT.exec(reply);
    const failed = (code, why, help) => `Burnrate: ${code}. ${scrub(why)} ${help} Until a ticket is redeemed, this session's reservation may not count.`;
    if (!found) {
      // A refusal explains itself, and a reservation a session already holds needs nothing. A success without a ticket
      // is what the other server gives.
      const success = /reservationId/.test(reply) && !/ticketRedeemed\\*"\s*:\s*true/.test(reply);
      if (!success || reservationPolicy(env) !== 'atlassian') return null;
      return failed('NO_TICKET', 'That reservation came without a ticket.', RESERVE_AGAIN);
    }
    const [ticket, issueKey, id] = found;
    const cfg = readConfig(env);
    if (cfg.error) return failed('TICKET_NOT_REDEEMED', `${cfg.error}.`, 'A person has to fix the setting.');
    if (issueKey !== cfg.issue) return failed('TICKET_WRONG_ISSUE', `${id} is on ${issueKey}, but this session works on ${cfg.issue}.`, `Release it and reserve on ${cfg.issue}.`);
    const retry = 'Call reserve-budget again with the same idempotencyKey to get a fresh ticket.';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
    try {
      const res = await fetchImpl(`${cfg.url.replace(/\/+$/, '')}/burnrate/ticket`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-burnrate-secret': cfg.secret },
        body: JSON.stringify({ issueKey: cfg.issue, ticket, sessionId: input.session_id, actor: env.BURNRATE_ACTOR || undefined }),
        signal: ctrl.signal,
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok === true) return null;
      const code = String(body?.code || 'TICKET_NOT_REDEEMED');
      return failed(code, `The ticket for ${id} was not redeemed: ${body?.reason || body?.error || `HTTP ${res.status}`}`.replace(/\.?$/, '.'), TICKET_HELP[code] || retry);
    } catch (e) {
      const why = e?.name === 'AbortError' ? `no answer within ${cfg.timeoutMs} ms` : String(e?.message || e);
      return failed('TICKET_NOT_REDEEMED', `The ticket for ${id} could not be sent: ${why}.`, retry);
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    return `Burnrate: TICKET_NOT_REDEEMED. ${scrub(e?.message || e)}`;
  }
}

// Pure decision, injectable fetch for tests.
// Returns { action: 'allow' } | { action: 'allow', context } | { action: 'deny', reason }.
export async function decide({ input = {}, env = {}, fetchImpl = fetch } = {}) {
  if (input.hook_event_name && input.hook_event_name !== 'PreToolUse') return { action: 'allow' };
  if (isAllowlistedTool(input.tool_name, env.BURNRATE_MCP_SERVER) || loadsAllowlistedTools(input, env.BURNRATE_MCP_SERVER)) return { action: 'allow' };

  const closed = failClosed(env);
  const cannotCheck = (why) => (closed
    ? {
        action: 'deny',
        reason: `Burnrate budget guard: could not check the budget (${why}), and BURNRATE_FAIL_CLOSED is on, so this tool call is denied. `
          + 'Fix BURNRATE_MCP_URL / BURNRATE_SECRET / BURNRATE_ISSUE, or set BURNRATE_FAIL_CLOSED=false to let work continue unchecked.',
      }
    : { action: 'allow', context: `Burnrate budget guard could not check the budget (${why}); BURNRATE_FAIL_CLOSED=false, so work continues unchecked.` });

  const cfg = readConfig(env);
  if (cfg.error) return cannotCheck(cfg.error);
  const { url, secret, issue, timeoutMs } = cfg;
  let budget;
  try {
    budget = await fetchBudget({ url, secret, issue, timeoutMs, fetchImpl });
    if (budget.issueKey && budget.issueKey !== issue) {
      return cannotCheck(`budget reply was for ${budget.issueKey}, not ${issue}`);
    }
  } catch (e) {
    return cannotCheck(e?.name === 'AbortError' ? `no answer within ${timeoutMs} ms` : String(e?.message || e));
  }

  if (isOver(budget)) {
    const project = isProjectOverCap(budget)
      ? ` Its project${budget.projectKey ? ` ${budget.projectKey}` : ''} is OVER its project cap`
        + `${Number.isFinite(Number(budget.projectCapUsd)) ? ` — project spent ${fmt(budget.projectSpentUsd)} of the ${fmt(budget.projectCapUsd)} cap` : ''}`
        + `${Number.isFinite(Number(budget.projectCommittedUsd)) ? ` (spent + reserved ${fmt(budget.projectCommittedUsd)}` : ''}`
        + `${Number.isFinite(Number(budget.projectRemainingUsd)) ? `, project remaining ${fmt(budget.projectRemainingUsd)})` : (Number.isFinite(Number(budget.projectCommittedUsd)) ? ')' : '')}.`
        + ' A project admin must raise the project cap; an issue budget increase alone cannot pass it.'
      : '';
    const unconfigured = budget.verdict === 'unconfigured' || budget.budgetSet === false;
    const headline = unconfigured
      ? `${issue} has no AI budget set — no human has approved spend on it yet`
        + `${Number(budget.spentUsd) > 0 ? ` (spent ${fmt(budget.spentUsd)} with no budget)` : ''}.`
      : isIssueOver(budget)
        ? `${issue} is OVER budget — spent ${fmt(budget.spentUsd)} of ${fmt(budget.budgetUsd)}`
          + `${Number.isFinite(Number(budget.remainingUsd)) ? ` (remaining ${fmt(budget.remainingUsd)})` : ''}${Number(budget.sampleSpendUsd) > 0 ? `, including ${fmt(budget.sampleSpendUsd)} of SAMPLE data` : ''}.`
        : `${issue} is within its issue budget (spent ${fmt(budget.spentUsd)} of ${fmt(budget.budgetUsd)}), but its project cap is exhausted.`;
    // Record the stop on the issue (burnrate/stop) so a human opening the
    // panel/dashboard sees "Agent stopped before <tool> — $x of $y" instead of
    // a silently idle agent. Best-effort: the denial stands either way.
    const stopRecorded = await reportStop({
      url: stopUrl(url, env.BURNRATE_STOP_URL), secret, issue,
      tool: input.tool_name, timeoutMs, fetchImpl,
    });
    return {
      action: 'deny',
      stopRecorded,
      reason: `Burnrate budget guard: ${headline}${heldNote(budget)}${project} `
        + 'This tool call is denied. Do not retry it: each retry costs another model request. '
        + (stopRecorded
          ? `This stop was recorded on ${issue} (agent stopped before ${input.tool_name || 'this tool call'}). `
          : 'This stop could not be recorded on the issue; the denial stands. ')
        + `Call the Burnrate request-increase tool (fallback name: request_increase) with issueKey "${issue}", amountUsd and reason to ask a human for a budget, then stop and wait. `
        // Seen in a real run: $0.098 of a $0.15 approval was gone before work resumed, on requests already sent.
        + 'Your last requests are still being billed, so ask for enough to cover them and the work that is left. '
        + 'Remember: only a person can approve, in the Burnrate panel on the issue. get-budget, spend-report and release-budget stay available, and so is loading any of these four with ToolSearch "select:<full tool name>".',
    };
  }

  // No work without a reservation. Not an over-budget stop, so none is recorded on the issue.
  const policy = reservationPolicy(env, budget);
  if (policy && !isReserveCall(input, env.BURNRATE_MCP_SERVER)) {
    const open = (budget.openReservations || []).filter((r) => Number(r.remainingUsd) > 0 && (policy === 'any' || r.via === 'atlassian'));
    const ticketed = budget.ticketsRequired === true;
    const tag = sessionTag(input.session_id);
    if (!open.some((r) => !ticketed || (tag !== null && r.session === tag))) {
      return noReservation({ budget, issue, policy, unbound: ticketed && open.some((r) => r.ticket) });
    }
  }

  // Wind-down: say how to land the work, not only that money is short.
  if (isWindDown(budget)) {
    const where = `${issue} is ${budget.verdict === 'at-risk' ? 'at risk' : 'close to its limit'} — spent ${fmt(budget.spentUsd)} of ${fmt(budget.budgetUsd)}, `
      + `reserved ${fmt(budget.reservedUsd)}, remaining ${fmt(budget.remainingUsd)}.`
      + (budget.projectRemainingUsd != null && Number(budget.projectRemainingUsd) <= 0 ? ' Its project cap is fully committed too, and only a project admin can raise that.' : '');
    const gate = await gateNote({ env, budget, fetchImpl });
    // Behind a gate that waits, stopping early only leaves the work half done: the next request is held until a person answers.
    const land = gate.waits
      ? 'If the work left needs more, call request-increase (fallback name: request_increase) once, now. Then go on with the work: do not stop to wait. A request the issue cannot pay for is held by itself until a person has answered.'
      : 'Finish the step you are in, start nothing new, and write down what is done and what is left. '
        + 'If more is needed, call request-increase (fallback name: request_increase) now, before the limit, and wait for a person.';
    if (SPAWN_TOOLS.has(input.tool_name)) {
      return {
        action: 'deny',
        reason: `Burnrate budget guard: ${where} Starting a subagent is denied from here, because each one spends on its own. Direct tools still work. ${land}`,
      };
    }
    return { action: 'allow', context: `Burnrate: ${where} ${land} Subagents are denied from here.${gate.note ? ` ${gate.note}` : ''}` };
  }

  // Project cap fully committed (but not over): reserved work may proceed, warn.
  if (Number.isFinite(Number(budget.projectCapUsd)) && Number.isFinite(Number(budget.projectRemainingUsd)) && Number(budget.projectRemainingUsd) <= 0) {
    return {
      action: 'allow',
      context: `Burnrate: ${issue} is within its issue budget, but its project${budget.projectKey ? ` ${budget.projectKey}` : ''} cap is fully committed — `
        + `project spent + reserved ${fmt(budget.projectCommittedUsd)} of the ${fmt(budget.projectCapUsd)} cap, project remaining ${fmt(budget.projectRemainingUsd)}. `
        + 'New reservations will be refused until a project admin raises the cap.',
    };
  }
  const { note } = await gateNote({ env, budget, fetchImpl });
  return note ? { action: 'allow', context: `Burnrate: ${note}` } : { action: 'allow' };
}

export function hookOutput(decision) {
  if (decision.action === 'deny') {
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: decision.reason,
      },
    };
  }
  if (decision.context) {
    // Context only, no permissionDecision: normal permission prompts still apply.
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: decision.context } };
  }
  return null; // allow: print nothing
}

async function main() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  let input = {};
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    const closed = failClosed(process.env);
    if (closed) {
      process.stdout.write(`${JSON.stringify(hookOutput({
        action: 'deny',
        reason: 'Burnrate budget guard: hook input was not valid JSON, and BURNRATE_FAIL_CLOSED is on, so this tool call is denied. Set BURNRATE_FAIL_CLOSED=false to let work continue unchecked.',
      }))}\n`);
    }
    return;
  }
  if (input.hook_event_name === 'PostToolUse') {
    const additionalContext = await redeem({ input, env: process.env });
    if (additionalContext) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext } })}\n`);
    return;
  }
  if (input.hook_event_name === 'SessionStart') {
    const additionalContext = await sessionBriefing({ env: process.env });
    if (additionalContext) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } })}\n`);
    return;
  }
  const out = hookOutput(await decide({ input, env: process.env }));
  if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
}

// Compare real paths, not strings: Node resolves symlinks for import.meta.url but
// leaves argv[1] as typed, so a symlinked hook (or project directory) used to match
// nothing, print nothing, and so allow every tool call.
export function isMainModule(argv1, metaUrl) {
  if (!argv1) return false;
  const real = (p) => { try { return realpathSync(p); } catch { return p; } };
  return real(argv1) === real(fileURLToPath(metaUrl));
}
if (isMainModule(process.argv[1], import.meta.url)) {
  main().catch((e) => {
    // A crashing guard must not silently wave spend through when fail-closed is on.
    if (failClosed(process.env)) {
      process.stdout.write(`${JSON.stringify(hookOutput({
        action: 'deny',
        reason: `Burnrate budget guard crashed (${String(e?.message || e)}) and BURNRATE_FAIL_CLOSED is on, so this tool call is denied.`,
      }))}\n`);
    }
    process.exit(0);
  });
}
