# Burnrate+

**The agent is stopped by a hook before its next tool call when its Jira issue is over its AI budget.** Sample: a $2.00 budget, $2.37 spent — the Claude Code `PreToolUse` hook checks the issue ledger and blocks the next tool until a person approves more in the Burnrate panel. Real OpenTelemetry cost lands on the ticket, the agent reserves through MCP before expensive work, and a workflow validator also refuses Done while over budget.

> **Honest state:** hook deny verified live 2026-12-21T20:33:20Z (BURN-1 budget $0.001, spent $0.00449301, `permissionDecision: deny`; a hand-run tool-call payload against the live endpoint, evidence `docs/evidence/HOOK-DENY-LIVE.md`; a whole real Claude Code session was stopped mid-task by the hook, requested an increase, a human approved, and the resumed session completed on 2026-12-22 against the local harness running production code (not live Forge; evidence `docs/evidence/hook-session.json`)). Live on burnrate.atlassian.net (production environment only since 2026-12-22; development install uninstalled to unify data, Jira product): deploy, install, OTel ingest, issue property and fallback MCP verified live 2026-12-21; validator attached to Done and Done refusal + human raise + Done pass verified live in Jira 2026-12-21 (budget cut to $0.001, Done refused, human raised budget, Done passed); external MCP tools enabled in Atlassian Admin; install link obtained (in README/JUDGES, commit 195dbb0); click-through showed already-installed. Backend tests 141/141 (`npm test`). Fresh sample-scenario dashboard/panel/landing screens are in `docs/screens/` (local harness, SAMPLE-labelled, regenerated 2026-12-22); live-Jira screenshots still pending; panel budget set/raise was used live. Sub-cent deny amounts now format with enough precision (e.g. $0.0045 of $0.001), tested locally — the live capture above predates that formatting fix and read $0.00 of $0.00. `rovo:mcp` OAuth verified live 2026-12-21T22:28Z (get-budget, reserve $0.50 `res-2`, reserve $5 refused, request-increase $0.25 `inc-1`, release; development-suffixed tool names; evidence `docs/evidence/ROVO-OAUTH-LIVE.md`). Production deployed 2026-12-22 (v2.11.0 from commit 4902aa9, lint clean, tests 141/141; installed/up-to-date on burnrate.atlassian.net; fresh uninstall+reinstall verified on demo site one-atlas-x0t0v.atlassian.net; legacy shared secret variable removed from production). Production Done validator attached via workflow REST update and verified live 2026-12-22 (BURN-1/2/3 doneGate attached, gateLastSeenAt stamped); one SAMPLE +$1.00 increase on BURN-1 still pending human admin approval in the panel. Still pending: demo video YouTube upload; fresh-stranger browser click-through of the sharing link.

## Status

Live-verified 2026-12-21: Forge deploy + install on burnrate.atlassian.net, real Claude Code OTel spend landed on BURN-1 (recorded amount $0.00449301 — a short haiku test session, not a typical issue budget; the sample scenario used in these docs is $2.00 budget / $2.37 spent / +$1.00 request), issue property mirrored, fallback MCP reserve `res-1`, validator attached to Done, Done refusal + human raise + Done pass verified live in Jira 2026-12-21, hook deny verified live 2026-12-21T20:33:20Z (BURN-1 budget $0.001, spent $0.00449301, `permissionDecision: deny`; evidence `docs/evidence/HOOK-DENY-LIVE.md`), external MCP enabled, install link obtained (in README/JUDGES, commit 195dbb0); click-through showed already-installed, backend tests 141/141, UI build checked in CI, `rovo:mcp` OAuth verified live 2026-12-21T22:28Z (`docs/evidence/ROVO-OAUTH-LIVE.md`). Production deployed 2026-12-22 v2.11.0. demo video YouTube upload; fresh-stranger browser click-through.

"Tested locally" means `npm test` or a local run covers the claim. "Not yet verified live" means it has only been read from code or docs.

