# Burnrate+ for judges

> **Live on burnrate.atlassian.net.** Ingest, property and fallback MCP verified live 2026-12-21; Done refusal and rovo:mcp OAuth pending. Each step is marked with its state.

## Summary

Burnrate+ puts an AI spend budget on each Jira issue. Claude Code reserves budget through the `rovo:mcp` module before it works. Its real OpenTelemetry cost lands on the issue. A workflow validator refuses Done while the issue is over budget. Only a person can raise the budget, in the issue panel.

Links: App ID bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c. Install link TODO (distribution). Demo video TODO. Repo github.com/mohamedwael201193/burnrate.

## Status

| Claim | Where in code | Verified how | State |
|---|---|---|---|
| Real Claude Code cost parses and is idempotent | `src/otel.js`, `src/budget.js` | `npm test` on captured fixtures | tested locally |
| Approval adds the requested amount once | `src/budget.js` `approveIncrease` | `npm test` | tested locally |
| Refusal at Done when over budget | `src/resolvers.js` `validate` (wired in `src/index.js`) | `npm test` and local recording; Jira refusal not run | tested locally; Forge/Jira wiring not yet verified live |
| Panel approve (Edit Issues only) | `src/resolvers.js` `approve` | `npm test` with a stubbed permission answer; clicked in the local harness | tested locally; Forge/Jira wiring not yet verified live |
| Reserve through `rovo:mcp` from Claude Code | `manifest.yml` `rovo:mcp`; `reserve()` in `src/budget.js` | reserve logic tested via the fallback endpoint; `rovo:mcp` not run | not yet verified live |

The full table is in README.md.

## Stop 1: the refusal (about 90 seconds)

Needs: a company-managed project with key `BURN` and an issue `BURN-1` (create them if they are missing; sample data is allowed). The validator must be attached to Done by an admin. The shared secret. The owner gives it to judges outside the repo (TODO: channel).

1. Open BURN-1. In the Burnrate panel, set the budget to 0.0001.
2. Send one captured Claude Code cost event to the ingest URL shown on the Setup tab:

   ```
   curl -s -X POST "<ingestUrl>" -H "x-burnrate-secret: <secret>" -H "content-type: application/json" --data-binary @test/fixtures/otlp-real-logs.json
   ```

3. The panel shows spent about $0.0002 against a $0.0001 budget. Verdict: over.
4. Move BURN-1 to Done.

**Expect:** Jira blocks the move. The message reads roughly: "Burnrate: BURN-1 has spent $0.0002 of its $0.0001 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on."

**State:** not yet verified live.

**Code:** `validate` in `src/resolvers.js`; `verdict` in `src/budget.js`; `handleIngest` and `checkSecret` in `src/ingest.js`.

## Stop 2: approve, then see it pass (about 90 seconds)

1. Ask for more budget with the fallback MCP endpoint (not the bonus path; it is here for judges without Claude Code):

   ```
   curl -s -X POST "<mcpUrl>" -H "x-burnrate-secret: <secret>" -H "content-type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"request_increase","arguments":{"issueKey":"BURN-1","amountUsd":1,"reason":"judge test"}}}'
   ```

2. In the Burnrate panel, a pending request appears with an "Approve +$1.00" button. Click it. You need Edit Issues on BURN-1.
3. Move BURN-1 to Done again.

**Expect:** the move succeeds. The budget reads about $1.00. The panel shows an approve event with your account. The agent could not do step 2 itself.

**State:** not yet verified live.

**Code:** `approveIncrease` in `src/budget.js`; `approve` and `mayEdit` in `src/resolvers.js`; `static/issue-panel/src/App.jsx`.

## Stop 3: reserve through MCP (about 90 seconds)

Needs: an admin has enabled external MCP tools for the site. Claude Code installed.

1. In a terminal:

   ```
   claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/<APP_ID>
   ```

   Run `/mcp` in Claude Code, choose `burnrate`, and authenticate. Pick the site in the consent screen.
2. Ask Claude Code: "Call burnrate get-budget for BURN-1, then reserve-budget for 0.5 USD."
3. Ask for more than is left, for example 50 USD.

**Expect:** the first reservation returns `ok: true` with a reservation id such as `res-1`. The panel shows a reserve event. The second request is refused with a message telling the agent to call request-increase and stop.

**State:** not yet verified live. `rovo:mcp` is Preview.

**Code:** `rovo:mcp` block and action modules in `manifest.yml`; `getBudget`, `reserveBudget` in `src/index.js`; `reserve` in `src/budget.js`.

## Criteria

Five criteria, 20% each. Evidence for each, and its state.

| Criterion | Evidence | State |
|---|---|---|
| Technical implementation | Forge modules in `manifest.yml`; pure ledger in `src/budget.js`; real OTLP fixtures in `test/fixtures/`; tests run by `npm test` | logic tested locally; Forge wiring not yet verified live |
| Design | Custom UI in `static/`; 16 screens in `.build/screens/` (14 local-recording harness screens, plus 2 landing screens from the landing page at `static/landing/index.html`) | seen locally at desktop and phone widths; not yet verified live in Jira |
| Potential impact | A control on AI spend per ticket. No savings figure is claimed. None has been measured. | not measured |
| Innovation | Done as the hard stop; reservations through MCP; a human-only increase with no agent approve tool | logic tested locally; not yet verified live |
| Presentation | README.md, this file, demo video | video TODO (needs live deploy) |

Bonus: we claim the MCP bonus through the `rovo:mcp` module only. The webtrigger MCP endpoint is a fallback and is not claimed as the bonus. We make no Teamwork Graph claim and no Rovo agent claim.

## Reproduce locally (no Atlassian account)

1. `npm test`. It needs no install, because the tests import only files in `src/`. Confirms the logic and the captured Claude Code payloads.
2. `npm --prefix static install && npm run build:ui`. Builds the two Custom UI apps.
3. `cd static && npm run build:shim && cd .. && npm run harness`. Dev-only server on `http://127.0.0.1:4747` with the same handlers. Default secret: `local-harness-secret`. Ingest is at `/ingest`, the fallback MCP endpoint at `/mcp`, the panel at `/panel/?issue=BURN-1`. The curls in Stops 1 and 2 work against it. In place of moving the issue, ask the validator function directly:

   ```
   curl -s -X POST http://127.0.0.1:4747/validate -H "content-type: application/json" -d '{"issue":{"key":"BURN-1"}}'
   ```

4. Read `docs/evidence/local-recording.json`: five real Claude Code sessions recorded against that harness.

What this does not cover: Forge wiring, Jira's refusal, the panel in Jira, and `rovo:mcp`. Those are in the "not yet verified live" rows above.
