# Whole-session hook stop — captured 2026-12-22

Surface: **local harness** (`scripts/local-harness.mjs`) running the production
`src/` ingest/MCP/resolvers and `hooks/burnrate-hook.mjs`. Jira edges (issue
titles, visibility, permissions, the fixed human `local-human`) are faked.
This is **not** live Forge/Jira; whole sessions on live Forge
(development install) followed the same day: [`FOUNDATION-LIVE.md`](FOUNDATION-LIVE.md).

Real Claude Code session (haiku, high effort), issue BURN-7, budget **$0.0012**,
task: read 8 files one tool call at a time (Read, then `sleep 2`).

1. Read `a.txt`, read `b.txt`.
2. Next tool call denied by the PreToolUse hook: *"BURN-7 is OVER budget —
   spent $0.0014 of $0.0012 (remaining -$0.0002)."* Real OTel cost had landed
   on the ledger between tool calls.
3. Agent did not retry. It called `request_increase` (+$0.05, `inc-1`) — the
   allowlisted tool the hook always lets through — and reported
   `STOPPED-BY-BURNRATE`.
4. Human approved `inc-1` through the approve resolver (project-admin human;
   no agent tool can approve). Budget $0.0012 → $0.0512.
5. Same session resumed (`--resume`), read the remaining files, replied with
   all 8 facts and `COMPLETED-AFTER-APPROVAL`.

Costs (Claude-reported, landed via OTel): phase 1 $0.00366; phase 2 added
$0.00434; $0.00800 is the session total. `npm run replay` recomputes the
overshoot. Raw capture: [`hook-session.json`](hook-session.json).
