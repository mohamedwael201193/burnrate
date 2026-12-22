#!/usr/bin/env node
// Burnrate+ PreToolUse hook for Claude Code: the hard stop the Done validator cannot be.
// Before every tool call it asks the Burnrate fallback MCP endpoint for the issue budget.
// While the issue is OVER budget — or its project is over the project cap reported
// in the same get_budget summary — it denies the tool call, so the agent stops
// spending instead of finishing the work and only then discovering Done is refused.
//
// The four Burnrate tools that cannot spend money are always allowed through, unchecked:
//   get-budget / get_budget             (read the verdict)
//   spend-report / spend_report         (read the ledger)
//   request-increase / request_increase (ask a human for more; no agent tool can approve)
//   release-budget / release_budget     (hand back a reservation; it can only free budget)
// reserve-budget is not one of them: over budget it would be refused anyway.
// Atlassian's Forge MCP gateway suffixes tool names with the environment
// (request-increase_development, get-budget_production), so those two exact
// suffixes pass too — any other suffix (request-increase_evil) is checked.
// The server segment must match a known Burnrate server name EXACTLY
// (mcp__burnrate__get_budget, mcp__burnrate-backup__request_increase,
// mcp__atlassian__request-increase, mcp__rovo__get-budget). Substring matches
// do not pass: mcp__burnrate-evil__get_budget is checked like any other tool,
// and a bare get_budget (no server segment) does not bypass either. If you
// registered the server under a different name, set BURNRATE_MCP_SERVER to
// that exact name.
//
// Environment (set before starting Claude Code, or in .claude/settings.json "env"):
//   BURNRATE_MCP_URL       fallback MCP webtrigger URL (the mcp-endpoint URL from the Setup tab)
//   BURNRATE_SECRET        the shared secret (same value as the Forge BURNRATE_SECRET variable)
//   BURNRATE_ISSUE         the Jira issue this session works on, e.g. BURN-1
//   BURNRATE_STOP_URL      optional. Where an over-budget denial is recorded so the
//                          panel/dashboard can show "Agent stopped before <tool>".
//                          Default: BURNRATE_MCP_URL + "/burnrate/stop" (same webtrigger).
//   BURNRATE_FAIL_CLOSED   optional. Default true: if the budget cannot be checked (missing env,
//                          network error, bad reply) the tool call is denied. Set to "false"
//                          (or "0" / "open") to fail open and let work continue unchecked.
//   BURNRATE_HOOK_TIMEOUT_MS  optional, default 4000.
//   BURNRATE_MCP_SERVER    optional. Exact MCP server name if you registered Burnrate
//                          under a name other than burnrate / burnrate-backup / atlassian / rovo.
//
// Allow means NO output and exit 0: the hook makes no permission decision, so Claude Code's
// normal permission prompts still apply. It never auto-approves a tool call.
// Deny is the documented PreToolUse JSON decision on stdout, exit 0.
//
// Wiring: copy .claude/settings.example.json to .claude/settings.json (see that file).

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ALLOWLISTED_RE = /^(get[-_]budget|spend[-_]report|request[-_]increase|release[-_]budget)(_(development|production))?$/;
// Exact server names only. 'burnrate' is the rovo:mcp registration in the docs,
// 'burnrate-backup' the fallback registration; 'atlassian'/'rovo' cover clients
// that name the Forge MCP server that way. Anything else must be named
// explicitly via BURNRATE_MCP_SERVER (exact match, never substring).
export const ALLOWLISTED_SERVERS = new Set(['burnrate', 'burnrate-backup', 'atlassian', 'rovo']);
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

// Tool names arrive as e.g. "Bash", "mcp__burnrate__get_budget", "mcp__burnrate__get-budget".
// extraServer: optional exact server name (or list) from BURNRATE_MCP_SERVER.
export function isAllowlistedTool(toolName, extraServer) {
  if (typeof toolName !== 'string' || !toolName) return false;
  const parts = toolName.split('__').map((x) => x.trim().toLowerCase());
  if (parts.length !== 3 || parts[0] !== 'mcp') return false; // bare names never bypass
  if (!ALLOWLISTED_RE.test(parts[2])) return false;
  if (ALLOWLISTED_SERVERS.has(parts[1])) return true;
  const extra = (Array.isArray(extraServer) ? extraServer : [extraServer])
    .map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  return extra.includes(parts[1]);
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

// Pure decision, injectable fetch for tests.
// Returns { action: 'allow' } | { action: 'allow', context } | { action: 'deny', reason }.
export async function decide({ input = {}, env = {}, fetchImpl = fetch } = {}) {
  if (input.hook_event_name && input.hook_event_name !== 'PreToolUse') return { action: 'allow' };
  if (isAllowlistedTool(input.tool_name, env.BURNRATE_MCP_SERVER)) return { action: 'allow' };

  const closed = failClosed(env);
  const cannotCheck = (why) => (closed
    ? {
        action: 'deny',
        reason: `Burnrate budget guard: could not check the budget (${why}), and BURNRATE_FAIL_CLOSED is on, so this tool call is denied. `
          + 'Fix BURNRATE_MCP_URL / BURNRATE_SECRET / BURNRATE_ISSUE, or set BURNRATE_FAIL_CLOSED=false to let work continue unchecked.',
      }
    : { action: 'allow', context: `Burnrate budget guard could not check the budget (${why}); BURNRATE_FAIL_CLOSED=false, so work continues unchecked.` });

  const url = String(env.BURNRATE_MCP_URL || '').trim();
  const secret = String(env.BURNRATE_SECRET || '').trim();
  const issue = String(env.BURNRATE_ISSUE || '').trim();
  if (!url) return cannotCheck('BURNRATE_MCP_URL is not set');
  if (!/^https:\/\//i.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])([:/]|$)/i.test(url)) {
    return cannotCheck('BURNRATE_MCP_URL must be https (the secret is sent to it); plain http is only allowed for localhost');
  }
  if (!secret) return cannotCheck('BURNRATE_SECRET is not set');
  if (!ISSUE_KEY_RE.test(issue)) return cannotCheck(`BURNRATE_ISSUE ${JSON.stringify(issue)} does not look like a Jira issue key (e.g. BURN-1)`);

  const timeoutMs = Math.max(250, Number(env.BURNRATE_HOOK_TIMEOUT_MS) || 4000);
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
      reason: `Burnrate budget guard: ${headline}${project} `
        + 'This tool call is denied. Do not retry it: each retry costs another model request. '
        + (stopRecorded
          ? `This stop was recorded on ${issue} (agent stopped before ${input.tool_name || 'this tool call'}). `
          : 'This stop could not be recorded on the issue; the denial stands. ')
        + 'Call the Burnrate request-increase tool (fallback name: request_increase) to ask a human for a budget, then stop and wait: '
        + 'only a person can approve, in the Burnrate panel on the issue. get-budget, spend-report and release-budget stay available.',
    };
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

  if (budget.verdict === 'at-risk') {
    return {
      action: 'allow',
      context: `Burnrate: ${issue} is at risk — spent ${fmt(budget.spentUsd)} of ${fmt(budget.budgetUsd)}, `
        + `reserved ${fmt(budget.reservedUsd)}, remaining ${fmt(budget.remainingUsd)}. Keep this step small or request an increase first.`,
    };
  }
  return { action: 'allow' };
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
