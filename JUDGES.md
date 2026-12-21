# Burnrate+ for judges

> **Live on burnrate.atlassian.net** (development environment): deploy, install, OTel ingest, issue property, fallback MCP and validator attachment verified live 2026-12-21. **Pending:** hook block, Done-refusal test, `rovo:mcp` OAuth call, install link, demo video. Each step below is marked with its state.

## Summary

**The agent is stopped by a hook before its next tool call when its Jira issue is over its AI budget.** Sample scenario used below: $2.00 budget, $2.37 spent, agent asks for +$1.00, a person approves in the panel, work resumes. Around that checkpoint: Claude Code reserves budget through the `rovo:mcp` module before expensive work, its real OpenTelemetry cost lands on the issue, and a workflow validator refuses Done while over budget. A person raises the budget in the issue panel; no agent tool can approve. The hook is a checkpoint between tool calls — spend already incurred or still in flight between telemetry exports can pass the budget before the ledger shows it.

Links: App ID bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c. Install link: `INSTALL_LINK_PLACEHOLDER` (pending owner step — owner: Atlassian Developer Console → this app → Distribution / Sharing → set "anyone with the link" → copy the install link → paste it here and in README.md replacing the placeholder; generate once, do not regenerate after submission, verify on a fresh site). Demo video: pending. Repo: github.com/mohamedwael201193/burnrate.

## Status

| Claim | Where in code | Verified how | State |
|---|---|---|---|
| `PreToolUse` hook blocks the next tool call while over budget | hook wiring (pending) | not run | **pending — not yet verified live** |
| Real Claude Code cost parses and is idempotent | `src/otel.js`, `src/budget.js` | `npm test` on captured fixtures | tested locally |
| Approval adds the requested amount once | `src/budget.js` `approveIncrease` | `npm test` | tested locally |
| Refusal at Done when over budget | `src/resolvers.js` `validate` (wired in `src/index.js`) | `npm test` and local recording; Jira refusal not run | tested locally; Forge/Jira wiring not yet verified live |
| Panel approve (Edit Issues only) | `src/resolvers.js` `approve` | `npm test` with a stubbed permission answer; clicked in the local harness | tested locally; Forge/Jira wiring not yet verified live |
| Reserve through `rovo:mcp` from Claude Code | `manifest.yml` `rovo:mcp`; `reserve()` in `src/budget.js` | reserve logic tested via the fallback endpoint; `rovo:mcp` not run | not yet verified live |

The full table is in README.md.

## The 3-minute judge path

Assumes the owner has pre-seeded the sample issue (BURN-1: sample $2.00 budget, $2.37 spent, pending +$1.00 request), attached the validator to Done, and shared the ingest/MCP URLs and secret with judges outside the repo (pending owner step). If the sample issue is not seeded, use "Reproduce locally" below instead — the recorded fixture amounts are fractions of a cent from short haiku test sessions, so set a test budget below the recorded amount there.

| Time | Step | Expect | State |
|---|---|---|---|
| 0:00–0:45 | **MCP admin enable.** Atlassian Administration → Apps → Sites → your site → Connected apps → Burnrate → enable the external MCP tools (off by default). Then `claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`, run `/mcp` in Claude Code, authenticate, pick the site. | Tools `get-budget`, `reserve-budget`, `release-budget`, `request-increase`, `spend-report` listed. No approve tool. | pending — `rovo:mcp` OAuth call not yet verified live (Preview) |
| 0:45–1:45 | **Hook stop + Done refusal.** Ask Claude Code to work on BURN-1 (sample $2.37 spent of $2.00). Then try moving BURN-1 to Done in Jira. | Hook blocks the agent's next tool call with the over-budget message; Jira refuses Done: roughly "Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on." | pending — hook wiring and Done refusal not yet verified live; validator function tested locally |
| 1:45–2:30 | **Human approve.** In the Burnrate panel on BURN-1, click "Approve +$1.00" (needs Edit Issues). Move BURN-1 to Done again. | Budget reads $3.00 (sample), approve event shows your account, Done succeeds. The agent could not approve itself. | approval logic tested locally; panel click in Jira pending |
| 2:30–3:00 | **MCP reserve check.** Ask Claude Code: "Call burnrate get-budget for BURN-1, then reserve-budget for 0.50 USD, then reserve-budget for 5 USD." | First reservation `ok: true` with an id such as `res-1`; the $5.00 request is refused (above the unreserved remainder) with a message to call `request-increase` and wait. | reserve logic tested locally and via fallback MCP live; `rovo:mcp` path pending |

Fallback if external MCP cannot be enabled in the room (not the bonus path): the webtrigger MCP endpoint runs the same logic with underscore names, e.g. `request_increase` via curl with the shared secret — see README "MCP tools". Fallback reserve was verified live 2026-12-21.

**Code:** `validate` in `src/resolvers.js`; `verdict`, `reserve`, `approveIncrease` in `src/budget.js`; `handleIngest` and `checkSecret` in `src/ingest.js`; `rovo:mcp` block in `manifest.yml`.

## Criteria

Five criteria, 20% each. Evidence for each, and its state.

| Criterion | Evidence | State |
|---|---|---|
| Technical implementation | Forge modules in `manifest.yml`; pure ledger in `src/budget.js`; real OTLP fixtures in `test/fixtures/`; tests run by `npm test` | logic tested locally; Forge wiring not yet verified live |
| Design | Custom UI in `static/`; 16 screens in `.build/screens/` (14 local-recording harness screens, plus 2 landing screens from the landing page at `static/landing/index.html`) | seen locally at desktop and phone widths; not yet verified live in Jira |
| Potential impact | A control on AI spend per ticket. No savings figure is claimed. None has been measured. | not measured |
| Innovation | Hook checkpoint before the next tool call, Done validator as second gate, reservations through MCP, human approval with no agent approve tool | logic tested locally; hook and Done refusal pending live |
| Presentation | README.md, this file, landing page, demo video | video pending |

Bonus: we claim the MCP bonus through the `rovo:mcp` module only. The webtrigger MCP endpoint is a fallback and is not claimed as the bonus. We make no Teamwork Graph claim and no Rovo agent claim.

## Reproduce locally (no Atlassian account)

1. `npm test`. It needs no install, because the tests import only files in `src/`. Confirms the logic and the captured Claude Code payloads.
2. `npm --prefix static install && npm run build:ui`. Builds the two Custom UI apps.
3. `cd static && npm run build:shim && cd .. && npm run harness`. Dev-only server on `http://127.0.0.1:4747` with the same handlers. Default secret: `local-harness-secret`. Ingest is at `/ingest`, the fallback MCP endpoint at `/mcp`, the panel at `/panel/?issue=BURN-1`. The fallback curls work against it. In place of moving the issue, ask the validator function directly:

   ```
   curl -s -X POST http://127.0.0.1:4747/validate -H "content-type: application/json" -d '{"issue":{"key":"BURN-1"}}'
   ```

4. Read `docs/evidence/local-recording.json`: five real Claude Code sessions recorded against that harness.

What this does not cover: Forge wiring, Jira's refusal, the panel in Jira, and `rovo:mcp`. Those are in the "not yet verified live" rows above.
