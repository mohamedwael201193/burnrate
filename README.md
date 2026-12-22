# Burnrate+

**Burnrate+ is an Atlassian Forge app for Jira that stops an AI agent before its next tool call when its issue is over its AI budget — agents can reserve through `rovo:mcp`, real Claude Code cost lands on the ticket, Done is refused while over budget, and only a human can approve more.**

**[Play the demo in your browser](https://burnrate-mirror.vercel.app)**, no account: the agent is stopped, Done is refused, you approve, the ticket closes. It runs the app's own screens, rules and hook on sample data, with a scripted agent. It is a demo mirror, not live Jira. What ran live, and on which install: [the proof page](https://burnrate-james32135s-projects.vercel.app/proof.html). With this repository, `npm run judge` walks the same path, PASS or REFUSED per step.

Codegeist category: **Apps for Software Teams** · Bonus claimed: **Best app with Atlassian MCP** (Forge `rovo:mcp` module only). No Teamwork Graph claim. No Rovo agent claim: one is included, but it has not been exercised live.

<p align="center">
  <a href="https://burnrate-james32135s-projects.vercel.app"><img src="docs/readme/banner.png" alt="Burnrate+: put the agent on a meter. At the limit, it stops. Sample: $2.37 of a $2.00 budget." width="100%"></a>
</p>

<p align="center">
  <a href="https://burnrate-mirror.vercel.app"><img src="https://img.shields.io/badge/PLAY-demo_mirror-14161B?style=for-the-badge&labelColor=14161B&color=FFCB1F" alt="Play the demo mirror"></a>
  <a href="https://burnrate-james32135s-projects.vercel.app"><img src="https://img.shields.io/badge/LIVE_SITE-burnrate-14161B?style=for-the-badge&labelColor=14161B&color=FFCB1F" alt="Live site"></a>
  <a href="https://burnrate.atlassian.net"><img src="https://img.shields.io/badge/JIRA-burnrate.atlassian.net-14161B?style=for-the-badge&labelColor=14161B&color=FFCB1F" alt="Jira site"></a>
  <img src="https://img.shields.io/badge/FORGE-Jira_only-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="Forge, Jira only">
  <img src="https://img.shields.io/badge/MCP-rovo%3Amcp-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="rovo:mcp">
  <img src="https://img.shields.io/badge/TESTS-221%2F221-14161B?style=for-the-badge&labelColor=14161B&color=45DB91" alt="221 of 221 tests">
  <img src="https://img.shields.io/badge/LICENSE-MIT-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="MIT license">
</p>

<h3 align="center">Give any Jira issue an AI budget, measured from real agent spend.<br>Over budget, the agent is stopped before its next tool call — and only a human can approve more.</h3>

<p align="center">
  <b><a href="https://burnrate-mirror.vercel.app">Play the demo</a></b> &nbsp;·&nbsp;
  <b><a href="https://burnrate-james32135s-projects.vercel.app">Landing page</a></b> &nbsp;·&nbsp;
  <b><a href="#how-it-works">How it works</a></b> &nbsp;·&nbsp;
  <b><a href="#tour-of-the-product">Tour</a></b> &nbsp;·&nbsp;
  <b><a href="#live-run-passed-and-refused">Live run</a></b> &nbsp;·&nbsp;
  <b><a href="#proof">Proof</a></b> &nbsp;·&nbsp;
  <b><a href="#setup-for-admins">Install</a></b>
</p>

> [!IMPORTANT]
> **No agent tool can approve budget.** The five MCP tools can read, reserve, release and *ask* — approval exists only as a human click in the Jira panel, checked against Jira permissions. Spend is agent-reported OpenTelemetry, secret-authenticated: once spend is on the ledger, Burnrate denies the next tool call while the hook is installed, refuses Done and keeps approval human-only. It is not unforgeable metering. Full trust model below.

### Judge it in three minutes

| Where | Do | See |
|---|---|---|
| Browser, no account | [Play the demo mirror](https://burnrate-mirror.vercel.app); the stop plays by itself, then press the black key | The tool call denied, Done refused, your approval, then Done |
| Terminal, with this repository | `npm run judge` | The run below, exit non-zero if any gate does not hold |
| Jira, as an admin of the site or the project | Open an untouched issue → Burnrate panel → **Load sample** (the three checks run themselves) → **Approve +$1.00** → **Clear sample** | $2.37 of $2.00 refused by three checks (dry runs of the real rules), then allowed |

Lines from a real `npm run judge` run (sample money, production handlers, Jira and storage are stand-ins; `npm test` fails if they go stale):

```text
PASS     reserve — agent reserved $0.50 via reserve-budget handler (res-1), $1.50 remaining
PASS     measure — OTLP ingest landed $2.37 spent of $2.00 (verdict over, reservation consumed: $0.00 still held)
REFUSED  hook deny — PreToolUse hook answered permissionDecision: deny before the agent's next tool call
REFUSED  Done gate (over budget) — Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on.
REFUSED  agent self-approve — You requested this increase, so another human must approve it. (A project admin approving their own request is the labelled solo-site exception; editors cannot self-approve.)
PASS     human approve — human acct-human-approver approved +$1.00 in the panel resolver; budget now $3.00, spent $2.37
PASS     Done gate (within budget) — workflow validator let Done through at $2.37 spent of $3.00
JUDGE PATH PASS — 16/16 steps: reserve -> measure -> hook deny + stop record -> human approve -> Done gate
```

Then `npm test`: 221/221, including the rogue-agent drill (4/4 break-out attempts refused). Questions: [judge FAQ](JUDGES.md#judge-faq).

<p align="center"><a href="https://burnrate-james32135s-projects.vercel.app/#held"><img src="docs/readme/held.png" alt="Column chart of one recorded run. Spend climbs to $0.3569 over 21 requests under a $0.40 limit. The next request is held. After an approval of $0.40 it goes on by itself, and the run ends at $0.5389 of $0.80 with 21 of 21 tests passing." width="100%"></a><br><sub>One recorded run through the gate. Real Claude Code, local stand-in for Jira, scripted approval. Every bar is in <a href="docs/evidence/gate-session.json">the capture</a>.</sub></p>

> [!NOTE]
> **Can it go over? Measured, not promised.** Start Claude Code through the [gate](docs/evidence/GATE-SESSION.md) and each request is priced first; one the ticket cannot pay for is not sent. In seven runs of the same refactor, on $0.20 to $0.40, none ended over. With the hook alone the stop is late, because cost arrives after each request. We gave a real agent the same 14-file refactor on five budgets. On $0.20 to $0.40 it ended [$0.03 to $0.13 over](docs/evidence/BILLING-SESSION.md): once its next command was denied, once it wound down at 80% and asked, and **twice it finished the job in a few large requests before the hook could see the cost**. Done was refused all four times. On test budgets under one cent, sessions ended at 1.2× to 3.05× their limit; `npm run replay` recomputes the 3.05×. The project's notes changed by a line or two between runs, and the $0.40 run was asked for one file per step, which is why it was caught in time. [Try to break it](#try-to-break-it) lists what gets past us.

**See it** &nbsp; [How it works](#how-it-works) · [Tour of the product](#tour-of-the-product) · [Live run](#live-run-passed-and-refused) · [Proof](#proof)<br>
**Trust it** &nbsp; [Trust model](#trust-model) · [What it cannot do](#what-burnrate-cannot-do) · [Try to break it](#try-to-break-it) · [What is real, what is test](#what-is-real-what-is-test) · [Limitations](#limitations)<br>
**Use it** &nbsp; [MCP tools](#mcp-tools) · [Setup for admins](#setup-for-admins) · [Setup for Claude Code](#setup-for-claude-code-users) · [Architecture](#architecture) · [Judging map](#judging-criteria-map)

---

## The problem

AI coding agents spend real money per ticket, and nobody sees it on the ticket. Anthropic puts the average for Claude Code at about $13 per developer per active day, and under $30 for 90% of users ([Manage costs](https://code.claude.com/docs/en/costs), read 22 December 2026). That is an average per person. Nothing on a Jira issue says which work it paid for, caps it, or asks before the next dollar; the first signal is the monthly invoice, long after the work merged. Burnrate+ puts the budget where the work already lives: on the issue. The agent reserves before expensive work, real OpenTelemetry cost lands on the ledger, a hook stops the next tool call when the meter passes its limit, Done is refused while over, and a person — never the agent — approves more.

One labelled **sample** scenario runs through every screen and doc: **$2.00 budget, $2.37 spent (119%), +$1.00 requested**, cheapest unblock priced at **+$0.38**. In the mirror the agent then works on and spends $0.11 more, so that ticket closes at $2.48. Recorded amounts are labelled recorded; sample amounts are labelled SAMPLE everywhere they appear.

## How it works

```mermaid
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

<sub>Exact-budget rule: an issue that has spent its budget is exhausted, and the verdict, the hook and the Done validator all use that one rule. The project cap is separate: it stops the hook, not Done. Reservations are advisory by default ([opt-in policy](#optional-require-a-reservation-first)); the hook is a checkpoint between tool calls, not a guarantee against cost already incurred.</sub>

## Tour of the product

Screens captured 2026-12-22 from the local harness running production code with the labelled sample scenario (1280 px desktop, 390 px mobile) — not live Jira; the live site is [burnrate.atlassian.net](https://burnrate.atlassian.net) and the landing is [live here](https://burnrate-james32135s-projects.vercel.app).

### 1 · Landing — the agent on a meter

<table>
<tr>
<td width="72%"><img src="docs/readme/landing-1280.png" alt="Burnrate+ landing page: Put the agent on a meter. At the limit, it stops. The real dashboard stands on a yellow ground above a full-width tick meter that has run past its limit post"></td>
<td width="28%" valign="top"><img src="docs/readme/landing-390.png" alt="Burnrate+ landing on mobile"><br><sub>390 px</sub></td>
</tr>
</table>

The landing shows the mechanism before any feature list: the real dashboard in the first screen, one ticket whose meter runs from budget to stop as you scroll, and a printer that prints the receipt only after an approval. Every amount in it is the one labelled sample scenario.

### 2 · Dashboard — every ticket on its meter

<table>
<tr>
<td width="72%"><img src="docs/readme/dashboard-1280.png" alt="Burnrate+ dashboard on sample data: the BURN-1 meter past its limit, next to the decision a person has to make"></td>
<td width="28%" valign="top"><img src="docs/readme/dashboard-390.png" alt="Burnrate+ dashboard on mobile"><br><sub>390 px</sub></td>
</tr>
</table>

Overview, Issues, Activity and Setup tabs with no loading state between them. The limit post stands in the same place on every meter, so a stack of tickets shows who crossed without reading a number. The approval queue prices the **cheapest unblock** beside the full request — sample: +$0.38 unblocks, leaving $0.62 ungranted — and exposes under-sized asks. Project cap, 80% alert, forecast (suppressed until the data can support it) and CSV export live here. So does **cost per Done issue**: reported cost over issues Jira counts as done, real and SAMPLE in separate columns, blank below three Done issues. Each issue also has a **what-if budget**: type a limit and its recorded spend is replayed against it.

### 3 · Issue panel — over, then approved

<table>
<tr>
<td width="50%"><img src="docs/readme/panel-over.png" alt="Issue panel over budget on sample data: 119 percent, hook denies, Done refused, approve key on the first screen"></td>
<td width="50%"><img src="docs/readme/panel-within.png" alt="Issue panel after a person approved: the printer has printed the sample receipt"></td>
</tr>
</table>

Left: $2.37 of $2.00, Done blocked, +$1.00 pending, cheapest unblock +$0.38 one click away. Right: after a human approves, the limit moves, work resumes and the approval prints. Approve, approve-part, reject, set budget and load/clear sample all sit in the panel; every action is permission-checked as the viewing user and fails closed.

### 4 · The identity — one meter

<img src="docs/readme/meter-anatomy.png" alt="Meter anatomy: yellow ticks are spent, half-height blue ticks are held and not spent, the post is 100 percent of budget, red is past the limit" width="100%">

Yellow ticks are spent, half-height blue ticks are reserved and not spent, the post is 100% of budget, and red is past it. The same geometry renders in the panel, the dashboard and the landing, so the state reads identically everywhere.

<img src="docs/readme/flow.png" alt="Five-beat flow: reserve, spend, stop, ask, approve" width="100%">

Five beats: reserve → spend lands → hook stops → agent asks → human approves. The agent can do four of them; the fifth is structurally human-only.

## Live run: passed and refused

December 2026, on **burnrate.atlassian.net** (Jira only) and a demo site. The second column says where each row ran. **Production** is what the install link gives you.

| # | Where | What happened | Proof |
|---|---|---|---|
| 1 | Development | Real Claude Code OpenTelemetry spend landed on BURN-1 ($0.00449301, a short test session — recorded, not a typical budget); retries deduped, no double count (dedupe shown on 22 December, `foundation-live.json` #20) | `docs/evidence/LIVE-PROOF.md`, `docs/evidence/foundation-live.json` |
| 2 | Development | **Hook answered deny** over budget to a hand-run `PreToolUse` payload: budget $0.001, spent $0.00449301, `permissionDecision: deny` (2026-12-21T20:33:20Z) | `docs/evidence/HOOK-DENY-LIVE.md` |
| 3 | Development | **Done refused** by the workflow validator: Jira answered 400 at $2.37 of $2.00 (#27), a scripted person approved (#32), Done then passed with 204 (#37), 2026-12-22. A refusal was also seen on 21 December but not captured | `docs/evidence/foundation-live.json` |
| 4 | Development | **`rovo:mcp` OAuth live**: tools/list, get-budget, reserve $0.50 accepted, reserve $5 **refused** above the remainder, request-increase $0.25 created pending, release returned the hold (2026-12-21T22:28Z) | `docs/evidence/ROVO-OAUTH-LIVE.md` |
| 5 | **Local harness** | **A real agent on a 14-file refactor, the whole chain.** Budget $0.40: it reserved $0.30, its cost landed, at 80% it was told to wrap up and asked for +$0.15, Done was refused at $0.4256, a scripted click approved, and the same session finished with 21 of 21 tests and Done allowed. On $0.35 its next command was denied. The ledger equals Claude Code's own total in all five runs. The budget tools ran over the backup endpoint, not Atlassian MCP | `docs/evidence/BILLING-SESSION.md`, `docs/evidence/CODING-SESSION.md` |
| 6 | Local | Rogue-agent drill: 4/4 break-out attempts refused with named reasons; human-approval control passed | `scripts/rogue-agent-drill.mjs`, in `npm test` |
| 7 | Production | Deployed (v2.23.0), fresh uninstall + reinstall verified on a clean demo site (v2.11.0); Done gate attached in production and verified 2026-12-22 | `docs/evidence/README.md` |
| 8 | Development | **The controls on live Forge**, 2026-12-22: 96 captured checks and three real Claude Code sessions, on development version 2.7.0, which was removed afterwards. One wound down at the 80% note, two were denied at the limit. Two were approved and finished, and Done then passed. The people and their permission answers were scripted | `docs/evidence/FOUNDATION-LIVE.md` |
| 9 | Production | **Jira refused Done**: BURN-1 at $2.37 of $2.00, sample data (2026-12-22T06:56:47Z, again on every version since, last 10:47:52Z on v2.23.0); `burnrateVerdict = "over"` returned BURN-1 only. The $2.00 is the app's own sample budget: until v2.20.0 an early script's $5.00 stood there, which nobody had set | `docs/evidence/PRODUCTION-DEPLOY.md` |

**Expected numbers on a fresh install:** Load sample: $2.37 of $2.00, SAMPLE. Reserve $0.50: refused. Done check: refused. Approve +$1.00: budget $3.00. All three checks pass. Clear sample.

### Overshoot in the recorded session (`npm run replay`)

| Fact | Value |
|---|---|
| Budget | $0.0012 |
| Request that crossed it | 3rd, at $0.00139583 |
| Requests that landed after crossing | 5, adding $0.00226384 over about 11.9 s |
| Where it halted | $0.00365967 (3.05× budget) |
| After approval | 12 requests, adding $0.00433596 |
| Final | $0.00799563 over 20 requests, equal to Claude's own total |
| Requests without a reservation | 20 of 20: this agent was not told to reserve. In the [coding session](docs/evidence/CODING-SESSION.md) it reserved first |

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

Local harness, from `docs/evidence/local-recording.json` and `hook-session.json`. Four issues are too few for a rate, so none is given.

**Honest limits of these runs:** agent cost on Forge is sub-cent test money, and the largest sessions, $0.33 to $0.55, ran on the local harness; whole sessions ran on the local harness and on the development install, not on production, which has no install secret yet; no session has yet joined Atlassian MCP reservations and measured cost in one run; live-Jira screenshots of the current build and a fresh-stranger click-through of the install link are still pending; one sample +$1.00 request on BURN-1 is waiting for a person.

## Trust model

| What holds | Residual risk / limits |
|---|---|
| No approve tool exists for agents; approval is a human panel click, Edit-Issues checked, approver recorded | The hook is opt-in local config — remove it and the stop is gone, leaving after-the-fact unreserved-spend flagging |
| Self-approval refused; unverified-identity requests need a project admin (or a Jira admin who can see the project); labelled solo-admin exception recorded as `selfApproved` | Spend is agent-reported telemetry: the secret proves the reporter holds it, not that the number is true |
| Ingest and fallback MCP fail closed: no secret 503, wrong secret 401, constant-time hash compare | Anyone holding the install secret can post spend to any issue key on that site |
| Dashboard lists only issues the viewer can browse; MCP reads need Browse, writes need Edit; refusals reveal nothing | Reservations are advisory by default, and telemetry lags the export interval, so an issue can cross before the hook sees it |
| No external egress (`manifest.yml` declares no `permissions.external`); prompts, code and file contents are never stored | Ledger concurrency is serialized per issue with a KVS lock; expired-lock takeover races remain, documented in `src/transact.js` |
| Done validator fails open if Burnrate itself errors — an outage cannot freeze Jira | Validator attach is a manual admin step in the workflow editor |

### What Burnrate+ cannot do

- **Promise a hard limit in every setup.** With the hook alone, spend already on its way still lands: $0.03 to $0.13 over on budgets of $0.20 to $0.40. The gate closes that for Claude Code started through it. It can still be passed by web search results, a prompt cache entry that expires early, or another machine spending on the same ticket at the same moment. It refuses models whose price it does not know.
- **Stop an agent that has neither hook nor gate.** Both are local. Without them, only the Done gate and the unreserved-spend flag are left.
- **See spend nobody reports**, or prove that a reported number is true.
- **Hold a project cap at Done.** The Done gate checks the issue budget only, and it lets Done through if Burnrate itself errors.
- **Show a saving.** None has been measured.

### Try to break it

| Attempt | What happens |
|---|---|
| Spend everything in one huge answer | Started through the gate: the answer is capped at what the ticket can pay, or not sent. With the hook alone: **gets past**, by $0.13 at worst in our runs, and Done is refused |
| Delete the hook | **Gets past the stop.** Reported spend still lands and is flagged as unreserved, and Done is still refused over budget |
| Turn telemetry off | **Invisible to us.** No cost reaches the ledger, so nothing trips. The panel says no cost has been reported instead of showing $0.00 as free |
| Report a false cost with the install secret | **Accepted.** The secret proves who holds it, not that the number is true |
| Agent approves its own request | Refused. The approver comes from the Forge context; a name sent in the payload is ignored |
| Call an approve or set-budget tool | There is none: unknown tool, JSON-RPC -32602 |
| Name a server `burnrate-evil` to use the always-allowed tools | Checked like any other tool. Server names match exactly |
| Replay the same telemetry | Counted once, within the last 5,000 ids per issue |
| Cut the network to the budget check | Tool calls are denied. `BURNRATE_FAIL_CLOSED=false` turns that off |

`npm test` covers the refusals in this table; `node scripts/rogue-agent-drill.mjs` runs the approval, Done and missing-tool attempts end to end.

<details>
<summary><b>Data stored, scopes, and the secret</b></summary>

**Stored per issue** (one KVS key, `ledger:<KEY>`): budget, spent, reservations (id, amount, remaining, status, reserver label), spend events (model, cost, tokens), session totals keyed by Claude Code session id, recent request/datapoint ids for dedupe, increase requests (amount, reason up to 500 chars), approver account id. The `burnrate` issue property mirrors the summary for JQL.

**Not stored:** prompts, responses, code, file contents. The parser reads only the fields named in `src/otel.js`; account/email telemetry attributes are not read; test fixtures are redacted.

**Secret:** generated in-app by a site admin (Setup tab), stored in Forge KVS secret storage, checked by SHA-256 hash; rotate revokes immediately. A legacy `BURNRATE_SECRET` Forge variable is still accepted if set — delete it to fully rotate. Webtrigger URLs are public; the secret is the only check on them.

**Scopes:** `storage:app`, `read:jira-work`, `write:jira-work`. Jira only on purpose: one product, one install.
</details>

## What is real, what is test

| Real and live | Test, sample, or local |
|---|---|
| Forge app on burnrate.atlassian.net; Done refusal and JQL on the production install; `rovo:mcp` OAuth, hook stops, approvals and whole sessions on the development install | Sample scenario $2.00 / $2.37 / +$1.00 on every screen, badged SAMPLE |
| Real Claude Code OTel cost on the ledger, deduped, reservations consumed FIFO | Screens in this README: local harness, production code, Jira edges faked, banner says so |
| Per-install secret, permission-checked panel actions, project cap enforced on reserve/approve | The people and their permission answers in the 22 December development run: scripted, labelled |
| 221/221 tests, CI builds the UI on every push; JQL verified live in production 2026-12-22 (`burnrateVerdict = "over"` → BURN-1 only) | Spend on BURN-1, 2 and 3 in production: SAMPLE data |

### Not proven live
`rovo:mcp` sign-in, agent cost and a recorded stop on the **production** install: an admin has to press **Enable tools** and generate the install secret there first. The Rovo agent. The weekly privacy job that reports stored account IDs to Atlassian and erases closed ones (`src/privacy.js`): deployed, not yet seen to run, and Atlassian may ask for one more permission. Dashboard hiding a project the viewer cannot see (stub-tested); fresh-stranger browser click-through of the install link; live-Jira screenshots of the current build.

### Not done yet
Demo video upload; measured-savings study (no savings number is claimed anywhere); Confluence support (see Limitations).

## Proof

<p align="center"><img src="docs/readme/proof.png" alt="Live proof card. Development install: three real Claude Code sessions, two denied at the limit and one stopped at the 80 percent note, Done refused then allowed after a scripted approval, rovo:mcp calls over OAuth. Production install: Done refused at $2.37 of $2.00, sample data. 221 of 221 local tests" width="100%"></p>

| Claim | How to verify | Source |
|---|---|---|
| Whole arc locally: reserve → measure → hook deny + stop record → human approve → Done gate | `npm run judge` (production handlers; KVS/Jira labelled stand-ins) | `scripts/judge.mjs`, pinned by `test/judge-command.test.js` |
| Hook blocks the next tool over budget | Whole sessions on live Forge (development) and on the harness + `npm test` | `docs/evidence/FOUNDATION-LIVE.md`, `hooks/burnrate-hook.mjs` |
| Real OTel logs parse; retries dedupe; logs+metrics never double count | `npm test` on captured payloads | `src/otel.js`, `src/budget.js`, `test/fixtures/` |
| Reserve refuses above the remainder; spend consumes holds; release works | `npm test` | `src/budget.js` |
| No approve tool for agents | Read the tool list | `manifest.yml` `rovo:mcp`, `src/mcp.js` |
| Done refused over budget | Production, 2026-12-22, sample data: `docs/evidence/PRODUCTION-DEPLOY.md` | `src/resolvers.js` `validate` |
| `rovo:mcp` OAuth tool calls incl. a refused reserve | Live capture | `docs/evidence/ROVO-OAUTH-LIVE.md` |
| Four break-out attempts by a rogue agent are refused | `node scripts/rogue-agent-drill.mjs` | 4/4 refused, in `npm test` |
| Cheapest unblock pricing, under-sized ask detection | `npm test` | `src/unblock.js` |
| Fail-closed secret, permissions, browse filtering | `npm test` | `src/ingest.js`, `src/resolvers.js` |

<details>
<summary><b>Full claim-by-claim status table</b></summary>

"Tested locally" means `npm test` or a local run covers the claim. "Not yet verified live" means read from code or docs only.

| Claim | Where in code | Verified how | State, and where |
|---|---|---|---|
| `PreToolUse` hook blocks the next tool call while over budget | `hooks/burnrate-hook.mjs` | Hand-run payload live 2026-12-21; three real Claude Code sessions live on development 2026-12-22 (`docs/evidence/FOUNDATION-LIVE.md`) | verified live, development |
| Real `api_request` logs parse (`cost_usd`, `request_id`, issue key) | `src/otel.js` | Captured-payload tests; three real sessions live on development 2026-12-22 (`docs/evidence/FOUNDATION-LIVE.md`) | verified live, development |
| Dedupe within last 5,000 request/datapoint ids per issue | `src/budget.js` | Tests; the same batch sent twice live on development 2026-12-22 (`docs/evidence/FOUNDATION-LIVE.md`) | verified live, development |
| Delta + cumulative temporality; logs/metrics never double count | `src/otel.js`, `src/budget.js` | Tests; logs and metrics both on in real sessions live on development 2026-12-22 (`docs/evidence/FOUNDATION-LIVE.md`) | verified live, development |
| Reserve/release/verdict incl. exact-budget = over | `src/budget.js` | Tests; live on development 2026-12-22 (`docs/evidence/FOUNDATION-LIVE.md`) | verified live, development |
| Fail closed without the correct secret | `src/ingest.js` | Tests; live 401 on development, live 503 on production where no secret exists yet | verified live, both |
| Agent tools include no approve tool | `manifest.yml`, `src/mcp.js` | Tests; tool list and a refused `approve_increase` call live on development 2026-12-22 (`docs/evidence/FOUNDATION-LIVE.md`) | verified live, development |
| Panel approve/set-budget need Edit Issues, approver recorded | `src/resolvers.js` | Tests; budget cut and raise clicked live 2026-12-21; approve, part, reject live on development 2026-12-22 (`docs/evidence/FOUNDATION-LIVE.md`) with scripted people | rules verified live, approve button not yet clicked in Jira |
| `rovo:mcp` caller checks (Browse/Edit), refusals reveal nothing | `src/resolvers.js` | Stubbed tests; OAuth calls live | wiring verified live, development |
| Validator refuses Done while over | `src/resolvers.js` | Live refusal → raise → pass on development; refusal on production 2026-12-22 | verified live, both |
| Issue property mirrors the summary | `src/index.js` | Read back on BURN-1, 2 and 3 | verified live, production |
| Dashboard browse-filtering fails closed | `src/resolvers.js` | Stubbed Jira answers | tested locally |
| JQL on `burnrate` property | `manifest.yml` | Live queries 2026-12-22: verdict/spent/remaining/budget aliases all discriminate (`docs/evidence/PRODUCTION-API-PROOF.md`) | verified live, production |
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

A refusal is data, not only a sentence. Every refused call carries a stable `code` and a `nextAction` beside the `reason`, for example `OVER_BUDGET` → `request_increase`, `PROJECT_CAP` → `ask_project_admin`, `TOO_MANY_PENDING` → `wait_for_human` (full list: `REFUSALS` in `src/budget.js`). Both MCP paths return it. The fallback also sends `structuredContent` and tool annotations. Annotations are hints for the client; the refusals are enforced on the server.

There is no approve tool. A person approves in the issue panel. The webtrigger fallback (`mcp-endpoint`) runs the same logic with underscore names and does not count as the MCP path.

JQL (verified live in production 2026-12-22): `burnrateVerdict = "over"`, `burnrateSpentUsd > 2`, `burnrateRemainingUsd < 0`.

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

   App ID: `bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`. The UI build is required; `static/*/dist` is not in the repo. Fresh uninstall + reinstall verified on a clean demo site 2026-12-22; production v2.23.0 installed/up-to-date on burnrate.atlassian.net.

2. **Generate the install secret.** Dashboard → Setup tab → **Generate install secret** (site admin). No terminal needed. Without a secret both webtriggers return 503 with that instruction; a wrong secret gets 401. **Rotate secret** revokes the old value immediately.

3. **Attach the validator to Done.** Project settings → Workflows → edit → transition into Done → Rules → Validators → "Burnrate budget validator" → Publish. Attached and refusal verified live on burnrate.atlassian.net; it refused BURN-1 in production on 2026-12-22.

4. **Enable external MCP.** Atlassian Administration → Apps → Sites → your site → Connected apps → Burnrate+ → Details → **Enable tools**. Off by default and set per installation; without it the sign-in page has no site to pick and Claude Code cannot reach `rovo:mcp`. On burnrate.atlassian.net it was on for the development install; the production install needs it again, not confirmed yet.

5. **Try it in two minutes.** Open any issue → Burnrate panel → **Load sample** (admin, untouched issue): the labelled $2.00/$2.37 scenario writes to a real ledger, **Check the agent stop** denies, **Reserve $0.50 as the agent** and **Check the Done gate** refuse before approval, and all three pass after it, **Clear** restores the issue exactly. Sample writes nothing to Jira comments and is badged SAMPLE until cleared.

## Setup for Claude Code users

One command per project folder. The Setup tab prints it with your site's addresses and your issue key filled in. Its last line there starts plain `claude`; the gate line below comes from this README:

```
curl -fsSLO https://burnrate-james32135s-projects.vercel.app/burnrate-setup.mjs
node burnrate-setup.mjs --issue BURN-1 --mcp "<mcp webtrigger URL>" --ingest "<ingest webtrigger URL>" --rovo "https://mcp.atlassian.com/forge/<APP_ID>"
source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude
```

[`hooks/burnrate-setup.mjs`](hooks/burnrate-setup.mjs) asks for the install secret without showing it, then:

| It writes | What it is |
|---|---|
| `hooks/burnrate-hook.mjs` | The hook. Kept if it is already there |
| `hooks/burnrate-gate.mjs` | The gate: prices each model request before it is sent. Kept if it is already there |
| `.claude/settings.local.json` | Two hook entries, merged into what the file has |
| `.claude/burnrate.env` | Cost reporting, the budget address and the secret. Readable by you only, and kept out of git |

It also adds the budget tools to Claude Code, and ends by asking the hook what it would do now: `WOULD RUN` or `WOULD BE DENIED`. Ask again at any time with `node burnrate-setup.mjs --check`, which records no stop on the issue.

**What the gate does.** `node hooks/burnrate-gate.mjs claude` starts Claude Code behind a small program on your own machine. Before each model request it counts the prompt, reads what the ticket has left, and lowers the longest allowed answer to what the ticket can pay, the way a petrol pump holds an amount before it runs. If even a short answer does not fit, the request is not sent: the gate asks a person in Jira and waits up to five minutes for the approval. Plain `claude` still works, with the hook alone.

**If you forget the `source` step, nothing runs unmetered.** Claude Code ignores cost reporting that comes from a project folder, so a person has to turn it on in their own shell. Without it the hook has no budget to read and denies every tool call.

For the Atlassian tools, do admin step 4 first, then run `/mcp` in Claude Code, choose `burnrate` and sign in. To set everything up by hand, open **Set it up by hand instead** in the Setup tab; it has the full hook file too.

**What always passes:** the four Burnrate tools that cannot spend, with or without the `_development` and `_production` endings, and loading exactly those four with `ToolSearch`. Server names must match exactly (`burnrate`, `burnrate-backup`, `atlassian`, `rovo`, or the one in `BURNRATE_MCP_SERVER`), so `mcp__burnrate-evil__get_budget` is checked like any other tool. The hook never approves anything. A denial over budget is recorded on the issue with the tool's name; the amounts come from the ledger. If the budget cannot be read, the call is denied, unless you set `BURNRATE_FAIL_CLOSED=false`.

The hook tightens in steps, so an agent can land its work before the wall:

| Spent | What the agent gets |
|---|---|
| Session start | The budget and these rules, if the `SessionStart` entry is installed. Silent if the budget cannot be read |
| Below 80% | Nothing. Work runs |
| 80% to 100%, or spent + reserved above the budget | Every checked call carries a note: finish this step, write down what is left, ask now. Starting a subagent (`Agent` / `Task`) is denied, because each one spends on its own |
| 100% | Every tool call is denied except the four that cannot spend, and the stop is recorded on the issue |

The 80% step counts money spent, not money reserved, so an agent that reserves its whole budget up front is not penalised.

Cost arrives with Claude Code's log export, every 5 seconds by default (`OTEL_LOGS_EXPORT_INTERVAL` to change). The slower metrics export (60 s) is only the fallback. One issue key per session (`burnrate.issue` or `jira.issue`).

### Optional: require a reservation first

`BURNRATE_REQUIRE_RESERVATION` is off by default, and then nothing changes. **Deployed to development and production on 22 December. Tested locally only: not yet run live on either install.**

| Value | While the issue is within budget, a tool call is denied unless the issue has |
|---|---|
| `atlassian` | an open reservation made through the Atlassian MCP action path (`rovo:mcp`) |
| `1` or `true` | any open reservation, including one made through the backup webtrigger |

To turn it on, add `export BURNRATE_REQUIRE_RESERVATION='atlassian'` to `.claude/burnrate.env` and start Claude Code from a shell that has read it. Running the setup command again keeps the line. `yes`, `on` and `any` mean the same as `1`; any other value counts as `atlassian`.

The denial carries `RESERVATION_REQUIRED` and the next action `reserve_budget`. `reserve-budget` itself, and `ToolSearch` loading only it, pass. When a reservation is used up, released or expired, the agent must reserve again.

Limits:

- The budget check itself still goes over the backup webtrigger.
- The reservation belongs to the issue, not to one agent. A Rovo agent's reservation goes through the same action path, so it counts too.
- The hook is a local file.
- `atlassian` needs the app version that stores where a reservation came from. That version is deployed to development and production (22 December). On an older version no reservation carries that mark, so every tool call except reserving and the four that always pass is denied.
- It needs the hook file from this version. Setup keeps a hook file that is already there, so replace an older one by hand.

## Run it yourself

| Command | What it does | Atlassian account |
|---|---|---|
| `npm run judge` | One-command judge path: reserve → measure → hook deny + stop record → human approve → Done gate, PASS/REFUSED per step | no |
| `npm test` | 221 unit + captured-payload tests, incl. rogue drill | no |
| `npm --prefix static ci && npm run build:ui` | Build panel + dashboard Custom UI | no |
| `npm run replay` | Replays the recorded session: the overshoot numbers, then the same requests against other caps (`-- --cap 0.005`) | no |
| `npm run harness` | Local server running the same handlers (dev only, needs `build:shim`) | no |
| `node scripts/rogue-agent-drill.mjs` | 4 break-out attempts, all must refuse | no |
| `node scripts/otlp-capture.mjs` | Local OTLP receiver writing fixtures | no |

## Architecture

<img src="docs/screens/identity-architecture.png" alt="Architecture: the hook, the agent tools and Claude Code telemetry reach one ledger per issue in the Forge app; the ledger feeds the Done validator, the issue panel and the dashboard in Jira" width="100%">

```mermaid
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
- `hooks/burnrate-gate.mjs` — prices each request before it is sent · `hooks/burnrate-hook.mjs` — the stop between tool calls · `hooks/burnrate-setup.mjs` — connects a project folder in one command
- `skills/budget-guard/` — skill for the Rovo agent (production proof pending)
- `static/` — Custom UI panel, dashboard, landing, identity
- `test/` — 221 tests + redacted captured payloads · `docs/evidence/` — live-proof captures

## Judging criteria map

Category: **Apps for Software Teams** · Bonus: **Best app with Atlassian MCP** (`rovo:mcp`, OAuth verified live on the development install). No Teamwork Graph claim; no Rovo agent claim (Rovo agent included, production proof pending).

| Criterion | Where to look |
|---|---|
| Technological implementation | [How it works](#how-it-works) · [Live run](#live-run-passed-and-refused) · `npm test` 221/221 · [Architecture](#architecture) |
| Design | [Tour](#tour-of-the-product) · [live landing](https://burnrate-james32135s-projects.vercel.app) · one meter across panel, dashboard, landing |
| Potential impact | [The problem](#the-problem) · cheapest unblock · project cap + 80% alert · unreserved-spend flagging |
| Innovation | Hook stops the agent before its next tool; no approve tool exists; Done refused on measured spend |
| Presentation | The [judge guide](JUDGES.md), the [mirror](https://burnrate-mirror.vercel.app) and the video; proof in [Live run](#live-run-passed-and-refused) and [Proof](#proof) |

## Limitations

- **The hook alone is a checkpoint, not a guarantee.** Spend arrives after each request, so an issue can cross its budget before the hook or validator sees the cost. The gate checks before the request instead, for Claude Code started through it; [what can still pass it](docs/evidence/GATE-SESSION.md#what-can-still-pass-it).
- **Agent-reported spend.** Telemetry is secret-authenticated, not unforgeable metering. Unreserved spend is flagged, never silently accepted.
- **Manual validator attach** in the workflow editor; `gateLastSeenAt` records when it last ran — "attached" means it has run, not proof it is still attached. The validator checks the issue budget only, not the project cap, and fails open on app error.
- **Project cap races:** two issues reserving concurrently can jointly pass the cap; ingest spend records even past the cap, then the hook stops further calls. Dashboard totals count only issues the viewer can browse.
- **Dedupe bounds:** last 5,000 hashed request/datapoint ids and 1,000 sessions per issue; older replays would recount. Id-less log events always count. Cumulative high-water marks are not pruned.
- **Caps:** 100 open reservations / 3 pending requests per issue refuse new ones until cleared; open items are never evicted. Forecast suppressed until ≥3 events over ≥1 day and ≥$0.05.
- **Sample data** is labelled, included in totals/verdict until cleared, needs admin + untouched issue; clearing restores the pre-seed budget exactly.
- **Jira only.** A thread on the hackathon forum (46161) reports that Atlassian's gateway refused `rovo:mcp` tools to apps on both products; staff confirmed it and said a fix was rolling out. We have not tested whether it has reached everyone. `rovo:mcp` is Preview; external MCP is off until an admin enables it. The fallback endpoint has no Jira user — the secret is its only check.
- **Runtime** `nodejs24.x`; webtrigger payloads seen so far are ~1–8 KB.

## Roadmap

Live today: per-issue budgets, MCP reserve/ask, OTel ledger, hook stop, Done gate, cheapest unblock, project cap, sample judge path. Next: the same whole session on the production install, measured-savings study, Confluence.

## Links

[Live landing](https://burnrate-james32135s-projects.vercel.app) · [Jira site](https://burnrate.atlassian.net) · [Evidence index](docs/evidence/README.md) · [Judges guide](JUDGES.md) · [Devpost pack](docs/DEVPOST-SUBMISSION.md)

## License

MIT. Secret scan clean before every push; no credentials in the repo or its history.

## Use of AI tools

Burnrate+ was built with Claude Code (Opus, Sonnet and Haiku). It wrote and reviewed code, tests, documentation, the demo mirror and the video. The owner directed the work and made the product decisions. `docs/evidence/README.md` records what was checked and when.

<p align="center"><sub>Burnrate+ · Forge · Jira · rovo:mcp · The meter runs. A person decides.</sub></p>
