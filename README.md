# Burnrate+

**Burnrate+ is an Atlassian Forge app for Jira that stops an AI agent before its next tool call when its issue is over its AI budget — the agent reserves through `rovo:mcp`, real Claude Code cost lands on the ticket, Done is refused while over budget, and only a human can approve more.**

Codegeist category: **Apps for Software Teams** · Bonus claimed: **Best app with Atlassian MCP** (Forge `rovo:mcp` module only). No Teamwork Graph claim. No Rovo agent claim: Rovo agent included, production proof pending (in the deployed v2.14.0 manifest; agent not yet exercised live). Prove the whole arc locally in one command, no Atlassian account: `npm run judge` (reserve → measure → hook deny + stop record → human approve → Done gate, PASS/REFUSED per step; KVS/Jira are labelled stand-ins, live proofs in `docs/evidence/`).

<p align="center">
  <a href="https://burnrate-james32135s-projects.vercel.app"><img src="docs/readme/banner.svg" alt="Burnrate+: per-issue AI budgets for Jira. The fuse burns, the gate decides." width="100%"></a>
</p>

<p align="center">
  <a href="https://burnrate-james32135s-projects.vercel.app"><img src="https://img.shields.io/badge/LIVE_SITE-burnrate-151517?style=for-the-badge&labelColor=151517&color=F96808" alt="Live site"></a>
  <a href="https://burnrate.atlassian.net"><img src="https://img.shields.io/badge/JIRA-burnrate.atlassian.net-151517?style=for-the-badge&labelColor=151517&color=F96808" alt="Jira site"></a>
  <img src="https://img.shields.io/badge/FORGE-Jira_only-151517?style=for-the-badge&labelColor=151517&color=5E5F68" alt="Forge, Jira only">
  <img src="https://img.shields.io/badge/MCP-rovo%3Amcp-151517?style=for-the-badge&labelColor=151517&color=5E5F68" alt="rovo:mcp">
  <img src="https://img.shields.io/badge/TESTS-158%2F158-151517?style=for-the-badge&labelColor=151517&color=4FE08B" alt="158 of 158 tests">
  <img src="https://img.shields.io/badge/LICENSE-MIT-151517?style=for-the-badge&labelColor=151517&color=5E5F68" alt="MIT license">
</p>

<h3 align="center">Give any Jira issue an AI budget, measured from real agent spend.<br>Over budget, the agent is stopped before its next tool call — and only a human can approve more.</h3>

<p align="center">
  <b><a href="https://burnrate-james32135s-projects.vercel.app">Live landing</a></b> &nbsp;·&nbsp;
  <b><a href="#how-it-works">How it works</a></b> &nbsp;·&nbsp;
  <b><a href="#tour-of-the-product">Tour</a></b> &nbsp;·&nbsp;
  <b><a href="#live-run-passed-and-refused">Live run</a></b> &nbsp;·&nbsp;
  <b><a href="#proof">Proof</a></b> &nbsp;·&nbsp;
  <b><a href="#setup-for-admins">Install</a></b>
</p>

> [!IMPORTANT]
> **No agent tool can approve budget.** The five MCP tools can read, reserve, release and *ask* — approval exists only as a human click in the Jira panel, checked against Jira permissions. Spend is agent-reported OpenTelemetry, secret-authenticated: once spend is on the ledger, Burnrate denies the next tool call while the hook is installed, refuses Done and keeps approval human-only. It is not unforgeable metering. Full trust model below.

> [!TIP]
> Verify the core yourself in under a minute, no Atlassian account needed: `npm run judge` — reserve → measure → hook deny + stop record → human approve → Done gate, PASS/REFUSED per step, exit non-zero if any gate does not hold. Then `npm test` — 158/158, including the rogue-agent drill (4/4 break-out attempts refused).

