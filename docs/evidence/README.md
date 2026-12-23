# Evidence index

Proof artifacts for Burnrate+, one row per claim. A row is only marked
**captured** when the artifact named shows it; anything else is **pending**
and must not be cited as live proof. Local-harness recordings are labelled
as such — they run the production `src/` code, but they are not a live Jira
site. The live site is burnrate.atlassian.net; production runs v4.1.0 (fresh reinstall was verified on a demo site with v2.11.0). Live proofs below name their environment.

## Captured live (burnrate.atlassian.net, 2026-12-23, development v3 and v4, production v3.1.0)

| Claim | Artifact | What it shows, exactly |
| --- | --- | --- |
| One taker per expired lock; a late save refused; an older or deleted record noticed | [`V4.1-LIVE.md`](V4.1-LIVE.md) | Development v4.1, Forge storage, called by script. No Jira ticket involved |
| A secret opens one project; who may confirm a cost; the signature covers the whole record; people's own tickets close freely | [`V4-LIVE.md`](V4-LIVE.md), [`v4-live.json`](v4-live.json) | Development v4, 37 entries. Also the workflow condition's expression evaluated by Jira, the badge's answer, the account-ID report accepted by Atlassian, and the guided demo. Scripted people and amounts |
| Jira refuses Done when the provider billed more than was reported | [`PROVIDER-LIVE.md`](PROVIDER-LIVE.md), [`provider-live.json`](provider-live.json) | Development, 44 entries: $0.01 against $4.50 refused with 400, counted, 204. Forged, changed and replayed receipts refused. Hooks deleted, strict verification, guided demo, uninstall. Scripted person and amounts |
| Production refuses Done over budget and without a receipt; new JQL fields | same file | Production v3.1.0, sample tickets, REST API |

## Captured live (burnrate.atlassian.net, 2026-12-21, development install)

| Claim | Artifact | What it shows, exactly |
| --- | --- | --- |
| `rovo:mcp` OAuth call works end to end | [`docs/evidence/ROVO-OAUTH-LIVE.md`](ROVO-OAUTH-LIVE.md) | 2026-12-21T22:28Z: token exchange, MCP initialize and tools/list all 200; get-budget on BURN-1 ($5.00 budget, $0.00449301 spent), reserve $0.50 (`res-2`), reserve $5.00 refused, request-increase $0.25 (`inc-1`, requester identity unverified so a project admin must approve), release $0.50. Tool names carried the `_development` environment suffix. No token or code recorded. |
| PreToolUse hook denies while over budget | [`docs/evidence/HOOK-DENY-LIVE.md`](HOOK-DENY-LIVE.md) | 2026-12-21T20:33:20Z: BURN-1 budget cut to $0.001 in the panel, spent $0.00449301, a hand-run PreToolUse Bash payload returned `permissionDecision: deny`. This is the hook answering a real payload against the live ledger — not a live Claude Code session stopped mid-work; that came on 2026-12-22, next section. |
| Fallback MCP endpoint + real OTel spend on BURN-1 | [`docs/evidence/LIVE-PROOF.md`](LIVE-PROOF.md) §1 | Live fallback MCP `initialize`/`tools/list` (exactly 5 tools, no approve tool), `get_budget` and `spend_report` with exact numbers: spent $0.00449301 from two real Claude Code haiku sessions, reservation `res-1`, budget cut to $0.001 and human raise back to $5 recorded as events. §§2–3 of that file are superseded by the two rows above. |
| Panel budget set/raise by a human | [`docs/evidence/HOOK-DENY-LIVE.md`](HOOK-DENY-LIVE.md), [`docs/evidence/LIVE-PROOF.md`](LIVE-PROOF.md) §1 | The $0.001 cut and the raise back to $5 were done in the live issue panel. |

## Captured live (demo site, 2026-12-22, development install, temporary project)