| Claim | Where in code | Verified how | State |
|---|---|---|---|
| `PreToolUse` hook blocks the agent's next tool call while the issue is over budget | `hooks/burnrate-hook.mjs` | Live 2026-12-21T20:33:20Z: BURN-1 budget $0.001, spent $0.00449301, PreToolUse Bash payload returned `permissionDecision: deny` JSON (`docs/evidence/HOOK-DENY-LIVE.md`) | verified live |
| Real Claude Code `api_request` logs parse (`cost_usd`, `request_id`, issue key) | `src/otel.js` `parseOtlpLogs` | `npm test` on `test/fixtures/otlp-real-logs.json`, captured from a local Claude Code run | tested locally |
| Exporter retries dedupe within the last 5,000 request/datapoint ids per issue (hashed window) | `src/budget.js` `applyPoints` | `npm test` incl. retry-after-401-requests probe | tested locally |
| Metrics honour delta and cumulative temporality | `src/otel.js`, `src/budget.js` | `npm test` | tested locally |
| Logs and metrics for one session do not double count (first source wins; source memory outlives display eviction, bounded at 1,000 sessions/issue) | `src/budget.js` `applyPoints` | `npm test` incl. session-eviction replay probe | tested locally |
| Reserve refuses amounts above the unreserved remainder; spend consumes reservations; release works | `src/budget.js` `reserve`, `release` | `npm test` | tested locally |
| Verdict is `within`, `at-risk`, `over` or `unconfigured` (no human-set budget; spent at budget is `over` everywhere — verdict, hook and Done validator) | `src/budget.js` `verdict` | `npm test` | tested locally |
| Ingest and MCP fallback fail closed without the correct secret | `src/ingest.js` `checkSecret` | `npm test` | tested locally |
| Agent tools include no approve tool | `src/mcp.js` `TOOLS`; `manifest.yml` `rovo:mcp` | `npm test` checks the fallback list; the `rovo:mcp` list was read from `manifest.yml` | tested locally |
| Human approval adds the requested amount once | `src/budget.js` `approveIncrease` | `npm test` | tested locally |
| Panel approve and set-budget need Edit Issues (checked as the user, fails closed) and record the approver | `src/resolvers.js` `approve`, `setBudget`, `mayEdit` | `npm test` (141/141) with a stubbed Jira permission answer; budget cut to $0.001 and human raise done in the live panel 2026-12-21 | set-budget/raise verified live; approve-request click tested locally |
| `rovo:mcp` tools check the caller: reads need Browse, writes need Edit Issues; a refusal reveals nothing about the issue | `src/resolvers.js` `runAction` | `npm test` with a stubbed Jira permission answer; OAuth calls verified live 2026-12-21T22:28Z | wiring verified live; permission-refusal path tested locally |
| Validator refuses Done while verdict is `over` | `src/resolvers.js` `validate`, wired in `src/index.js` | Live in Jira 2026-12-21: budget $0.001 vs spent $0.0045, Done refused with Burnrate message; budget raised to $5 by human, Done passed | verified live |
| Admin attaches the validator to the Done transition | Jira workflow editor; `manifest.yml` `jira:workflowValidator` | attached + refusal verified on burnrate.atlassian.net, 2026-12-21 | verified live |
| Agent calls reach the `rovo:mcp` module | `manifest.yml` `rovo:mcp` and action modules | OAuth live 2026-12-21T22:28Z on burnrate.atlassian.net: tools/list, get-budget, reserve $0.50 (`res-2`), reserve $5 refused, request-increase $0.25 (`inc-1`), release $0.50 (`docs/evidence/ROVO-OAUTH-LIVE.md`) | verified live (development-suffixed tools) |
| Issue property `burnrate` mirrors the summary | `src/index.js` `save` | mirrored on BURN-1, 2026-12-21 | verified live |
| Dashboard and issue panel (Custom UI) | `src/resolvers.js`, `static/` | Production build passes; fresh sample screens regenerated 2026-12-22 in `docs/screens/` (sample dashboard desktop/phone, sample panel over/within, landing desktop/phone, identity diagrams); panel budget cut/raise used live in Jira | panel verified live for budget set/raise; dashboard screens are local-harness |
| Dashboard lists only issues the viewer can browse (fails closed if Jira does not answer) | `src/resolvers.js` `getDashboard` | `npm test` with a stubbed Jira answer | tested locally; Forge/Jira wiring not yet verified live |
| JQL search on the `burnrate` property (search aliases `burnrateVerdict`, `burnrateSpentUsd`, ...) | `manifest.yml` `jira:entityProperty` | module passes the JSON schema in Forge CLI 16.2.0; no query has run | not yet verified live |
| Real Claude Code sessions reserve, spend, go over budget and ask for an increase, using the same handlers | `scripts/local-harness.mjs`, `scripts/record-local.mjs` | 5 real sessions on 2026-12-21, recorded in `docs/evidence/local-recording.json`. Jira is faked in the harness. | tested locally |
| No external egress | `manifest.yml` (no `permissions.external`) | read `manifest.yml` | not yet verified live |

