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

## 2. Hook deny: superseded

Superseded 2026-12-22. This section recorded that the hook had not yet been run.
It has been since: see [`HOOK-DENY-LIVE.md`](HOOK-DENY-LIVE.md) (a hand-run
payload, 2026-12-21T20:33:20Z) and [`foundation-live.json`](foundation-live.json)
#73 and #75 (real Claude Code sessions denied, development install, 2026-12-22).

## 3. Official rovo:mcp: superseded

Superseded 2026-12-22. This section recorded that OAuth consent had not yet been
given. OAuth calls have since succeeded on the development install: see
[`ROVO-OAUTH-LIVE.md`](ROVO-OAUTH-LIVE.md).