| Claim | Artifact | What it shows, exactly |
| --- | --- | --- |
| The controls work on live Forge: secret, five tools, reserve, ingest, hook, Done gate, approve/partial/reject, project cap, receipts, sample | [`docs/evidence/FOUNDATION-LIVE.md`](FOUNDATION-LIVE.md), [`foundation-live.json`](foundation-live.json) | 07:03–07:15Z, 96 entries. Real: Forge runtime and storage, webtriggers, Jira moves, properties, comments, JQL. Scripted: the people, their permission answers, and the cost on every ticket but three. |
| Done refused over budget, approval, Done passes | [`foundation-live.json`](foundation-live.json) #27, #32, #37 | 2026-12-22, development install: Jira answered 400 with the Burnrate message, a scripted person approved, Done then answered 204. A refusal was also seen on 2026-12-21 but was not captured; only the budget cut/raise events are, in [`LIVE-PROOF.md`](LIVE-PROOF.md) §1. Jira's own refusal text is captured for production in [`PRODUCTION-DEPLOY.md`](PRODUCTION-DEPLOY.md). |
| A real Claude Code session stopped mid-work, approved, resumed, finished, Done | same files, BRPROOF-9 (and BRPROOF-5, which stopped at the 93% warning) | Denied at $0.0061 of $0.0055, asked for +$0.10, Done refused, approved by a scripted person, same session finished all eight files, Done passed. Ledger equals Claude Code's own total. |

## Captured locally (not Forge, not live Jira)

| Artifact | What it proves | Surface |
| --- | --- | --- |
| [`BILLING-SESSION.md`](BILLING-SESSION.md), [`billing-session.json`](billing-session.json) | A real agent on a 14-file refactor, five times on budgets from $0.20 to $1.00: reserve, cost, the 80% note, a denied command, ask, approve, finish, and the Done check refusing and allowing. Also how far each run went over, and two runs nothing stopped in time. Ledger equal to Claude Code's own total in all five | Local harness, real Claude Code (Opus), budget tools over the backup endpoint. **Not** Forge, **not** Atlassian MCP |
| [`GATE-SESSION.md`](GATE-SESSION.md), [`gate-session.json`](gate-session.json) | The same refactor through the gate, which prices each model request before it is sent: seven runs on $0.20 to $0.40, none over. Three runs with Claude Code's own `--max-budget-usd` beside it | Local harness, real Claude Code (Opus) — **not** Forge, **not** live Jira |
| [`CODING-SESSION.md`](CODING-SESSION.md), [`coding-session.json`](coding-session.json) | The whole chain with a real agent on a real bug fix: reserve, cost, an edit denied at the limit, ask, a click in the panel, finish, 3 of 3 tests. Ledger equal to Claude Code's own total, $0.00881633. A second run wound down at 80% without a denial | Local harness, real Claude Code (haiku), budget tools over the backup endpoint. **Not** Forge, **not** Atlassian MCP |
| [`TICKET-SESSION.md`](TICKET-SESSION.md) | Two real Claude Code sessions with tickets required: refused without the MCP server, ran with it, Done waited for a confirmation | Local harness with a stand-in Atlassian MCP server. **Not** Forge |
| [`JUDGE-RUN.md`](JUDGE-RUN.md) | The full output of one `npm run judge` | Local, stand-ins for Jira and storage |
| [`SETUP-SESSION.md`](SETUP-SESSION.md) | A folder connected only by `burnrate-setup.mjs`: real Claude Code cost lands to the last digit, the agent stops at the limit, and a session started without the env file is denied | Local harness, real Claude Code (haiku) — **not** Forge |
| [`local-recording.json`](local-recording.json) | Real Claude Code sessions' OpenTelemetry spend landing on issue ledgers, budgets set through the real resolver, MCP reserve/request flows | Local harness (`scripts/local-harness.mjs`) — **not** Forge, **not** live Jira |
| `npm run attacks` (59/59 blocked) | Ways to reach Done without the cost being accounted for, through `src/index.js`, with no local hook | Local; storage and Jira are stand-ins |
| `npm test` (490/490) | Ledger accounting, the gate's prices and holds, dedupe, eviction, exact-budget and unconfigured-issue rules, hook decisions, validator, permission gates | Local, no Atlassian account |

| [`hook-session.json`](hook-session.json) | Real Claude Code (haiku, high effort) session on BURN-7, budget $0.0012: read a.txt+b.txt, next tool denied by the PreToolUse hook at $0.0014 spent, agent called request_increase (+$0.05, `inc-1`), human approved in the resolver, same session resumed and completed all 8 files | Local harness (production `src/` + hook + OTel + MCP; Jira edges faked) — **not** live Forge |
| [`../screens/sample-dashboard-desktop.png`](../screens/sample-dashboard-desktop.png), [`../screens/sample-panel-over-desktop.png`](../screens/sample-panel-over-desktop.png), [`../screens/landing-desktop.png`](../screens/landing-desktop.png) (+ mobile/within) | Fresh sample-scenario screens, SAMPLE-labelled ($2.37 of $2.00, +$1.00 pending, cheapest unblock +$0.38) | Local harness / static landing, regenerated 2026-12-23 — **not** live Jira |