## Local recording (not Forge)

These screens come from the local harness, not a Jira site. The spend is recorded and real: five short Claude Code haiku sessions sent it over OpenTelemetry, so the recorded amounts are fractions of a cent — test-session amounts, not typical budgets. For scale, the landing page and JUDGES.md use one labelled **sample** scenario: $2.00 budget, $2.37 spent, +$1.00 request. Issue titles, permissions and the approving person are stand-ins. The approval was clicked by the screenshot script.

| Over budget, agent asked for more | After approval |
|---|---|
| ![Sample scenario: panel over budget](docs/screens/sample-panel-over-desktop.png) | ![Sample scenario: panel within budget](docs/screens/sample-panel-within-desktop.png) |

![Sample scenario: dashboard overview](docs/screens/sample-dashboard-desktop.png)

Fresh screens in `docs/screens/` (regenerated 2026-12-22): sample dashboard desktop/phone, sample panel over/within, landing desktop/phone, identity diagrams. Sample screens are local-harness with SAMPLE-labelled data, not live Jira.

Static landing page: `static/landing/index.html` (self-contained, opens from file://; headline numbers are the one labelled sample scenario, $2.00 / $2.37 / +$1.00; recorded local-session amounts are labelled recorded).

Animations (all off under `prefers-reduced-motion`): count-up numbers, animated budget strips, a burn-curve figure (cumulative recorded spend vs budget), a sliding tab indicator, and an ember header.

## How it works

```
Claude Code --PreToolUse hook checks ledger------------> block next tool while over (deny verified live 2026-12-21T20:33:20Z)
Claude Code --get-budget / reserve-budget (MCP)----------> Forge rovo:mcp
Claude Code --OTLP api_request (cost_usd, request_id)----> webtrigger otel-ingest
                                                            |
                                  ledger in KVS + issue property "burnrate"
Done transition --> workflow validator --> refuse while spent >= budget (at budget = exhausted)
Human --> Burnrate panel, "Approve +$X" --> budget rises, hook lets work resume
```

1. A user with Edit Issues sets the budget for an issue in the Burnrate panel (sample scenario: $2.00). There is no default budget: until a human sets one (or approves an increase) the issue is `unconfigured` — budget $0, reservations refused, the hook denies, and spend that lands anyway is recorded and then blocks Done.
2. Before each tool call, the `PreToolUse` hook checks the issue verdict and blocks the tool while the issue is over budget (deny verified live 2026-12-21T20:33:20Z on BURN-1, budget $0.001 vs spent $0.00449301). This is a checkpoint between tool calls, not a guarantee against overspend: cost already incurred, and spend still in flight between telemetry exports, can take an issue past its budget before the hook sees it.
3. Before expensive work, Claude Code calls `get-budget`, then `reserve-budget`. A reservation above the unreserved remainder is refused.
4. Claude Code exports OpenTelemetry to the `otel-ingest` webtrigger. Each `claude_code.api_request` event carries `cost_usd` and `request_id`. The webtrigger checks the shared secret, adds each request's cost once, and consumes open reservations FIFO.
5. The ledger writes a summary to the issue property `burnrate`.
6. The validator on the Done transition refuses the move while spend is at or above budget — the same exact-budget rule the hook uses, so the two gates never disagree.
7. A person clicks Approve in the panel; then the budget rises. No agent tool can approve.

## Setup for admins

Use the Forge CLI logged in to the owning Atlassian account. The app is Jira only. Do not add Confluence (see Limitations).

1. **Deploy and install.**

   ```
   npm ci
   npm --prefix static ci && npm run build:ui
   npx forge register burnrate      # first time only: writes app.id
   npx forge lint
   npx forge deploy -e development
   npx forge install --site <your-site>.atlassian.net --product jira -e development
   ```

   - The UI build is required: `static/*/dist` is not in the repo.
   - App ID: bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c.
   - **Install link: https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira — generated once 2026-12-21, do not regenerate (regenerating invalidates it). Fresh-site install on one-atlas-x0t0v.atlassian.net via Forge CLI was verified 2026-12-21; signed-link click-through showed already-installed. Environment, plainly: production v2.11.0 deployed 2026-12-22 and installed/up-to-date on burnrate.atlassian.net and one-atlas-x0t0v.atlassian.net. Per Atlassian distribution docs, sharing links install the production environment. Fresh-stranger browser click-through of this link is still pending; do not regenerate it.

2. **Generate the install secret in the app.** Open the Burnrate+ dashboard, Setup tab, step 1: a site admin clicks **Generate install secret**. No Forge variable or terminal needed. The plaintext is stored only in Forge KVS secret storage (encrypted at rest) so an admin can reveal it again in Setup; the webtriggers check its SHA-256 hash from a plain KVS record. **Rotate secret** revokes the old value immediately. Without any secret, both webtriggers return 503 with that instruction; a wrong secret gets 401. A legacy `BURNRATE_SECRET` Forge variable (`forge variables set --encrypt BURNRATE_SECRET "<random value>" -e <env>`) is still accepted if set — Setup says so, because rotating the in-app secret does not revoke a variable left behind; delete the variable to fully rotate.

3. **Attach the validator to Done.** An admin does this in the workflow editor. Project settings, then Workflows, edit the workflow, select the transition into Done, then Rules, then Validators, then "Burnrate budget validator", then Publish. No REST attach is documented. Attached and refusal verified live on burnrate.atlassian.net 2026-12-21.

4. **Enable external MCP (optional).** This is needed for Claude Code to reach `rovo:mcp`. Atlassian Administration, then Apps, then Sites, then your site, then Connected apps, then Burnrate. Enable the tools. External clients are off by default.

Dashboard: the Jira global page "Burnrate+" has four tabs: Overview, Issues, Activity and Setup.

## Setup for Claude Code users

Set these variables before you start Claude Code. The Setup tab shows the real values. Replace the angle-bracket placeholders.

```
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json
export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT="<ingestUrl>"
export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT="<ingestUrl>"
export OTEL_EXPORTER_OTLP_HEADERS="x-burnrate-secret=<BURNRATE_SECRET>"
export OTEL_RESOURCE_ATTRIBUTES="burnrate.issue=BURN-1"
```

- The issue key attribute can be `burnrate.issue` (shown above) or `jira.issue`. Use one issue key per session.
- Budget numbers update on the metrics export interval, 60 s by default. Set `OTEL_METRIC_EXPORT_INTERVAL` (milliseconds) to change it.

Connect Claude Code to the app's MCP tools (the path that counts for the MCP bonus). Finish admin step 4 first.

```
claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/<APP_ID>
```

In Claude Code, run `/mcp`, choose `burnrate`, and authenticate. Pick the site in the OAuth consent. The Setup tab shows the `<APP_ID>` URL.

Fallback only (does not count for the MCP bonus):

```
claude mcp add --transport http burnrate-backup "<mcpUrl>" --header "x-burnrate-secret: <BURNRATE_SECRET>"
```

## MCP tools

These are the `rovo:mcp` tools, defined in `manifest.yml`. Agents see these names.

| Tool | Verb | What it does | Writes |
|---|---|---|---|
| `get-budget` | GET | Budget, spent, reserved, remaining, verdict | no |
| `reserve-budget` | CREATE | Reserves USD from the unreserved remainder. Refused if the amount does not fit, or if no human has set a budget yet. | reservation |
| `release-budget` | UPDATE | Releases the unused part of a reservation you made (owner identity only; a human can release any reservation in the panel) | reservation |
| `request-increase` | CREATE | Asks a human for more budget. Creates a pending request (max 3 pending per issue; an identical pending ask is returned, not duplicated). | request |
| `spend-report` | GET | Totals, open reservations, recent events, requests | no |

There is no approve tool. A person approves in the issue panel.

The webtrigger fallback (`mcp-endpoint`) runs the same logic with underscore names: `get_budget`, `reserve_budget`, `release_budget`, `request_increase`, `spend_report`.

## JQL examples

Not yet verified live. The search aliases come from the `jira:entityProperty` module in `manifest.yml` (property key `burnrate`): `burnrateVerdict` (string), `burnrateSpentUsd`, `burnrateRemainingUsd`, `burnrateBudgetUsd` (numbers).

```
burnrateVerdict = "over"
burnrateVerdict = "at-risk" AND project = BURN
burnrateSpentUsd > 4
burnrateRemainingUsd < 0
```

## Development

| Command | What it does | Needs an Atlassian account |
|---|---|---|
| `npm test` | Runs the unit tests and the captured-payload tests | no |
| `npm --prefix static install && npm run build:ui` | Builds the panel and dashboard into `static/issue-panel/dist` and `static/dashboard/dist` | no |
| `cd static && npm run build:shim` | Dev-only build with a fake bridge. Never deploy it. | no |
| `npm run harness` | Dev-only local server that runs the same handlers (`scripts/local-harness.mjs`). Needs `build:shim` for the UI. | no |
| `node scripts/screens.mjs` | Dev-only screenshots of the local recording. Needs playwright-core and Chromium in `$PW_DIR`. | no |
| `node scripts/otlp-capture.mjs [dir] [port]` | Local OTLP receiver that writes each POST body to a fixture file (default port 4318) | no |

`npm test` runs without `npm ci`. Backend tests: 141/141 passing (2026-12-22).

## Architecture and file map

| Path | Role |
|---|---|
| `manifest.yml` | Modules, scopes, runtime. No external egress. |
| `src/index.js` | Forge wiring: webtriggers, `rovo:mcp` actions, the issue property mirror, KVS and Jira calls |
| `src/resolvers.js` | Forge-free panel and dashboard resolvers, the validator `validate`, and the Edit Issues and browse checks |
| `src/budget.js` | Pure ledger: reserve, release, apply spend, verdict, set budget, approve, money formatting |
| `src/otel.js` | Parses OTLP http/json logs and metrics |
| `src/ingest.js` | Webtrigger handlers and the shared-secret check |
| `src/mcp.js` | Stateless MCP JSON-RPC handler for the fallback endpoint |
| `static/issue-panel`, `static/dashboard`, `static/shared` | Custom UI sources (built by `npm run build:ui`) |
| `hooks/burnrate-hook.mjs` | Claude Code `PreToolUse` hook: exact-match allowlist, fail-closed budget check |
| `src/transact.js` | Per-issue ledger transactions: in-process chain + cross-instance KVS lock |
| `scripts/` | Dev only: `local-harness.mjs`, `record-local.mjs`, `screens.mjs`, `otlp-capture.mjs`, `seed-sample.mjs` (labelled sample), `rogue-agent-drill.mjs` |
| `test/*.test.js`, `test/fixtures/` | Tests and redacted captured Claude Code payloads |
| `docs/evidence/` | Live-proof captures and the evidence index |

## Data and security

**Stored per issue** (one KVS key, `ledger:<KEY>`): budget, spent, reservations (id, amount, remaining, status, and a label for who reserved), spend events (model, cost, tokens), session totals keyed by Claude Code session id, recent request and datapoint ids for dedupe, increase requests (amount, reason up to 500 characters), and the approver's Atlassian account id on approval. The `burnrate` issue property holds a summary of the same numbers.

**Not stored:** prompts, responses, code, or file contents. The parser reads only the fields named in `src/otel.js`. Account and email attributes in Claude Code telemetry are not read. The test fixtures have those values redacted.

**Shared secret.** `BURNRATE_SECRET` is a Forge encrypted variable. Requests send it as `x-burnrate-secret` or as a Bearer token. It is compared as hashes in constant time. With no secret set, the endpoints fail closed (503). A wrong secret gets 401. The webtrigger URLs are public. The secret is the only check on them, and anyone with it can post spend to any issue key on that site.

**Trust model, plainly.** Spend is *agent-reported telemetry, secret-authenticated* — not unforgeable metering. Claude Code reports `cost_usd`; the shared secret proves the reporter holds the secret, not that the number is true. Anyone holding the secret (which lives in the agent's own environment for the hook and telemetry) can post spend to any issue key, and the hook is opt-in local config: remove it, or set `BURNRATE_FAIL_CLOSED=false`, and the stop is gone, leaving after-the-fact unreserved-spend flagging. What Burnrate guarantees is narrower and real: once spend is on the ledger, the hook denies the next tool call, Done is refused, and no agent tool can approve more — a person must. Unreserved spend (no reservation covering it) is flagged, never silently accepted as reserved.

**Egress.** `manifest.yml` declares no `permissions.external`, so the app makes no outbound requests.

**Scopes:** `storage:app`, `read:jira-work` (browse check and titles as the viewing user, and the Edit Issues check), `write:jira-work` (the app writes the `burnrate` issue property).


## Hook setup (Claude Code)

The Setup tab walks through this with copy blocks. In short: copy `hooks/burnrate-hook.mjs` into your project, merge the `PreToolUse` block into `.claude/settings.json` (or copy `.claude/settings.example.json`), and set `BURNRATE_MCP_URL` (fallback MCP webtrigger URL from Setup — the hook uses the fallback endpoint with the install secret, not `rovo:mcp`), `BURNRATE_SECRET` (the install secret revealed in Setup), and `BURNRATE_ISSUE`. The hook is fail-closed by default (`BURNRATE_FAIL_CLOSED=true`): if the budget cannot be checked, tool calls are denied; set it to `false` to fail open. It denies at spent ≥ budget; the four Burnrate tools that cannot spend (`get-budget`, `spend-report`, `request-increase`, `release-budget`) always pass, including the Forge MCP gateway's `_development`/`_production` suffixed names (`request-increase_development`); it never auto-approves.

Spend that lands with no open reservation covering it is flagged: per-event `unreservedUsd`, ledger total `unreservedUsd`/`unreservedSpend` in summaries and CSV export, shown in the activity feed. Raising an existing budget needs project admin; an editor cannot approve their own increase request — the labelled exception is a project admin approving their own (solo site: an admin could raise the budget directly anyway), recorded as `selfApproved` on the request, event and receipt. Identity is `context.principal.accountId` from Forge, never a payload field. The Done validator fails open if Burnrate itself errors, so an app outage cannot freeze Jira. Rogue-agent drill: `node scripts/rogue-agent-drill.mjs` (also in `npm test`).

## Limitations

- **Concurrency.** Ledger writes are serialized per issue (`src/transact.js`: in-process chain + cross-instance KVS create-if-absent lock with logical expiry). Residual races remain around expired-lock takeover (documented in that file); strict mutual exclusion would need conditional KVS entities. One agent session per ticket is still the assumed use.
- **Reservations are advisory, and the hook is a checkpoint, not a guarantee.** Real spend arrives after the fact and budget updates arrive on the telemetry export interval, so an issue can go past its budget before the hook or the Done validator sees the cost. The hook blocks the next tool call once the ledger shows over budget; it does not undo cost already incurred.
- **Validator attach is manual.** An admin must attach the validator to the Done transition in the workflow editor. No REST attach is documented, and an earlier REST attempt is reported to fail on the forum.
- **External MCP is off by default** until an admin enables it on a site; it is enabled on burnrate.atlassian.net (2026-12-21). The `rovo:mcp` OAuth call was verified live 2026-12-21T22:28Z against the development-suffixed tools; see `docs/evidence/ROVO-OAUTH-LIVE.md`.
- **`rovo:mcp` is Preview.**
- **The fallback MCP endpoint has no Jira user.** The shared secret is its only check, so whoever holds it can read and reserve on any issue key. The `rovo:mcp` path checks Jira permissions.
- **Jira only.** Jira plus Confluence `rovo:mcp` installs hit open forum bugs (46161, and related 103670 and 104088). Keep the install Jira only.
- **`app.rovo` metadata.** `manifest.yml` includes the `app.rovo` block (required from 2027-01-05). Whether `forge lint` in CLI 16.2.0 accepts it has not been verified in this environment; check before a production deploy.
- **Runtime.** `manifest.yml` sets `nodejs24.x`. `forge lint` must confirm it.
- **Webtrigger size limits** are not stated in the docs. Payloads seen so far are about 1 to 8 KB.

- **Dedupe and session bounds.** Retries dedupe within the last 5,000 hashed request ids and 5,000 datapoint ids per issue; a replay older than that window would count again. Log events with no `request_id` (and no timestamp+sequence pair) have no identity to dedupe on and always count. A metric datapoint with no timestamp dedupes on its full identity, so a genuinely new untimestamped delta identical in every field counts once (real Claude Code datapoints carry timestamps). Id-less (`unknown`) sessions take no logs-vs-metrics source lock, so neither source can silently drop the other; their cumulative marks are keyed by the shared label. Session source separation for named sessions is remembered for the last 1,000 sessions per issue. Cumulative-metric high-water marks (`acc`, per session+metric+type+model) are not pruned, so a very long-lived issue's ledger grows; marks recorded before the model was part of the key are not migrated, so a cumulative series replayed across that upgrade could recount once.
- **Exact budget, unconfigured issues, queue caps.** Spent exactly at budget is exhausted everywhere: verdict `over`, hook denies, Done refused (committed exactly at budget — spent plus reserved — is not over; reserved work may proceed). An issue no human has configured has no budget: verdict `unconfigured`, reservations refused, hook denies, Done passes only while nothing has been spent. Open reservations and pending increase requests are never evicted to make room — at 100 open reservations / 3 pending requests, new ones refuse until a human or expiry clears space.
- **Forecast suppression.** No burn-rate projection is shown until there are at least 3 spend events spanning at least 1 day and at least $0.05 of spend (`suppressed: 'insufficient-data'`); a one-minute burst never becomes "runs out in about 0 days".
- **Sample spend.** **Load sample** in the issue panel (that issue only) or **Seed sample data** in the dashboard (up to three recent issues) writes the labelled SAMPLE scenario to real KVS ledgers. It needs project admin and an untouched issue: one with a budget, a real request or hold, or real spend is refused. Two checks, **Reserve $0.50 as the agent** and **Check the Done gate**, run the real rules on a copy of the ledger: refused before the approval, allowed after it. They write nothing, post nothing, and do not count as the Done gate having run; a real Jira transition is still the only proof of that. Burnrate posts no Jira comment while an issue holds sample data. A real Done transition on such an issue is refused too, and the message says it is sample data. Clearing removes exactly the sample layer and restores the pre-seed budget. The seed search on a live site is not yet verified. `scripts/seed-sample.mjs` remains as the script path. Sample spend is tracked as `sampleSpendUsd`, badged SAMPLE in the panel and dashboard, and included in totals/verdict until cleared — it is labelled, not excluded.
- **Validator scope.** The Done validator checks the issue budget only, not the project cap, and fails open when Burnrate itself errors (an outage must not freeze Jira). `gateLastSeenAt` records when it last ran; "attached" means it has run, not proof it is still attached.
- **Project cap races.** Reserve/approve enforce the cap per issue transaction; two issues reserving concurrently can jointly pass it, and ingest spend is recorded even past the cap (the hook then stops further tool calls). Dashboard project totals count only issues the viewer can browse.
- **Hook allowlist.** Only exact server names pass unchecked (`burnrate`, `burnrate-backup`, `atlassian`, `rovo`, or `BURNRATE_MCP_SERVER` set to your exact registration name), and only `get-budget`, `spend-report`, `request-increase` and `release-budget` with at most the exact `_development`/`_production` environment suffix the Forge MCP gateway adds. Substring lookalikes such as `mcp__burnrate-evil__get_budget`, `request-increase_evil`, and bare `get_budget` are checked like any other tool.

## Use of AI tools

Burnrate+ was built with Claude Code. Agents wrote and reviewed parts of the code and docs. `docs/evidence/README.md` records what was checked and when.
