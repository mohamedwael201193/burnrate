# Burnrate+ evidence

[Setup](SETUP.md) · [Trust](TRUST.md) · [Architecture](ARCHITECTURE.md) · [README](../README.md)

What ran live, what was tested locally, and what has not been tested. Every capture is indexed in [docs/evidence](evidence/README.md).

Production runs v4.1.0, deployed from this repository on 23 December 2026. A second demo site stays on v2 until its admin accepts the new permissions. Version numbers in the rows below are the version each record was made on.

## Live run: passed and refused

December 2026, on **burnrate.atlassian.net** (Jira only) and a demo site. The second column says where each row ran. **Production** is what the install link gives you.

| # | Where | What happened | Proof |
|---|---|---|---|
| 1 | Development | Real Claude Code OpenTelemetry spend landed on BURN-1 ($0.00449301, a short test session — recorded, not a typical budget); retries deduped, no double count (dedupe shown on 22 December, `foundation-live.json` #20) | [`LIVE-PROOF.md`](evidence/LIVE-PROOF.md), [`foundation-live.json`](evidence/foundation-live.json) |
| 2 | Development | **Hook answered deny** over budget to a hand-run `PreToolUse` payload: budget $0.001, spent $0.00449301, `permissionDecision: deny` (2026-12-21T20:33:20Z) | [`HOOK-DENY-LIVE.md`](evidence/HOOK-DENY-LIVE.md) |
| 3 | Development | **Done refused** by the workflow validator: Jira answered 400 at $2.37 of $2.00 (#27), a scripted person approved (#32), Done then passed with 204 (#37), 2026-12-22. A refusal was also seen on 21 December but not captured | [`foundation-live.json`](evidence/foundation-live.json) |
| 4 | Development | **`rovo:mcp` OAuth live**: tools/list, get-budget, reserve $0.50 accepted, reserve $5 **refused** above the remainder, request-increase $0.25 created pending, release returned the hold (2026-12-21T22:28Z) | [`ROVO-OAUTH-LIVE.md`](evidence/ROVO-OAUTH-LIVE.md) |
| 5 | **Local harness** | **A real agent on a 14-file refactor, the whole chain.** Budget $0.40: it reserved $0.30, its cost landed, at 80% it was told to wrap up and asked for +$0.15, Done was refused at $0.4256, a scripted click approved, and the same session finished with 21 of 21 tests and Done allowed. On $0.35 its next command was denied. The ledger equals Claude Code's own total in all five runs. The budget tools ran over the backup endpoint, not Atlassian MCP | [`BILLING-SESSION.md`](evidence/BILLING-SESSION.md), [`CODING-SESSION.md`](evidence/CODING-SESSION.md) |
| 6 | Local | Rogue-agent drill: 4/4 break-out attempts refused with named reasons; human-approval control passed | `scripts/rogue-agent-drill.mjs`, in `npm test` |
| 7 | Production | Deployed (runs v4.1.0 now); fresh uninstall + reinstall verified on a clean demo site (v2.11.0); Done gate attached in production and verified 2026-12-22 | [`evidence/README.md`](evidence/README.md) |
| 8 | Development | **The controls on live Forge**, 2026-12-22: 96 captured checks and three real Claude Code sessions, on development version 2.7.0, which was removed afterwards. One wound down at the 80% note, two were denied at the limit. Two were approved and finished, and Done then passed. The people and their permission answers were scripted | [`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md) |
| 9 | Production | **Jira refused Done**: BURN-1 at $2.37 of $2.00, sample data (2026-12-22T06:56:47Z, captured on v2.20.0, and again on later versions up to 10:47:52Z on v2.23.0); `burnrateVerdict = "over"` returned BURN-1 only. The $2.00 is the app's own sample budget: until v2.20.0 an early script's $5.00 stood there, which nobody had set | [`PRODUCTION-DEPLOY.md`](evidence/PRODUCTION-DEPLOY.md) |
| 10 | Production, v2.25.0 | The hook's earlier opt-in reservation rule, fed payloads by hand: denied with no Atlassian reservation, a backup one did not count. Then `rovo:mcp` OAuth calls by our own script: the endpoint points to the production install, but the reply does not name the environment | [`PRODUCTION-MCP.md`](evidence/PRODUCTION-MCP.md) |
| 12 | Development, v3 | **Under-reported cost refused by Jira**: $0.01 reported, $4.50 billed, 400; counted, 204. Also hooks deleted, forged, changed and replayed receipts, strict verification, the guided demo, and uninstalling (2026-12-23, 44 entries). The person and the amounts were scripted | [`PROVIDER-LIVE.md`](evidence/PROVIDER-LIVE.md) |
| 13 | **Production, v3.1.0** | Jira refused Done over budget (BURN-1) and without a spend receipt (BURN-2), sample tickets; four JQL fields answered; endpoints refused strangers (2026-12-23) | [`PROVIDER-LIVE.md`](evidence/PROVIDER-LIVE.md) |
| 14 | Development, v4 | **Project secrets, confirmations and the whole-record signature**: a secret refused on another project; $0 refused from an editor and from the agent's own account; a changed history refused at Done; a ticket no agent touched closed freely; Jira evaluated the workflow condition's expression; Atlassian accepted the account-ID report (2026-12-23, 37 entries). People and amounts were scripted | [`V4-LIVE.md`](evidence/V4-LIVE.md) |
| 15 | Development, v4.1 | **Locks and record counter on Forge storage**: one of ten takers gets an expired lock, a late save is refused, an older or deleted record is noticed (2026-12-23). Called by script; no Jira ticket involved | [`V4.1-LIVE.md`](evidence/V4.1-LIVE.md) |
| 16 | **Production, v4.0.0** | The guided demo on burnrate.atlassian.net: Jira refused Done on BURN-15 with HTTP 400, SAMPLE data. A screenshot, with no call log | [`live-refusal.png`](readme/live-refusal.png) |
| 11 | **Local harness** | **Reservation first, with tickets required**: a real Claude Code session was refused without the MCP server and ran the same call with it; Done waited until a scripted confirmation | [`TICKET-SESSION.md`](evidence/TICKET-SESSION.md) |

**Expected numbers on a fresh install:** Load sample: $2.37 of $2.00, SAMPLE. Reserve $0.50: refused. Done check: refused. Approve +$1.00: budget $3.00. All three checks pass. Clear sample.

## What is real, what is test

| Real and live | Test, sample, or local |
|---|---|
| Forge app on burnrate.atlassian.net; Done refusal and JQL on the production install; `rovo:mcp` OAuth, hook stops, approvals and whole sessions on the development install | Sample scenario $2.00 / $2.37 / +$1.00 on every screen, badged SAMPLE |
| Real Claude Code OTel cost on the ledger, deduped, reservations consumed FIFO | Screens in the [tour](TOUR.md): local harness, production code, Jira edges faked, banner says so |
| One secret per project, permission-checked panel actions, project cap enforced on reserve/approve | The people and their permission answers in the 22 December development run: scripted, labelled |
| 490/490 tests, CI builds the UI on every push; JQL verified live in production 2026-12-22 (`burnrateVerdict = "over"` → BURN-1 only) | Spend on BURN-1, 2 and 3 in production: SAMPLE data |

## Tested

<p align="center"><img src="readme/proof.png" alt="Live proof card. Development install: three real Claude Code sessions, two denied at the limit and one stopped at the 80 percent note, an agent's $0.01 against a signed bill of $4.50 refused by Jira with scripted amounts, rovo:mcp calls over OAuth. Production install: Done refused over budget and without a receipt, sample data. 490 of 490 local tests" width="100%"><br><sub>Live rows as of 23 December 2026.</sub></p>

| Claim | How to verify | Source |
|---|---|---|
| Whole arc locally: reserve → measure → hook deny + stop record → human approve → Done gate | `npm run judge` (production handlers; KVS/Jira labelled stand-ins) | `scripts/judge.mjs`, pinned by `test/judge-command.test.js` |
| Hook blocks the next tool over budget | Whole sessions on live Forge (development) and on the harness + `npm test` | [`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md), `hooks/burnrate-hook.mjs` |
| Real OTel logs parse; retries dedupe; logs+metrics never double count | `npm test` on captured payloads | `src/otel.js`, `src/budget.js`, `test/fixtures/` |
| Reserve refuses above the remainder; spend consumes holds; release works | `npm test` | `src/budget.js` |
| No approve tool for agents | Read the tool list | `manifest.yml` `rovo:mcp`, `src/mcp.js` |
| Done refused over budget | Production, 2026-12-22, sample data: [`PRODUCTION-DEPLOY.md`](evidence/PRODUCTION-DEPLOY.md) | `src/resolvers.js` `validate` |
| `rovo:mcp` OAuth tool calls incl. a refused reserve | Live capture | [`ROVO-OAUTH-LIVE.md`](evidence/ROVO-OAUTH-LIVE.md) |
| Four break-out attempts by a rogue agent are refused | `node scripts/rogue-agent-drill.mjs` | 4/4 refused, in `npm test` |
| Cheapest unblock pricing, under-sized ask detection | `npm test` | `src/unblock.js` |
| Fail-closed secret, permissions, browse filtering | `npm test` | `src/ingest.js`, `src/resolvers.js` |

### Claim by claim

"Tested locally" means `npm test` or a local run covers the claim. "Not yet verified live" means read from code or docs only.

| Claim | Where in code | Verified how | State, and where |
|---|---|---|---|
| `PreToolUse` hook blocks the next tool call while over budget | `hooks/burnrate-hook.mjs` | Hand-run payload live 2026-12-21; three real Claude Code sessions live on development 2026-12-22 ([`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md)) | verified live, development |
| Real `api_request` logs parse (`cost_usd`, `request_id`, issue key) | `src/otel.js` | Captured-payload tests; three real sessions live on development 2026-12-22 ([`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md)) | verified live, development |
| Dedupe within last 5,000 request/datapoint ids per issue | `src/budget.js` | Tests; the same batch sent twice live on development 2026-12-22 ([`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md)) | verified live, development |
| Delta + cumulative temporality; logs/metrics never double count | `src/otel.js`, `src/budget.js` | Tests; logs and metrics both on in real sessions live on development 2026-12-22 ([`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md)) | verified live, development |
| Reserve/release/verdict incl. exact-budget = over | `src/budget.js` | Tests; live on development 2026-12-22 ([`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md)) | verified live, development |
| Fail closed without the correct secret | `src/ingest.js` | Tests; 401 without a secret and with a wrong one, live on development with v4, and without the header on production | verified live, both |
| A secret opens one project | `src/secret.js`, `src/ingest.js`, `src/mcp.js` | `npm run attacks`; read, cost and stop on another project refused, 2026-12-23 ([`V4-LIVE.md`](evidence/V4-LIVE.md)) | verified live, development |
| Only a project admin who is not the agent's account confirms cost | `src/budget.js` | `npm run attacks`; three confirmations, 2026-12-23 ([`V4-LIVE.md`](evidence/V4-LIVE.md)) | verified live, development, scripted people |
| The signature covers the whole record | `src/receipt.js` | Tests change every field in turn; a changed history refused, 2026-12-23 | verified live, development |
| Every tool reply carries `advice` | `src/advice.js` | `test/advice.test.js`; seen in live replies 2026-12-23 | verified live, development |
| Workflow condition | `manifest.yml` | Its expression evaluated by Jira on two tickets (v4), and v4.1's on five in production, two with no status, 2026-12-23 | expression verified live; not yet attached to a workflow |
| Badge in the issue's right-hand column | `src/glance.js` | Tests; the answer it gives Jira, 2026-12-23 | answer verified live; not yet seen on screen |
| Downloads are checked against pinned hashes | `hooks/burnrate-setup.mjs`, `scripts/pins.mjs` | `test/pins.test.js`, `test/setup.test.js` | tested locally |
| Gate prices: own table, prefixes, dearest rate for an unknown Claude model | `hooks/burnrate-gate.mjs` | `test/gate.test.js` | tested locally |
| One shared gateway key, split by ticket label | `connectors/provider-receipt.mjs` | `test/provider.test.js` | tested locally, not yet on a real gateway |
| Account IDs reported to Atlassian weekly | `src/privacy.js` | Run by hand live and accepted, 2026-12-23; first try found and fixed a bug | verified live, development; the weekly schedule not yet seen firing |
| Agent tools include no approve tool | `manifest.yml`, `src/mcp.js` | Tests; tool list and a refused `approve_increase` call live on development 2026-12-22 ([`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md)) | verified live, development |
| Panel approve/set-budget need Edit Issues, approver recorded | `src/resolvers.js` | Tests; budget cut and raise clicked live 2026-12-21; approve, part, reject live on development 2026-12-22 ([`FOUNDATION-LIVE.md`](evidence/FOUNDATION-LIVE.md)) with scripted people | rules verified live, approve button not yet clicked in Jira |
| `rovo:mcp` caller checks (Browse/Edit), refusals reveal nothing | `src/resolvers.js` | Stubbed tests; OAuth calls live | wiring verified live, development |
| Validator refuses Done while over | `src/resolvers.js` | Live refusal → raise → pass on development; refusal on production 2026-12-22 | verified live, both |
| Issue property mirrors the summary | `src/index.js` | Read back on BURN-1, 2 and 3 | verified live, production |
| Dashboard browse-filtering fails closed | `src/resolvers.js` | Stubbed Jira answers | tested locally |
| JQL on `burnrate` property | `manifest.yml` | Live queries 2026-12-22: verdict/spent/remaining/budget aliases all discriminate ([`PRODUCTION-API-PROOF.md`](evidence/PRODUCTION-API-PROOF.md)) | verified live, production |
| No external egress | `manifest.yml` | No `permissions.external` | read from manifest |
| Spend tickets bind cost to a reservation | `src/ticket.js`, `src/budget.js` | Tests; one local session; a ticket redeemed and $0.20 counted, 2026-12-23 ([`V4-LIVE.md`](evidence/V4-LIVE.md)) | verified live, development |
| Done is refused without a valid signed receipt, over the project cap, and when Burnrate cannot check | `src/done.js`, `src/receipt.js` | `npm run attacks` (59 attempts through `src/index.js`), tests, `npm run judge`; no receipt: refused on production 2026-12-23 | verified live for a missing receipt, rest tested locally |
| Done is refused below the provider's signed bill; forged, changed and replayed receipts are refused | `src/provider.js`, `src/done.js` | [`PROVIDER-LIVE.md`](evidence/PROVIDER-LIVE.md), `npm run attacks`, `test/provider.test.js` | verified live, development, scripted amounts |
| The connector reads LiteLLM, Anthropic and OpenAI cost | `connectors/provider-receipt.mjs` | Tests on documented shapes; `--source file` live | not yet run on a real provider account |
| The app puts the gate on a workflow, takes it off, and takes it off at uninstall | `src/workflow.js`, `src/demo.js` | [`PROVIDER-LIVE.md`](evidence/PROVIDER-LIVE.md) | verified live, development; not yet clicked by a person |
| Two issues cannot both take the last of a project cap | `src/project.js` | `npm run attacks`, two app instances, lagging queries | deployed, tested locally |
| `burnrateStatus`, `burnrateSpendUsd`, `burnrateOverCap`, `burnrateUnreported` follow every change | `src/property.js` | `test/platform.test.js`; live queries 2026-12-23 | verified live, production |
| Dashboard gadget, Confluence macro, two Automation actions | `src/audit.js`, `src/automation.js` | `test/platform.test.js`; screens opened on the local harness | deployed, tested locally, not yet opened in Jira or Confluence |
| `manifest.yml` is valid | `scripts/manifest-check.mjs` | The schema and rules in the Forge CLI's own package. One known message is allowed: it does not list `app.rovo` yet. `forge lint` passed on 2026-12-23 before the v4 deploy, with the new permission approved | verified |
| Confirm spend, and the five site settings | `src/resolvers.js`, `src/settings.js` | Tests; live on development 2026-12-23 | verified live, development, scripted person |

## Recorded runs

### One run through the gate

<p align="center"><a href="https://burnrate-james32135s-projects.vercel.app/#held"><img src="readme/held.png" alt="Column chart of one recorded run. Spend climbs to $0.3569 over 21 requests under a $0.40 limit. The next request is held. After an approval of $0.40 it goes on by itself, and the run ends at $0.5389 of $0.80 with 21 of 21 tests passing." width="100%"></a><br><sub>One recorded run through the gate. Real Claude Code, local stand-in for Jira, scripted approval. Every bar is in <a href="evidence/gate-session.json">the capture</a>.</sub></p>

### Overshoot in the recorded session (`npm run replay`)

| Fact | Value |
|---|---|
| Budget | $0.0012 |
| Request that crossed it | 3rd, at $0.00139583 |
| Requests that landed after crossing | 5, adding $0.00226384 over about 11.9 s |
| Where it halted | $0.00365967 (3.05× budget) |
| After approval | 12 requests, adding $0.00433596 |
| Final | $0.00799563 over 20 requests, equal to Claude's own total |
| Requests without a reservation | 20 of 20: this agent was not told to reserve. In the [coding session](evidence/CODING-SESSION.md) it reserved first |

Local harness, real Claude Code cost, deliberately tiny budget, so the percentage is not representative. Not a saving: a human approved the rest, and there was no control run.

**What if the budget had been different?** The same 20 recorded requests, replayed against caps nobody set (`npm run replay -- --cap 0.002,0.005` tries your own):

| Cap | Reached at request | Landed after it |
|---|---|---|
| $0.0012 (the real budget) | 3 | 17 requests, $0.00659980 |
| $0.002 | 5 | 15 requests, $0.00595852 |
| $0.004 | 9 | 11 requests, $0.00391203 |
| $0.006 | 15 | 5 requests, $0.00191699 |
| $0.01 | not reached | recording ends at $0.00799563 |

It helps pick the next budget. It is not a saving either: with less budget the agent might have asked for more, and a person might have approved it.

### The first local recording, 21 December

| Step | Issues |
|---|---|
| Real Claude Code cost recorded | 4 (BURN-1, 2, 3, 7), $0.01679988 in total |
| Went over budget | 2 (BURN-1, BURN-7) |
| Agent asked for more | 2 (BURN-1, BURN-7) |
| Stopped mid-session by the hook | 1 (BURN-7) |
| Person approved, session resumed and finished | 1 (BURN-7) |

Local harness, from [`local-recording.json`](evidence/local-recording.json) and [`hook-session.json`](evidence/hook-session.json). Four issues are too few for a rate, so none is given.

**Honest limits of these runs:** agent cost on Forge is sub-cent test money, and the largest sessions, $0.33 to $0.55, ran on the local harness; whole sessions ran on the local harness and on the development install, not on production; no session has yet joined Atlassian MCP reservations and measured cost in one run; live-Jira screenshots of the current build and a fresh-stranger click-through of the install link are still pending; one sample +$1.00 request on BURN-1 is waiting for a person.

## Not proven live

A Claude Code session, its `rovo:mcp` sign-in, its cost and a recorded stop on the **production** install. A ticket passing through Atlassian's own MCP gateway. `rovo:mcp` over OAuth since the Confluence macro was added ([why that matters](TRUST.md#limitations)). The Rovo agent. The gadget, badge, macro and Automation actions on screen. The weekly schedule of the account-ID report. The provider connector on a real account. Dashboard hiding a project the viewer cannot see (stub-tested); fresh-stranger browser click-through of the install link; live-Jira screenshots of the current build.

## Not done yet

Demo video upload; a measured-savings study (no savings number is claimed anywhere).