**See it** &nbsp; [How it works](#how-it-works) · [Tour of the product](#tour-of-the-product) · [Live run](#live-run-passed-and-refused) · [Proof](#proof)<br>
**Trust it** &nbsp; [Trust model](#trust-model) · [What is real, what is test](#what-is-real-what-is-test) · [Limitations](#limitations)<br>
**Use it** &nbsp; [MCP tools](#mcp-tools) · [Setup for admins](#setup-for-admins) · [Setup for Claude Code](#setup-for-claude-code-users) · [Architecture](#architecture) · [Judging map](#judging-criteria-map)

---

## The problem

AI coding agents spend real money per ticket, and nobody sees it on the ticket. A Jira issue can burn $2 or $200 with no budget, no meter and no stop — the first signal is the monthly invoice, long after the work merged. Burnrate+ puts the budget where the work already lives: on the issue. The agent reserves before expensive work, real OpenTelemetry cost lands on the ledger, a hook stops the next tool call when the fuse crosses the gate, Done is refused while over, and a person — never the agent — approves more.

One labelled **sample** scenario runs through every screen and doc: **$2.00 budget, $2.37 spent (119%), +$1.00 requested**, cheapest unblock priced at **+$0.38**. Recorded live amounts are labelled recorded; sample amounts are labelled SAMPLE everywhere they appear.

## How it works

```mermaid
%%{init: {'theme':'base','themeVariables':{'background':'#151517','primaryColor':'#1C1C1F','primaryTextColor':'#F4F4F5','primaryBorderColor':'#F96808','lineColor':'#F96808','secondaryColor':'#1C1C1F','tertiaryColor':'#151517','actorBkg':'#1C1C1F','actorBorderColor':'#F96808','actorTextColor':'#F4F4F5','actorLineColor':'#8F3A08','signalColor':'#F96808','signalTextColor':'#F4F4F5','noteBkgColor':'#F96808','noteTextColor':'#151517','noteBorderColor':'#F96808','labelBoxBkgColor':'#1C1C1F','labelTextColor':'#F4F4F5','sequenceNumberColor':'#151517','clusterBkg':'#151517','clusterBorder':'#2C2C31'}}}%%
sequenceDiagram
    autonumber
    actor Human
    participant Agent as Claude Code
    participant Hook as PreToolUse hook
    participant Forge as Forge app (KVS ledger)
    participant Jira
    Human->>Forge: set issue budget in panel (Edit Issues)
    Agent->>Forge: get-budget / reserve-budget (rovo:mcp)
    Forge-->>Agent: reserved, or refused above the remainder
    Agent->>Forge: OTLP api_request (cost_usd, request_id)
    Forge->>Jira: mirror summary to issue property "burnrate"
    Agent->>Hook: next tool call
    Hook->>Forge: verdict?
    Forge-->>Hook: over budget
    Hook-->>Agent: permissionDecision: deny
    Agent->>Forge: request-increase (allowlisted, cannot spend)
    Human->>Forge: Approve +$X in panel (human only)
    Note over Hook,Forge: budget rises, hook lets work resume
    Agent->>Jira: move to Done
    Jira->>Forge: workflow validator
    Forge-->>Jira: refuse while spent >= budget
```

<sub>Exact-budget rule everywhere: spent at budget is exhausted — verdict, hook and Done validator never disagree. Reservations are advisory; the hook is a checkpoint between tool calls, not a guarantee against cost already incurred.</sub>

## Tour of the product

Screens captured 2026-12-22 from the local harness running production code with the labelled sample scenario (1280 px desktop, 390 px mobile) — not live Jira; the live site is [burnrate.atlassian.net](https://burnrate.atlassian.net) and the landing is [live here](https://burnrate-james32135s-projects.vercel.app).

### 1 · Landing — the fuse and the gate

<table>
<tr>
<td width="72%"><img src="docs/readme/landing-1280.png" alt="Burnrate+ landing page: fuse burns toward the gate"></td>
<td width="28%" valign="top"><img src="docs/readme/landing-390.png" alt="Burnrate+ landing on mobile"><br><sub>390 px</sub></td>
</tr>
</table>

The landing leads with the mechanism, not a feature list: a fuse burning toward a gate at 100%, a playable spend slider that trips the hook, and a stamped approval receipt. Headline numbers are the one labelled sample scenario.

### 2 · Dashboard — every fuse on one wall

<table>
<tr>
<td width="72%"><img src="docs/readme/dashboard-1280.png" alt="Burnrate+ dashboard: burn board with every issue fuse against the gate"></td>
<td width="28%" valign="top"><img src="docs/readme/dashboard-390.png" alt="Burnrate+ dashboard on mobile"><br><sub>390 px</sub></td>
</tr>
</table>

Overview, Issues, Activity and Setup tabs with no loading state between them. The burn board lines every issue's fuse against one gate, so who crossed is visible without reading a number. The approval queue prices the **cheapest unblock** beside the full request — sample: +$0.38 unblocks, leaving $0.62 ungranted — and exposes under-sized asks. Project cap, 80% alert, forecast (suppressed until the data can support it) and CSV export live here.

### 3 · Issue panel — over, then approved

<table>
<tr>
<td width="50%"><img src="docs/readme/panel-over.png" alt="Issue panel over budget: 119 percent, Done blocked, increase requested"></td>
<td width="50%"><img src="docs/readme/panel-within.png" alt="Issue panel within budget after human approval"></td>
</tr>
</table>

Left: $2.37 of $2.00, Done blocked, +$1.00 pending, cheapest unblock +$0.38 one click away. Right: after a human approves, the gate lifts and work resumes. Approve, approve-part, reject, set budget and load/clear sample all sit in the panel; every action is permission-checked as the viewing user and fails closed.

### 4 · The identity — fuse anatomy

<img src="docs/readme/fuse-anatomy.png" alt="Fuse anatomy: burnt is spent, ember is now, hatched blue is reserved, gate is 100 percent, Done sits behind it" width="100%">

Burnt segment is spent, the ember is now, hatched blue is reserved-not-spent, the green gate is 100%, and Done sits behind it. The same geometry renders in the panel, the dashboard and the landing, so the state reads identically everywhere.

<img src="docs/readme/flow.png" alt="Five-beat flow: reserve, spend, stop, ask, approve" width="100%">

Five beats: reserve → spend lands → hook stops → agent asks → human approves. The agent can do four of them; the fifth is structurally human-only.

## Live run: passed and refused

Verified live on **burnrate.atlassian.net** (production, Jira only), December 2026. The 21 December proofs (rows 1–4) were on the **development** install; production is row 7. Evidence files are in [`docs/evidence/`](docs/evidence/).

| # | What happened | Proof |
|---|---|---|
| 1 | Real Claude Code OpenTelemetry spend landed on BURN-1 ($0.00449301, a short test session — recorded, not a typical budget); retries deduped, no double count | `docs/evidence/LIVE-PROOF.md` |
| 2 | **Hook answered deny** over budget to a hand-run `PreToolUse` payload: budget $0.001, spent $0.00449301, `permissionDecision: deny` (2026-12-21T20:33:20Z) | `docs/evidence/HOOK-DENY-LIVE.md` |
| 3 | **Done refused** by the workflow validator at $0.001 vs $0.0045 spent; a human raised the budget in the panel; Done then passed | live Jira, 2026-12-21 |
| 4 | **`rovo:mcp` OAuth live**: tools/list, get-budget, reserve $0.50 accepted, reserve $5 **refused** above the remainder, request-increase $0.25 created pending, release returned the hold (2026-12-21T22:28Z) | `docs/evidence/ROVO-OAUTH-LIVE.md` |
| 5 | A whole real Claude Code session was stopped mid-task by the hook, asked for +$0.05, a human approved, the same session resumed and completed (local harness running production code, labelled as such) | `docs/evidence/HOOK-SESSION.md` |
| 6 | Rogue-agent drill: 4/4 break-out attempts refused with named reasons; human-approval control passed | `scripts/rogue-agent-drill.mjs`, in `npm test` |
| 7 | Production deployed (v2.14.0, stop record included), fresh uninstall + reinstall verified on a clean demo site; Done gate attached in production and verified 2026-12-22 | `docs/evidence/README.md` |

**Expected numbers on a fresh install:** Load sample: $2.37 of $2.00, SAMPLE. Reserve $0.50: refused. Done check: refused. Approve +$1.00: budget $3.00. Both checks pass. Clear sample.

### Overshoot in the recorded session (`npm run replay`)

| Fact | Value |
|---|---|
| Budget | $0.0012 |
| Request that crossed it | 3rd, at $0.00139583 |
| Requests that landed after crossing | 5, adding $0.00226384 over about 11.9 s |
| Where it halted | $0.00365967 (3.05× budget) |
| After approval | 12 requests, adding $0.00433596 |
| Final | $0.00799563 over 20 requests, equal to Claude's own total |
| Requests without a reservation | 20 of 20 |

Local harness, real Claude Code cost, deliberately tiny budget, so the percentage is not representative. Not a saving: a human approved the rest, and there was no control run.

**Honest limits of these runs:** recorded live spend is sub-cent test-session money, so scale is shown with the labelled sample; the whole-session stop ran against the local harness, not live Forge; live-Jira screenshots of the current build and a fresh-stranger click-through of the install link are still pending; one sample +$1.00 request sits pending human admin approval on BURN-1.

## Trust model

| What holds | Residual risk / limits |
|---|---|
| No approve tool exists for agents; approval is a human panel click, Edit-Issues checked, approver recorded | The hook is opt-in local config — remove it and the stop is gone, leaving after-the-fact unreserved-spend flagging |
| Self-approval refused; unverified-identity requests need a project admin; labelled solo-admin exception recorded as `selfApproved` | Spend is agent-reported telemetry: the secret proves the reporter holds it, not that the number is true |
| Ingest and fallback MCP fail closed: no secret 503, wrong secret 401, constant-time hash compare | Anyone holding the install secret can post spend to any issue key on that site |
| Dashboard lists only issues the viewer can browse; MCP reads need Browse, writes need Edit; refusals reveal nothing | Reservations are advisory and telemetry lags the export interval, so an issue can cross before the hook sees it |
| No external egress (`manifest.yml` declares no `permissions.external`); prompts, code and file contents are never stored | Ledger concurrency is serialized per issue with a KVS lock; expired-lock takeover races remain, documented in `src/transact.js` |
| Done validator fails open if Burnrate itself errors — an outage cannot freeze Jira | Validator attach is a manual admin step in the workflow editor |

<details>
<summary><b>Data stored, scopes, and the secret</b></summary>

**Stored per issue** (one KVS key, `ledger:<KEY>`): budget, spent, reservations (id, amount, remaining, status, reserver label), spend events (model, cost, tokens), session totals keyed by Claude Code session id, recent request/datapoint ids for dedupe, increase requests (amount, reason up to 500 chars), approver account id. The `burnrate` issue property mirrors the summary for JQL.

**Not stored:** prompts, responses, code, file contents. The parser reads only the fields named in `src/otel.js`; account/email telemetry attributes are not read; test fixtures are redacted.

**Secret:** generated in-app by a site admin (Setup tab), stored in Forge KVS secret storage, checked by SHA-256 hash; rotate revokes immediately. A legacy `BURNRATE_SECRET` Forge variable is still accepted if set — delete it to fully rotate. Webtrigger URLs are public; the secret is the only check on them.

**Scopes:** `storage:app`, `read:jira-work`, `write:jira-work`. Jira only on purpose: Jira+Confluence `rovo:mcp` installs hit open platform bugs, and Jira-only keeps install simple.
</details>

## What is real, what is test

| Real and live | Test, sample, or local |
|---|---|
| Forge app on burnrate.atlassian.net; on the development install: hook deny (hand-run payload), Done refusal + human raise + pass, `rovo:mcp` OAuth tool calls | Sample scenario $2.00 / $2.37 / +$1.00 on every screen, badged SAMPLE |
| Real Claude Code OTel cost on the ledger, deduped, reservations consumed FIFO | Screens in this README: local harness, production code, Jira edges faked, banner says so |
| Per-install secret, permission-checked panel actions, project cap enforced on reserve/approve | Whole-session hook stop: local harness, labelled; live-Forge session run pending |
| 158/158 tests, CI builds the UI on every push | JQL aliases declared in the manifest, no live query run yet |

### Not proven live
JQL search on the `burnrate` property; dashboard browse-filtering against real Jira answers (stub-tested); fresh-stranger browser click-through of the install link; live-Jira screenshots of the current build.

### Not done yet
Demo video upload; measured-savings study (no savings number is claimed anywhere); Confluence support (blocked upstream, see Limitations).

## Proof

<p align="center"><img src="docs/readme/proof.svg" alt="Live proof card: hook deny, Done refusal, rovo:mcp OAuth, rogue drill 4 of 4, 158 of 158 tests" width="100%"></p>

| Claim | How to verify | Source |
|---|---|---|
| Whole arc locally: reserve → measure → hook deny + stop record → human approve → Done gate | `npm run judge` (production handlers; KVS/Jira labelled stand-ins) | `scripts/judge.mjs`, pinned by `test/judge-command.test.js` |
| Hook blocks the next tool over budget | Live capture + `npm test` hook suite | `docs/evidence/HOOK-DENY-LIVE.md`, `hooks/burnrate-hook.mjs` |
| Real OTel logs parse; retries dedupe; logs+metrics never double count | `npm test` on captured payloads | `src/otel.js`, `src/budget.js`, `test/fixtures/` |
| Reserve refuses above the remainder; spend consumes holds; release works | `npm test` | `src/budget.js` |
| No approve tool for agents | Read the tool list | `manifest.yml` `rovo:mcp`, `src/mcp.js` |
| Done refused over budget, passes after human raise | Live Jira run, Dec 2026 | `src/resolvers.js` `validate` |
| `rovo:mcp` OAuth tool calls incl. a refused reserve | Live capture | `docs/evidence/ROVO-OAUTH-LIVE.md` |
| Rogue agent cannot break out | `node scripts/rogue-agent-drill.mjs` | 4/4 refused, in `npm test` |
| Cheapest unblock pricing, under-sized ask detection | `npm test` | `src/unblock.js` |
| Fail-closed secret, permissions, browse filtering | `npm test` | `src/ingest.js`, `src/resolvers.js` |

<details>
<summary><b>Full claim-by-claim status table</b></summary>

"Tested locally" means `npm test` or a local run covers the claim. "Not yet verified live" means read from code or docs only.

| Claim | Where in code | Verified how | State |
|---|---|---|---|
| `PreToolUse` hook blocks the next tool call while over budget | `hooks/burnrate-hook.mjs` | Live 2026-12-21T20:33:20Z deny capture (hand-run payload) | verified live |
| Real `api_request` logs parse (`cost_usd`, `request_id`, issue key) | `src/otel.js` | Captured-payload tests | tested locally |
| Dedupe within last 5,000 request/datapoint ids per issue | `src/budget.js` | Tests incl. retry-after-401 probe | tested locally |
| Delta + cumulative temporality; logs/metrics never double count | `src/otel.js`, `src/budget.js` | Tests incl. session-eviction replay | tested locally |
| Reserve/release/verdict incl. exact-budget = over | `src/budget.js` | Tests | tested locally |
| Fail closed without the correct secret | `src/ingest.js` | Tests; live 401 without secret | verified live + tested |
| Agent tools include no approve tool | `manifest.yml`, `src/mcp.js` | Tool list read + tests | tested locally |
| Panel approve/set-budget need Edit Issues, approver recorded | `src/resolvers.js` | Stubbed-permission tests; budget cut/raise live | partly verified live |
| `rovo:mcp` caller checks (Browse/Edit), refusals reveal nothing | `src/resolvers.js` | Stubbed tests; OAuth calls live | wiring verified live |
| Validator refuses Done while over | `src/resolvers.js` | Live refusal → raise → pass | verified live |
| Issue property mirrors the summary | `src/index.js` | Mirrored on BURN-1 live | verified live |
| Dashboard browse-filtering fails closed | `src/resolvers.js` | Stubbed Jira answers | tested locally |
| JQL on `burnrate` property | `manifest.yml` | Schema-valid module, no query run | not yet verified live |
| No external egress | `manifest.yml` | No `permissions.external` | read from manifest |

</details>

## MCP tools

Defined in `manifest.yml` under `rovo:mcp`. Agents see these names (the Forge MCP gateway may suffix the environment, e.g. `get-budget_development`).

| Tool | Verb | What it does | Writes |
|---|---|---|---|
| `get-budget` | GET | Budget, spent, reserved, remaining, verdict, cheapest unblock | no |
| `reserve-budget` | CREATE | Reserves USD from the unreserved remainder; refused if it does not fit or no human set a budget | reservation |
| `release-budget` | UPDATE | Releases the unused part of your reservation (owner identity; humans can release any in the panel) | reservation |
| `request-increase` | CREATE | Asks a human for more; max 3 pending per issue, identical asks deduped | request |
| `spend-report` | GET | Totals, open reservations, recent events, requests, unreserved-spend flags | no |

There is no approve tool. A person approves in the issue panel. The webtrigger fallback (`mcp-endpoint`) runs the same logic with underscore names and does not count as the MCP path.

JQL (declared, not yet verified live): `burnrateVerdict = "over"`, `burnrateSpentUsd > 4`, `burnrateRemainingUsd < 0`.

## Setup for admins

Jira only — do not add Confluence (see Limitations).

1. **Install.** Use the signed install link (generated once 2026-12-21; do not regenerate — regenerating invalidates it; sharing links install the production environment):

   [Install Burnrate+ in Jira](https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira)

   Or deploy yourself with the Forge CLI logged in to the owning account:

   ```
   npm ci
   npm --prefix static ci && npm run build:ui
   npx forge register burnrate      # first time only: writes app.id
   npx forge lint
   npx forge deploy -e production
   npx forge install --site <your-site>.atlassian.net --product jira -e production
   ```

   App ID: `bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`. The UI build is required; `static/*/dist` is not in the repo. Fresh uninstall + reinstall verified on a clean demo site 2026-12-22; production v2.14.0 installed/up-to-date on burnrate.atlassian.net.

2. **Generate the install secret.** Dashboard → Setup tab → **Generate install secret** (site admin). No terminal needed. Without a secret both webtriggers return 503 with that instruction; a wrong secret gets 401. **Rotate secret** revokes the old value immediately.

3. **Attach the validator to Done.** Project settings → Workflows → edit → transition into Done → Rules → Validators → "Burnrate budget validator" → Publish. Attached and refusal verified live on burnrate.atlassian.net; production gate verified attached 2026-12-22.

4. **Enable external MCP.** Atlassian Administration → Apps → Sites → your site → Connected apps → Burnrate → enable tools. Off by default; required for Claude Code to reach `rovo:mcp`.

5. **Try it in two minutes.** Open any issue → Burnrate panel → **Load sample** (admin, untouched issue): the labelled $2.00/$2.37 scenario writes to a real ledger, **Check the agent stop** denies, **Reserve $0.50 as the agent** and **Check the Done gate** refuse before approval, and all three pass after it, **Clear** restores the issue exactly. Sample writes nothing to Jira comments and is badged SAMPLE until cleared.

## Setup for Claude Code users

The Setup tab shows your site's real values with copy blocks. In short:

```
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json
export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT="<ingestUrl>"
export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT="<ingestUrl>"
export OTEL_EXPORTER_OTLP_HEADERS="x-burnrate-secret=<INSTALL_SECRET>"
export OTEL_RESOURCE_ATTRIBUTES="burnrate.issue=BURN-1"
```

Connect the MCP tools (admin step 4 first), then `/mcp` → `burnrate` → authenticate, pick your site:

```
claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/<APP_ID>
```

Install the hook: copy `hooks/burnrate-hook.mjs` into your project, merge the `PreToolUse` block into `.claude/settings.json`, set `BURNRATE_MCP_URL` (fallback webtrigger URL from Setup), `BURNRATE_SECRET`, `BURNRATE_ISSUE`. Fail-closed by default; denies at spent ≥ budget; the four non-spending Burnrate tools always pass, including `_development`/`_production` suffixed names; exact-match server allowlist (`burnrate`, `burnrate-backup`, `atlassian`, `rovo`, or `BURNRATE_MCP_SERVER`) — lookalikes like `mcp__burnrate-evil__get_budget` are checked like any other tool. It never auto-approves. An over-budget denial also POSTs a stop record to the `burnrate/stop` path on the same webtrigger (tool name only; spent/budget are stamped from the ledger, and nothing is recorded while within budget), so the panel and dashboard show **Agent stopped before &lt;tool&gt; — $x of $y** instead of a silently idle agent. Recording is best-effort: if it fails, the denial stands and says so.

Budget numbers update on the telemetry export interval (60 s default; `OTEL_METRIC_EXPORT_INTERVAL` to change). One issue key per session (`burnrate.issue` or `jira.issue`).

## Run it yourself

| Command | What it does | Atlassian account |
|---|---|---|
| `npm run judge` | One-command judge path: reserve → measure → hook deny + stop record → human approve → Done gate, PASS/REFUSED per step | no |
| `npm test` | 158 unit + captured-payload tests, incl. rogue drill | no |
| `npm --prefix static ci && npm run build:ui` | Build panel + dashboard Custom UI | no |
| `npm run replay` | Replays the recorded session and prints the overshoot numbers | no |
| `npm run harness` | Local server running the same handlers (dev only, needs `build:shim`) | no |
| `node scripts/rogue-agent-drill.mjs` | 4 break-out attempts, all must refuse | no |
| `node scripts/otlp-capture.mjs` | Local OTLP receiver writing fixtures | no |

## Architecture

```mermaid
%%{init: {'theme':'base','themeVariables':{'background':'#151517','primaryColor':'#1C1C1F','primaryTextColor':'#F4F4F5','primaryBorderColor':'#F96808','lineColor':'#F96808','secondaryColor':'#1C1C1F','tertiaryColor':'#151517','actorBkg':'#1C1C1F','actorBorderColor':'#F96808','actorTextColor':'#F4F4F5','actorLineColor':'#8F3A08','signalColor':'#F96808','signalTextColor':'#F4F4F5','noteBkgColor':'#F96808','noteTextColor':'#151517','noteBorderColor':'#F96808','labelBoxBkgColor':'#1C1C1F','labelTextColor':'#F4F4F5','sequenceNumberColor':'#151517','clusterBkg':'#151517','clusterBorder':'#2C2C31'}}}%%
flowchart LR
    subgraph Clients
        CC[Claude Code]
        HK[PreToolUse hook]
        HU[Human in Jira]
    end
    subgraph Forge["Forge app"]
        MCP[rovo:mcp tools]
        WT[webtriggers: otel-ingest, mcp-endpoint]
        RES[panel + dashboard resolvers]
        VAL[Done workflow validator]
        LED[(KVS ledger per issue)]
    end
    subgraph Jira
        PROP[issue property burnrate]
        WF[Done transition]
    end
    CC --> MCP --> LED
    CC --> WT --> LED
    HK --> WT
    HU --> RES --> LED
    LED --> PROP
    WF --> VAL --> LED
```

- `manifest.yml` — modules, scopes, runtime; no external egress
- `src/budget.js` — pure ledger: reserve, release, spend, verdict, approve, cheapest unblock inputs
- `src/otel.js` / `src/ingest.js` — OTLP parsing, webtrigger handlers, secret check
- `src/resolvers.js` — panel/dashboard resolvers, validator, permission checks
- `src/index.js` — Forge wiring, KVS, issue-property mirror
- `src/transact.js` — per-issue transactions: in-process chain + cross-instance KVS lock
- `src/unblock.js` — cheapest-unblock pricing
- `hooks/burnrate-hook.mjs` — the stop
- `skills/budget-guard/` — skill for the Rovo agent (production proof pending)
- `static/` — Custom UI panel, dashboard, landing, identity
- `test/` — 158 tests + redacted captured payloads · `docs/evidence/` — live-proof captures

## Judging criteria map

Category: **Apps for Software Teams** · Bonus: **Best app with Atlassian MCP** (`rovo:mcp`, OAuth-verified live). No Teamwork Graph claim; no Rovo agent claim (Rovo agent included, production proof pending).

| Criterion | Where to look |
|---|---|
| Technological implementation | [How it works](#how-it-works) · [Live run](#live-run-passed-and-refused) · `npm test` 158/158 · [Architecture](#architecture) |
| Design | [Tour](#tour-of-the-product) · [live landing](https://burnrate-james32135s-projects.vercel.app) · fuse identity across panel, dashboard, landing |
| Potential impact | [The problem](#the-problem) · cheapest unblock · project cap + 80% alert · unreserved-spend flagging |
| Innovation | Hook stops the agent before its next tool; no approve tool exists; Done refused on measured spend |
| Presentation | This README top-to-bottom in 15 seconds, proof in [Live run](#live-run-passed-and-refused) and [Proof](#proof) |

## Limitations

- **Checkpoint, not a guarantee.** Spend arrives after the fact on the telemetry interval; an issue can cross its budget before the hook or validator sees the cost. The hook blocks the next tool call once the ledger shows over.
- **Agent-reported spend.** Telemetry is secret-authenticated, not unforgeable metering. Unreserved spend is flagged, never silently accepted.
- **Manual validator attach** in the workflow editor; `gateLastSeenAt` records when it last ran — "attached" means it has run, not proof it is still attached. The validator checks the issue budget only, not the project cap, and fails open on app error.
- **Project cap races:** two issues reserving concurrently can jointly pass the cap; ingest spend records even past the cap, then the hook stops further calls. Dashboard totals count only issues the viewer can browse.
- **Dedupe bounds:** last 5,000 hashed request/datapoint ids and 1,000 sessions per issue; older replays would recount. Id-less log events always count. Cumulative high-water marks are not pruned.
- **Caps:** 100 open reservations / 3 pending requests per issue refuse new ones until cleared; open items are never evicted. Forecast suppressed until ≥3 events over ≥1 day and ≥$0.05.
- **Sample data** is labelled, included in totals/verdict until cleared, needs admin + untouched issue; clearing restores the pre-seed budget exactly.
- **Jira only.** Jira+Confluence `rovo:mcp` installs hit open platform bugs. `rovo:mcp` is Preview; external MCP is off until an admin enables it. The fallback endpoint has no Jira user — the secret is its only check.
- **Runtime** `nodejs24.x`; webtrigger payloads seen so far are ~1–8 KB.

## Roadmap

Live today: per-issue budgets, MCP reserve/ask, OTel ledger, hook stop, Done gate, cheapest unblock, project cap, sample judge path. Next: live-Forge whole-session proof, JQL verification, measured-savings study, Confluence when the upstream `rovo:mcp` bugs clear.

## Links

[Live landing](https://burnrate-james32135s-projects.vercel.app) · [Jira site](https://burnrate.atlassian.net) · [Evidence index](docs/evidence/README.md) · [Judges guide](JUDGES.md) · [Devpost pack](docs/DEVPOST-SUBMISSION.md)

## License

MIT. Secret scan clean before every push; no credentials in the repo or its history.

## Use of AI tools

Burnrate+ was built with Claude Code. Agents wrote and reviewed parts of the code and docs. `docs/evidence/README.md` records what was checked and when.

<p align="center"><sub>Burnrate+ · Forge · Jira · rovo:mcp · The fuse burns. The gate decides.</sub></p>