## Captured live (burnrate.atlassian.net, 2026-12-22, production install, API/CLI)

| Claim | Artifact | What it shows, exactly |
| --- | --- | --- |
| JQL search on the `burnrate` issue property; production install/secret state | [`docs/evidence/PRODUCTION-API-PROOF.md`](PRODUCTION-API-PROOF.md) | 2026-12-22T02:04–02:08Z: `burnrateVerdict = "within"` → BURN-1/2/3, `burnrateSpentUsd > 2` → BURN-1 only, remaining/budget aliases discriminate, counts agree. Production-only installs up-to-date (v2.16.0); both production webtriggers 503 fail-closed (no install secret generated yet, no legacy variable); `rovo:mcp` endpoint 401 without OAuth; pending SAMPLE +$1.00 on BURN-1 has no API approve path and needs project admin + panel click. |
| Done validator runs in production on v2.17.0 and v2.19.0; storage reads no longer answer 404 | [`docs/evidence/PRODUCTION-DEPLOY.md`](PRODUCTION-DEPLOY.md) | 2026-12-22T03:47Z and 04:38Z: BURN-3 moved to Done with the validator running (within budget, so allowed; this is not a refusal). API metrics: 223 storage reads answered 404 in the 7 days before the deploy, none after. v2.18.0 confirmed it with a check that would show any fallback. The app's own icon is what Forge serves for the panel and the dashboard. |
| Jira refuses Done over budget in production, v2.20.0; `over` JQL hit | [`docs/evidence/PRODUCTION-DEPLOY.md`](PRODUCTION-DEPLOY.md) | 2026-12-22T06:56:47Z: BURN-1 to Done answered 400 with Burnrate's message at $2.37 of $2.00 (SAMPLE data); BURN-2 and BURN-3 answered 204. `burnrateVerdict = "over"` → BURN-1 only. |

| Hook reservation rule on hand-fed payloads; `rovo:mcp` OAuth calls (v2.25.0) | [`PRODUCTION-MCP.md`](PRODUCTION-MCP.md) | Our own script and hand-fed payloads, not Claude Code. The OAuth reply does not name the environment |

## Demo mirror (not live Jira)

| Artifact | What it is | What it does not prove |
| --- | --- | --- |
| [The demo mirror](https://burnrate-james32135s-projects.vercel.app/demo/) | The panel, the dashboard, the resolvers, the ledger, the validator, the ingest and the hook rule from this repo, running in the browser. The tickets, the one person and the agent are scripted; prices are sample data. `node scripts/mirror-check.mjs` plays it at four sizes and `test/mirror.test.js` checks its backend | Nothing about Forge, Jira, OAuth or real Claude Code cost |

## Pending live proof (not yet captured — do not cite as live)

| # | Claim to prove | Artifact to add | Status |
| --- | --- | --- | --- |
| 1 | Dashboard rollup across issues on the live site | Dashboard screenshots from the live site | Totals verified on live Forge (development, `FOUNDATION-LIVE.md`). The owner's browser saw the Issues, Activity and Setup tabs on production at 06:26Z (v2.19.0); no screenshot is in this folder |
| 2 | A person clicks Approve in the live panel and the budget moves | Before/after panel screenshots with the approval queue entry | Pending click. The same resolver was verified on live Forge with a scripted person (full, partial, reject). BURN-1 is waiting with a sample +$1.00 request; the approver must be a project admin or a Jira admin who can see the project |
| 3 | A Claude Code session stopped mid-work by the hook on the **production** install | Transcript against production | Pending. Captured on the development install, see above |
| 4 | Claude Code calling production `rovo:mcp`, and live-Jira screenshots | A Claude Code transcript; panel and dashboard screenshots | Pending. Our own script has made OAuth calls, see `PRODUCTION-MCP.md` |
| 5 | Demo video uploaded | YouTube link | Built 22 December 2026, 2:49. Upload pending: the owner does it. What it shows, shot by shot, and where each part was filmed: [`docs/VIDEO-SCRIPT.md`](../VIDEO-SCRIPT.md) |

## How to add an artifact

1. Put the file in this folder (screenshot, recording, or transcript), or
   link the capture in this folder that already holds it.
2. Move its row to **Captured** with the date, the site, the issue key,
   and who verified it. Never backdate or relabel a local recording as live.
3. If a capture contradicts a claim in the README, fix the claim — do not
   quietly drop the row.
