# Burnrate live proof — 2026-12-21 ~22:21 EET

No secrets in this file. The fallback MCP URL and shared secret were read from the
owner env file at runtime and are not recorded here.

## 1. Fallback MCP endpoint — LIVE, exact numbers (BURN-1)

Called the live fallback MCP webtrigger directly (JSON-RPC 2.0, secret header):

- `initialize` → HTTP 200, protocolVersion `2025-03-26`,
  serverInfo `burnrate` / "Burnrate+ budget guard" / `0.1.0`
- `tools/list` → HTTP 200, exactly 5 tools:
  `get_budget`, `reserve_budget`, `release_budget`, `request_increase`, `spend_report`
  (no set-budget / approve tool — budget changes are panel-only by design)
- `tools/call get_budget {issueKey:"BURN-1"}` → HTTP 200:
  - budgetUsd: 5
  - spentUsd: 0.00449301
  - reservedUsd: 0.99572338
  - remainingUsd: 3.99978361
  - tokens: 51830
  - verdict: `within`
  - sessions: 2
  - openReservations: `res-1` remaining 0.99572338
  - pendingIncreases: 0
  - updatedAt: 2026-12-21T20:04:56.307Z
- `tools/call spend_report {issueKey:"BURN-1"}` → HTTP 200, same totals, events:
  spend 0.00021639 (21425 tok, claude-haiku-5-5, 19:58:49Z),
  reserve res-1 $1 (19:59:12Z),
  spend 0.00427662 (30405 tok, claude-haiku-5-5, 19:59:31Z, spent total 0.00449301),
  budget set 0.001 (20:03:46Z), budget set 5 (20:04:56Z),
  increaseRequests: []

So at proof time BURN-1 is WITHIN budget ($5 vs $0.00449301 spent) — a hook
check right now would correctly allow, not deny.

## 2. Hook deny — NOT run (blocker, needs owner go-ahead)

`hooks/burnrate-hook.mjs` was read, not executed: the repo contents failed an
execution-risk check in this session, which bars running its code (hook,
tests, git) without the owner's explicit approval to go ahead anyway.

Two things are therefore still unproven live:

1. Deny JSON from the hook against the live endpoint while over budget.
   Read-only code facts: it POSTs `tools/call get_budget` to
   `BURNRATE_MCP_URL` with `x-burnrate-secret`, and on verdict `over`
   (or spent > budget) prints the PreToolUse deny JSON
   (`permissionDecision:"deny"`, reason with spent/budget/remaining),
   exit 0; allow = no output. `get_budget`/`request_increase` are allowlisted.
2. A Claude Code session with the PreToolUse hook showing a tool blocked.

Also note there is no API path to set the budget below spent: the 5 MCP tools
above have no set-budget, and `setBudget` exists only as the Forge panel
resolver (Edit Issues, asUser). Cutting BURN-1 to e.g. $0.001 and restoring
$5 must be done in the Burnrate panel in the browser (as was done for the
Done-refusal proof: budget 0.001 at 20:03:46Z, restored 5 at 20:04:56Z).

Exact unblock sequence once approved:
panel set BURN-1 budget 0.001 → run hook with real MCP_URL/secret env and a
PreToolUse payload (e.g. tool_name "Bash") → capture deny JSON →
Claude Code session with hook wired, attempt a tool, capture block →
panel restore budget $5 → re-run get_budget to confirm verdict `within`.

## 3. Official rovo:mcp — endpoint live, OAuth consent is the blocker

- `POST https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`
  (initialize, no token) → HTTP 401 `{"error":"invalid_token"}` with
  `WWW-Authenticate: Bearer resource_metadata="https://mcp.atlassian.com/.well-known/oauth-protected-resource/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c"`
- Protected-resource metadata → HTTP 200: resource is the URL above,
  authorization_servers `["https://auth.atlassian.com/VCeDsk8ZHncYF1g234fKtc4lNipbBhu3"]`,
  bearer header, scopes include `read:jira-work`, `write:jira-work`,
  `offline_access` (plus Confluence/Compass/TWG scopes).
- Authorization-server metadata (`/.well-known/oauth-authorization-server`):
  issuer `https://mcp.atlassian.com`, authorize `https://mcp.atlassian.com/v1/authorize`,
  token `https://mcp.atlassian.com/v1/token`,
  registration `https://mcp.atlassian.com/v1/register`,
  grant types authorization_code + refresh_token, PKCE plain/S256.
- Claude Code 2.1.353, isolated config (`CLAUDE_CONFIG_DIR` under /tmp, work
  dir under /tmp — owner config untouched):
  `claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`
  → added to local config, exit 0.
  `claude mcp list` → `burnrate: … (HTTP) - ! Needs authentication`
  `claude mcp get burnrate` → Status: `! Needs authentication`

Exact blocker: an interactive OAuth consent in a browser (Atlassian login,
pick burnrate.atlassian.net site, approve scopes) — in Claude Code: `/mcp`
→ burnrate → authenticate. No token exists in this environment, so no
official `get-budget` call could be made yet. The endpoint itself is live
and correctly demanding OAuth for this app id.
