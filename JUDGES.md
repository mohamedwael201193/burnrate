# Burnrate+ for judges

**A Jira issue gets an AI budget. Over it, the coding agent is stopped before its next tool call, Done is refused, and only a person can approve more.**

| You have | Do this | You see |
|---|---|---|
| A browser | [Play the demo mirror](https://burnrate-mirror.vercel.app); the stop plays by itself, then press the black key | The agent denied, Done refused, your approval, then Done. The app's own screens and rules on sample data, not live Jira. The sample starts at $2.37 of $2.00 everywhere; here the agent works on after your approval, so the ticket closes at $2.48 of $3.00 |
| A terminal | `npm run judge`, no install, no Atlassian account | The same path through the production handlers, PASS or REFUSED per step |
| A Jira site where you are project admin | Install with the link below, open an untouched issue, click **Load sample** in the Burnrate panel | $2.37 of $2.00 refused three times, then allowed after you approve |

**Verified live in Jira** (21 and 22 December 2026): on the **development** install, a whole Claude Code session stopped mid-work, approved and finished, its real cost on the ticket, every refusal and approval rule, and the `rovo:mcp` tools over OAuth; on the **production** install, Done refused at $2.37 of $2.00 (sample data) and JQL on the budget.<br>
**Not verified live yet:** the `rovo:mcp` sign-in and agent cost on the production install. An admin first has to press **Enable tools** and generate the install secret there. [Dates and environments](#deployment-and-proof-dates).

## Summary

**The agent is stopped by a hook before its next tool call when its Jira issue is over its AI budget.** Sample scenario used below: $2.00 budget, $2.37 spent, agent asks for +$1.00, a person approves in the panel, work resumes. Around that checkpoint: Claude Code reserves budget through the `rovo:mcp` module before expensive work, its real OpenTelemetry cost lands on the issue, and a workflow validator refuses Done while over budget. A person raises the budget in the issue panel; no agent tool can approve. The hook is a checkpoint between tool calls — spend already incurred or still in flight between telemetry exports can pass the budget before the ledger shows it. Measured on deliberately tiny budgets: 3.05× the budget in the local recording (`npm run replay`), 1.38× to 1.42× in three sessions on live Forge ([development](docs/evidence/FOUNDATION-LIVE.md)).

**In production v2.20.0** (deployed 2026-12-22 from commit aa9af12): from 80% spent the hook tells the agent to land its work and denies starting subagents, an optional `SessionStart` entry opens the session with the budget, every refused MCP call carries a `code` and `nextAction`, each issue can replay its spend against another budget, and the dashboard shows cost per Done issue (blank below three). README "Try to break it" lists what gets past us.

Links: App ID bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c. Install link: https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira (generated once, do not regenerate; fresh-site CLI install verified; click-through showed already-installed). Repo: github.com/mohamedwael201193/burnrate.

## Status

| Claim | Where in code | Verified how | State |
|---|---|---|---|
| `PreToolUse` hook blocks the next tool call while over budget | `hooks/burnrate-hook.mjs` | Live 2026-12-21T20:33:20Z: BURN-1 $0.001 budget / $0.00449301 spent → a hand-run payload got `permissionDecision: deny` (`docs/evidence/HOOK-DENY-LIVE.md`) | verified live |
| Real Claude Code cost parses and is idempotent | `src/otel.js`, `src/budget.js` | `npm test` on captured fixtures | tested locally |
| Approval adds the requested amount once | `src/budget.js` `approveIncrease` | `npm test` | tested locally |
| Refusal at Done when over budget | `src/resolvers.js` `validate` (wired in `src/index.js`) | Live Jira 2026-12-21: refused at $0.0045 spent / $0.001 budget, passed after human raise to $5 | verified live |
| Approve: Edit Issues, never your own request, project admin when the requester is unverified | `src/resolvers.js` `approve` | Live Forge, development, 2026-12-22: full, partial, reject, self-approve refused ([capture](docs/evidence/FOUNDATION-LIVE.md); the person and the permission answers were scripted). Budget cut and raise clicked in the live panel 2026-12-21 | rules verified live; the approve button itself clicked only in the local harness |
| Reserve through `rovo:mcp` (OAuth) | `manifest.yml` `rovo:mcp`; `reserve()` in `src/budget.js` | Live 2026-12-21T22:28Z: get-budget, reserve $0.50 (`res-2`), reserve $5 refused, request-increase $0.25 (`inc-1`), release (`docs/evidence/ROVO-OAUTH-LIVE.md`) | verified live (development-suffixed tools) |

The full table is in README.md.

## Deployment and proof dates

- **Production** is the only environment installed on burnrate.atlassian.net since 2026-12-22. v2.20.0 (commit aa9af12) was deployed 2026-12-22T06:55Z as a minor version; both installs report up-to-date, with no new consent. A fresh uninstall and reinstall was verified on a demo site with v2.11.0.
- **21 December, development install:** OTel ingest, issue property, fallback MCP, Done refusal, human raise, Done pass; hook deny to a hand-run payload at 20:33:20Z ([capture](docs/evidence/HOOK-DENY-LIVE.md)); `rovo:mcp` over OAuth at 22:28Z ([capture](docs/evidence/ROVO-OAUTH-LIVE.md)).
- **22 December, production install:** JQL and the attached Done validator ([capture](docs/evidence/PRODUCTION-API-PROOF.md)); Done transitions that ran the validator on v2.17.0 and v2.19.0, and storage reads with no 404 ([capture](docs/evidence/PRODUCTION-DEPLOY.md)).
- **22 December, production install, v2.20.0:** Jira refused Done on BURN-1 at $2.37 of $2.00 (sample data) at 06:56:47Z, let BURN-2 and BURN-3 through, and `burnrateVerdict = "over"` returned BURN-1 only ([capture](docs/evidence/PRODUCTION-DEPLOY.md)).
- **22 December, development install:** every control tried once, and three real Claude Code sessions stopped; two were approved and finished ([capture](docs/evidence/FOUNDATION-LIVE.md)). People were scripted. Development is no longer installed anywhere.
- **Local harness, production code:** the first whole session, stopped, approved and finished ([capture](docs/evidence/hook-session.json)).
- **Not confirmed yet:** the weekly privacy run (account IDs reported and erased) is deployed but has not run on a live site.
- **Waiting on a site admin:** no install secret has been generated in production, so both webtriggers answer 503 on purpose. Until then no telemetry and no recorded stop can reach the production site. The external MCP tools also need **Enable tools** on the production install; that is not confirmed, so the production sign-in is untested. One SAMPLE +$1.00 request on BURN-1 is waiting for a person to approve it.
- **Tests:** `npm test` 187/187 and `npm run judge` 16/16, both local.
- **Still to do:** the demo video upload, and a click-through of the install link by someone new.

## The 3-minute judge path

Self-serve on a fresh install, no owner pre-seeding and no secret shared outside the repo: open the Burnrate+ dashboard **Setup** tab and follow it top to bottom — (1) site admin generates the install secret in-app (reveal/rotate there; plaintext only in KVS secret storage, hash checked by the webtriggers), (2) connect Claude Code + install the PreToolUse hook from the copy blocks, (3) **Seed sample data** in one click (labelled SAMPLE: $2.00 budget / $2.37 spent / +$1.00 pending on one issue, plus two within budget; untouched issues only, no Jira comment, clear or reset any time). Attaching the validator to Done remains a manual workflow-editor step (Setup step 5 says how). The path below is the same scenario on the owner's site.

**Start here: about one minute, no Claude Code, no secret, no workflow edit.** You need to be project admin.

| Do | Expect |
|---|---|
| Open any new issue, open the Burnrate panel, click **Load sample** | $2.37 of $2.00 spent, badged SAMPLE, an agent asking for +$1.00 |
| Look at the three checks. They run themselves: the agent stop, a $0.50 reservation, the Done gate | Agent stop denied ("Agent stopped before Bash — $2.37 of $2.00"), the other two refused, with the exact words the agent and Jira get |
| Click **Approve +$1.00** (or **Approve cheapest +$0.38**, **Approve part**, **Reject**) | Budget $3.00, a receipt with your account |
| Look at the checks again. They ran again when the numbers changed | All allowed; $0.13 would be left after the reservation. (After the cheapest approval Done is allowed but $0.50 still is not: only $0.01 is free) |
| Click **Clear sample** | The issue is as it was before |

The three checks are dry runs of the real rules on a copy of the ledger. State: verified on live Forge (development, 2026-12-22), tested locally (`npm test`, 187/187) and in `npm run judge`; a real hook denial additionally writes the stop record to the issue via `burnrate/stop` (same webtrigger, secret-authenticated, amounts stamped from the ledger, nothing recorded while within budget), which the panel and dashboard then show as "Agent stopped before <tool> — $x of $y". Recorded stops were verified live on development on 2026-12-22.

**Then the full path, with a real agent:**

| Time | Step | Expect | State |
|---|---|---|---|
| 0:00–0:45 | **MCP admin enable**, once per installation: Atlassian Administration → Apps → Sites → your site → Connected apps → Burnrate+ → Details → **Enable tools**. Off by default; until then the sign-in page has no site to pick. (It was on for the development install on 2026-12-21. The production install needs it again, and that is not confirmed yet.) Then `claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`, run `/mcp` in Claude Code, authenticate, pick the site. | Tools `get-budget`, `reserve-budget`, `release-budget`, `request-increase`, `spend-report` listed. No approve tool. | OAuth verified live 2026-12-21T22:28Z (Preview; development-suffixed tool names) |
| 0:45–1:45 | **Hook stop + Done refusal.** Ask Claude Code to work on BURN-1 (sample $2.37 spent of $2.00). Then try moving BURN-1 to Done in Jira. | Hook blocks the agent's next tool call with the over-budget message; Jira refuses Done: roughly "Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on." | Done refusal + raise + pass and hook deny both verified live 2026-12-21 (hook 20:33:20Z, $0.001 / $0.00449301) |
| 1:45–2:30 | **Human approve.** In the Burnrate panel on BURN-1, click "Approve +$1.00" (needs Edit Issues; the seeded sample request is unverified, so the approver must be a project admin). Move BURN-1 to Done again. | Budget reads $3.00 (sample), approve event shows your account, Done succeeds. No agent tool approves; an editor cannot approve their own request, an unverified (fallback) request needs a project admin, and a project admin approving their own request is the labelled solo-site exception (`selfApproved` on the receipt) so a lone judge never dead-ends. | panel budget set/raise clicked live 2026-12-21; approve rules verified on live Forge, development, 2026-12-22 |
| 2:30–3:00 | **MCP reserve check.** Ask Claude Code: "Call burnrate get-budget for BURN-1, then reserve-budget for 0.50 USD, then reserve-budget for 5 USD." | First reservation `ok: true` with an id such as `res-1`; the $5.00 request is refused (above the unreserved remainder) with a message to call `request-increase` and wait. | verified live via `rovo:mcp` OAuth 2026-12-21T22:28Z (`res-2`, $5 refused) |

Fallback if external MCP cannot be enabled in the room (not the bonus path): the webtrigger MCP endpoint runs the same logic with underscore names, e.g. `request_increase` via curl with the shared secret — see README "MCP tools". Fallback reserve was verified live 2026-12-21.

**Code:** `validate` in `src/resolvers.js`; `verdict`, `reserve`, `approveIncrease` in `src/budget.js`; `handleIngest` and `checkSecret` in `src/ingest.js`; `rovo:mcp` block in `manifest.yml`.

## Judge FAQ

**Does it stop the agent, or only warn?** It stops it. At 100% spent the hook denies every tool call except the four Burnrate tools that cannot spend, and loading those four. From 80% it warns and denies subagents.

**So can an issue never go over budget?** It can. Cost arrives after each request, and the hook acts between tool calls. On deliberately tiny budgets the recorded sessions halted at 1.38× to 3.05×.

**What if a developer deletes the hook?** The stop is gone. Reported spend still lands, is flagged when it was not reserved, and Done is still refused over budget.

**Can the agent approve its own increase?** No tool lets it, and an editor cannot approve their own request. A project admin can approve their own, for one-person sites, and the receipt says so. A Jira admin who can see the project counts as a project admin.

**Is the spend figure trustworthy?** It is Claude Code's own cost report, sent with an install secret. The secret proves who holds it, not that the number is true.

**Which parts ran on live Jira?** On the development install: whole sessions stopped, approved and finished, and every refusal rule (22 December, people scripted); `rovo:mcp` over OAuth (21 December). On the production install: Done refused and passed on sample data, and JQL (22 December). Agent cost and the MCP sign-in have not run on production yet.

**What does it save?** Unknown. We have not measured it and claim nothing.

**Why no Rovo agent or Teamwork Graph claim?** The Rovo agent ships in the manifest but has not been exercised live. Teamwork Graph is not used.

## Criteria

Five criteria, 20% each. Evidence for each, and its state.

| Criterion | Evidence | State |
|---|---|---|
| Technical implementation | Forge modules in `manifest.yml`; pure ledger in `src/budget.js`; real OTLP fixtures in `test/fixtures/`; backend tests 187/187 by `npm test` | logic tested locally (187/187); every control verified on live Forge ([development](docs/evidence/FOUNDATION-LIVE.md)); Done refusal and JQL on production |
| Design | Custom UI in `static/`; fresh sample screens in `docs/screens/` (sample dashboard desktop/phone, sample panel over/within, landing desktop/phone, regenerated 2026-12-22; local harness, SAMPLE-labelled) | seen locally at desktop and phone widths; panel budget set/raise used live in Jira |
| Potential impact | A control on AI spend per ticket. No savings figure is claimed. None has been measured. | not measured |
| Innovation | Hook checkpoint before the next tool call with the stop recorded on the issue, Done validator as second gate, reservations through MCP, human approval with no agent approve tool | whole sessions stopped and finished on live Forge 2026-12-22 (development); Done refusal on production |
| Presentation | README.md, this file, landing page, demo video | video pending |

Bonus: we claim the MCP bonus through the `rovo:mcp` module only. The webtrigger MCP endpoint is a fallback and is not claimed as the bonus. We make no Teamwork Graph claim and no Rovo agent claim: Rovo agent included, production proof pending (in the deployed v2.20.0 manifest; not yet exercised live).

## Reproduce locally (no Atlassian account)

1. `npm run judge` — one command, no install, no Atlassian account: reserve → measure → hook deny + stop record → human approve → Done gate through the production handlers, PASS/REFUSED per step, non-zero exit if any gate does not hold (KVS/Jira are labelled stand-ins; the $2.37 is the labelled sample sent as OTLP). Then `npm test` (187/187) for the logic and the captured Claude Code payloads.
2. `npm --prefix static install && npm run build:ui`. Builds the two Custom UI apps.
3. `cd static && npm run build:shim && cd .. && npm run harness`. Dev-only server on `http://127.0.0.1:4747` with the same handlers. Default secret: `local-harness-secret`. Ingest is at `/ingest`, the fallback MCP endpoint at `/mcp`, the panel at `/panel/?issue=BURN-1`. The fallback curls work against it. In place of moving the issue, ask the validator function directly:

   ```
   curl -s -X POST http://127.0.0.1:4747/validate -H "content-type: application/json" -d '{"issue":{"key":"BURN-1"}}'
   ```

4. Read `docs/evidence/local-recording.json`: five real Claude Code sessions recorded against that harness.

What this does not cover: the live Forge/Jira proofs above — those need the deployed site.

Hook wiring for the 3-minute path: copy `.claude/settings.example.json` to `.claude/settings.json` and set `BURNRATE_MCP_URL`/`BURNRATE_SECRET`/`BURNRATE_ISSUE` (fallback endpoint, fail-closed by default). Editor self-approval is refused; admin self-approval is labelled (solo site); an unverified fallback request needs a project admin; identity is `context.principal.accountId`; raising a budget needs project admin; validator fails open on app error and checks the issue budget, not the project cap. Unreserved spend is flagged on the ledger (`unreservedUsd`). Trust model: spend is agent-reported telemetry, secret-authenticated — the guarantee is the stop plus human-only approval, not metering integrity. Environment: production v2.20.0 deployed 2026-12-22; fresh-stranger browser click-through pending.
