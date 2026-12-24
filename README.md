# Burnrate+

<p align="center"><a href="https://burnrate-plus.vercel.app"><img src="docs/readme/banner.png" alt="Burnrate+: put the agent on a meter. At the limit, it stops. Sample: $2.37 of a $2.00 budget." width="100%"></a></p>

**Burnrate+ is an Atlassian Forge app for Jira that stops an AI agent before its next tool call when its issue is over its AI budget — agents reserve through `rovo:mcp`, real Claude Code cost lands on the ticket, Done is refused while the cost is over budget or below what the provider billed, and only a human can approve more.**

It is for software teams that run coding agents on Jira tickets (category **Apps for Software Teams**, bonus **Best app with Atlassian MCP**; no Teamwork Graph claim; the included Rovo agent has not been exercised live). [See a refusal in one click](https://burnrate-plus.vercel.app/#/app/gates/run) (sample data; the page stands in for Jira), or try `npm run judge`.

<p align="center">
  <a href="https://burnrate-plus.vercel.app/#/app"><img src="https://img.shields.io/badge/PLAY-web_app-14161B?style=for-the-badge&labelColor=14161B&color=FFCB1F" alt="Play it in the browser"></a>
  <img src="https://img.shields.io/badge/FORGE-Jira-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="Forge app for Jira">
  <img src="https://img.shields.io/badge/MCP-rovo%3Amcp-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="rovo:mcp">
  <img src="https://img.shields.io/badge/TESTS-496%2F496-14161B?style=for-the-badge&labelColor=14161B&color=45DB91" alt="496 of 496 tests">
  <img src="https://img.shields.io/badge/LICENSE-MIT-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="MIT license">
</p>

> [!IMPORTANT]
> **The agent says $0.01. The provider billed $4.50. Jira refuses Done.** Live Jira, development install, 23 December 2026, scripted amounts: `Burnrate: reported $0.01 vs verified provider usage $4.50 on BRLIVE-5. $4.49 was billed and never reported, so Done is BLOCKED.` [Every call](docs/evidence/PROVIDER-LIVE.md). The install link gives you v4.2.0, built from this repository.

<p align="center"><a href="https://burnrate-plus.vercel.app/#held"><img src="docs/readme/held.png" alt="Column chart of one recorded run. Spend climbs to $0.3569 over 21 requests under a $0.40 limit. The next request is held. After an approval it goes on by itself, and the run ends at $0.5389 of $0.80 with 21 of 21 tests passing." width="100%"></a><br><sub>One recorded run through the optional gate. Real Claude Code, local stand-in for Jira, scripted approval.</sub></p>

## In live Jira

<p align="center"><img src="docs/readme/live-gates.png" alt="Burnrate+ inside Jira Cloud, Gates &amp; Demo. Jira's answer on BURN-16, badged Sample: agent reported $0.01, provider billed $4.50, not accounted for $4.49. Steps 1 and 2 are done; step 3, Ask Jira to close it, is not yet." width="100%"><br><sub>burnrate.atlassian.net, Jira Cloud, 24 December 2026. Gates &amp; Demo in live Jira, on the guided demo ticket BURN-16, before Jira was asked to close it. The ticket and both amounts are SAMPLE data.</sub></p>

<p align="center"><img src="docs/readme/live-issue.png" alt="BURN-1 in Jira Cloud with the Burnrate+ panel: $2.37 of a $2.00 budget, 119%, badged Sample and Over budget, and the agent's request for $1.00 more with Approve +$1.00, Approve cheapest +$0.38, Approve part and Reject" width="100%"><br><sub>BURN-1 in live Jira, with the Burnrate+ panel open. SAMPLE data.</sub></p>

On 24 December 2026, in live Jira, BURN-16 was moved to Done and Jira refused it: the issue showed a <strong>Transition failed</strong> message, <em>Burnrate: reported $0.01 vs verified provider usage $4.50 on BURN-16. $4.49 was billed and never reported, so Done is BLOCKED (SAMPLE data)</em>, and the issue stayed in Backlog.

<p align="center"><img src="docs/readme/live-install.png" alt="Atlassian's install page for Burnrate+ with its five permissions" width="620"><br><sub>What the install link opens: five permissions.</sub></p>

## The dashboard

The same build serves these six views in Jira and at [burnrate-plus.vercel.app/#/app](https://burnrate-plus.vercel.app/#/app). The first picture below is Home in live Jira. The others are from the web app, which runs the app's own rules and hook in the page on SAMPLE data and is not live Jira.

| View | What you can do there |
|---|---|
| **Home** | Take one ticket from its limit to Done in five steps |
| **Issues** | Filter the metered tickets, open one in a drawer, approve or reject what the agent asks for |
| **Gates & Demo** | Run and remove the guided demo, drag a sandbox dial through the gates, read the recorded refusal on BURN-15 |
| **Activity & Ledger** | Page through the signed history by kind, and compare real and sample totals |
| **Proof & Judges** | Step through the recorded live calls, tick off the judge checks, read the judge guide and eleven evidence documents |
| **Setup & MCP** | Make an agent secret per project, see the six tools and the price table, set the site rules, download the files |

<p align="center"><img src="docs/readme/live-home.png" alt="Burnrate+ Home inside Jira Cloud: the six-view sidebar Home, Issues, Gates &amp; Demo, Activity &amp; Ledger, Proof &amp; Judges, Setup &amp; MCP, the headline Limit passed, and $2.37 spent of a $2.00 limit, 119%" width="100%"><br><sub>Home in live Jira, burnrate.atlassian.net, with Jira's own sidebar on the left. SAMPLE data.</sub></p>

<p align="center"><a href="https://burnrate-plus.vercel.app/#/app"><img src="docs/readme/app-home.png" alt="Home: a sidebar with six views, the headline Agent stopped, a taxi at a closed barrier with $2.37 spent of a $2.00 limit, five numbered steps and four figures" width="100%"></a><br><sub>Home. One ticket, from limit to Done, in five steps.</sub></p>

<p align="center"><img src="docs/readme/app-issue.png" alt="Burnrate+ issue drawer: BURN-1 at $2.37 of a $2.00 budget, badged Sample, with the segmented meter past its limit and the request for $1.00 below it" width="100%"><br><sub>One issue in the drawer. The web app, SAMPLE data.</sub></p>

<p align="center"><img src="docs/readme/app-gates.png" alt="Gates and Demo: the agent reported $0.01, the provider billed $4.50, $4.49 is not accounted for, and Done is refused" width="100%"><br><sub>Gates &amp; Demo. Here the page stands in for Jira.</sub></p>

<p align="center"><img src="docs/readme/app-proof.png" alt="Proof and Judges: counts of tests, judge steps and blocked attacks above a viewer of the recorded live calls" width="100%"><br><sub>Proof &amp; Judges. The recorded calls, one by one.</sub></p>

<p align="center"><a href="https://burnrate-plus.vercel.app"><img src="docs/readme/landing-1440.png" alt="Burnrate+ landing page: Put the agent on a meter. At the limit, it stops." width="100%"></a><br><sub>The landing page, at the same address.</sub></p>

None of these pictures shows an agent at work: no run from `rovo:mcp` through a working agent to Done has been recorded on live Jira.

## How it works

1. **Reserve.** The agent reserves money through the Atlassian MCP server. Until it does, the hook refuses its tools.
2. **Bind.** The reply carries a one-time ticket. The hook redeems it, so the reservation belongs to that session.
3. **Meter.** Claude Code reports each request's cost, and it lands on the ticket.
4. **Stop.** Over budget, the hook refuses the next tool call. The agent can ask for more; it has no tool to approve.
5. **Check.** A small job next to your LLM gateway reads what was billed per ticket and signs it. The agent never touches that figure.
6. **Close.** Where AI work was planned or done, Done opens only on a signed record: cost metered against a ticket, or a person's confirmation, and not below what the provider billed.

```mermaid
flowchart LR
    A[Reserve via Atlassian MCP] --> B[One-time ticket bound to session] --> C[Cost lands on the issue] --> D[Hook stops the agent] --> E[Person approves or confirms] --> F[Done opens]
    P[Provider bill, signed] --> F
```

## Done is refused unless the cost is accounted for

The hook on the developer's machine is a convenience. The decision is made in Forge, when Jira asks the workflow validator. Done is refused when:

- the provider billed more than was reported here, beyond a cent or 5%;
- the issue is over its budget, or an agent worked on it and its project is over its cap;
- an agent reserved and reported no cost, or cost came without a valid ticket;
- a budget was set or an agent asked for one, and nothing proves what the work cost;
- the stored record does not match its signature (HMAC-SHA256, key in Forge secret storage), is older than the last save, or is gone;
- one cost report was too large to be one request (over $10,000; a site admin can lower it);
- Burnrate cannot check, for example because storage is down. No setting turns this off.

A ticket no agent touched closes as before. A site admin can ask for a receipt on **every** issue, which also catches an agent that left no trace.

**Who may confirm a cost.** A project admin, and not the account the agent worked under. Edit permission is not enough, because the agent usually has it. A site with one admin can turn on single-user mode in Setup, and the record then says so each time.

**One secret per project.** The secret on an agent's machine opens one Jira project. Any request that names an issue elsewhere is refused.

**Provider receipts.** [`connectors/provider-receipt.mjs`](connectors/provider-receipt.mjs) runs next to your LiteLLM proxy, or reads the Anthropic or OpenAI cost API. It adds up cost per issue, signs the totals with Ed25519 and posts them. Burnrate stores only the public key, so neither an agent, nor a developer with the agent secret, nor Burnrate can make a receipt. With **strict verification** on, Done also waits until a receipt covers the agent's last work: a deleted hook then leaves nothing to hide behind. One shared gateway key works too: the gate labels each request with its ticket. [How to set it up](docs/SETUP.md#provider-receipts).

`npm run attacks` tries 59 ways around this against the app's Forge entry points, with no hook present: under-reported cost, deleted hooks, forged and replayed provider receipts, forged payloads, a secret used on another project, an agent's own account confirming $0, races between two app instances, an older record put back, a borrowed ticket, passed caps. `npm test` also takes 33 protections out one at a time and checks that the suite notices.

## Where it shows up

| In | What |
|---|---|
| Jira issue | Budget panel, a status badge in the right-hand column, Done validator, an optional workflow condition that shows Done only when Burnrate's last answer was yes, `burnrate` property for JQL: `burnrateStatus`, `burnrateSpendUsd`, `burnrateBudgetUsd`, `burnrateOverCap`, `burnrateUnreported` |
| Burnrate+ dashboard | The six views above: guided demo, every budget, the gate on and off, provider key, site rules |
| Jira dashboard | Gadget: spend against caps, tickets Done would refuse and why, requests waiting |
| Jira Automation | Check a ticket's budget and stop the rule, or ask a person for more |
| Confluence (optional) | Macro: read-only spend and approval record of a project or sprint |
| Agents | Six `rovo:mcp` tools, a Rovo agent and a skill. Every reply carries `advice`: a reason code, a hint and the tools worth calling next. None can approve or confirm |

Each reader sees only issues Jira lets them see. Five scopes. `manage:jira-configuration` lets a Jira admin put the gate on a workflow, or take it off, with one button; `report:personal-data` is for the weekly account-ID report Atlassian asks of apps.

## Why the MCP server is necessary

Without the Atlassian MCP server, the agent's first tool call is refused. With it, the same call runs after one reservation. We saw this in a real Claude Code session against the **local** harness, whose Atlassian MCP server is a stand-in ([record](docs/evidence/TICKET-SESSION.md)). A person can turn the rule off with `BURNRATE_REQUIRE_RESERVATION=off`, unless a site admin requires spend tickets.

**`rovo:mcp` is the MCP server of this app.** An agent reserves, asks and releases there, signed in as a Jira user over OAuth 2.1 with PKCE. The manifest also has a webtrigger, `mcp-endpoint`, because a hook is a script and cannot sign in to Atlassian: it reads the budget there, records a stop and redeems a ticket, and the receipt job posts signed receipts. Every call needs the project's secret or a valid receipt signature. It gives no tickets, and where tickets are required it refuses to reserve (`ATLASSIAN_MCP_REQUIRED`).

## Live, tested, not tested

| Status | What |
|---|---|
| **Live, production** | v4.2.0 is deployed, v4.1.0's backend with the new dashboard: strangers get 401 and JQL finds the over-budget ticket. On v4.1.0 Jira evaluated the workflow condition to `false` on tickets with no Burnrate status ([record](docs/evidence/V4.1-LIVE.md)). On v4.0.0: the guided demo on BURN-15 ([picture](docs/readme/live-refusal.png)). On 24 December 2026: Jira refused Done on the guided demo ticket BURN-16, described above. On v3.1.0: Jira refused Done over budget and without a receipt, on sample data; the new JQL fields answer; every endpoint refuses strangers ([record](docs/evidence/PROVIDER-LIVE.md)). v2.25.0: [OAuth calls](docs/evidence/PRODUCTION-MCP.md) to `rovo:mcp` by our own script |
| **Live, development** | v4.1, on Forge storage: one of ten takers gets an expired lock, a late save is refused, an older or deleted record is noticed ([record](docs/evidence/V4.1-LIVE.md)). v4: one secret per project, who may confirm, the default Done rule, a changed record, the workflow condition's expression and the account-ID report ([record](docs/evidence/V4-LIVE.md)). v3: under-reported cost, deleted hooks, forged, changed and replayed receipts, strict verification, the guided demo and uninstalling, with a scripted person and scripted amounts. v2.7.0: real Claude Code sessions stopped, approved and finished |
| **Tested locally** | `npm test`: 496/496. `npm run judge`: 31/31 steps. `npm run attacks`: 59/59 blocked, 5/5 honest paths open. Jira, Confluence and storage are stand-ins |
| **Not tried yet** | The connector on a real provider account. A Claude Code session on the production install. A ticket passing through Atlassian's own MCP gateway. The Rovo agent. The gadget, badge, macro and Automation actions on screen in Jira or Confluence. The workflow condition on a real workflow. Approve in live Jira. v4.1's new refusals through Jira itself |

What ran where, row by row: [docs/EVIDENCE.md](docs/EVIDENCE.md).

## Judge it in three minutes

[Install Burnrate+ in Jira](https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira) (this gives you production, v4.2.0).

- **One click, no install:** [open the demo](https://burnrate-plus.vercel.app/#/app/gates/run). The refusal is on screen in about two seconds. Count the cost, and the ticket moves. Sample data, and the page stands in for Jira.
- **One click, in Jira:** Apps, Burnrate+, **Gates & Demo**, **Run the demo**. It makes a SAMPLE ticket, attaches the gate and shows Jira's own refusal. **Remove the demo** deletes the ticket, and takes the gate off if the demo put it on. Needs a Jira admin and a project whose workflow is not shared.
- **No terminal:** follow [docs/JUDGE-NO-TERMINAL.md](docs/JUDGE-NO-TERMINAL.md), or [play the web app](https://burnrate-plus.vercel.app/#/app) (sample data, scripted agent, not live Jira).
- **Terminal, with this repository:** `npm run judge`. No install and no Atlassian account: the app's handlers, with Jira and storage as stand-ins. For `npm test` and `npm run attacks`, run `npm ci` first.

Lines from a real run (sample money; `npm test` fails if they go stale):

```text
PASS     measure — OTLP ingest landed $2.37 spent of $2.00 (verdict over, reservation consumed: $0.00 still held)
REFUSED  hook deny — PreToolUse hook answered permissionDecision: deny before the agent's next tool call
REFUSED  Done gate (over budget) — Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on.
PASS     human approve — human acct-human-approver approved +$1.00 in the panel resolver; budget now $3.00, spent $2.37
PASS     Done gate (within budget) — workflow validator let Done through at $2.37 spent of $3.00
REFUSED  tool call without a reservation — hook denied Bash on BURN-2: RESERVATION_REQUIRED, though the budget is untouched
PASS     same call runs after reserving — reserved $0.50 (res-1), the hook bound its ticket to the session, and Bash is no longer denied
REFUSED  spend added with the secret alone — TICKET_MISSING: $0.25 is on hold, $0.00 counted as spend
PASS     Done after a person confirms — a person confirmed $0.00 in the panel resolver, and Done passes
REFUSED  BURN secret used on another project — PROJECT_NOT_ALLOWED: This secret is for project BURN, so it cannot be used for CAP-1.
REFUSED  agent account confirms its own cost — An agent worked on BURN-2 under your account, so another project admin must confirm what it cost. If this site has only one admin, a Jira site admin can turn on single-user mode in Burnrate Setup, under Rules for this site.
REFUSED  provider receipt signed by somebody else — BAD_SIGNATURE: That receipt is not signed with the key set on this site.
REFUSED  Done on under-reported cost — Burnrate: reported $0.01 vs verified provider usage $4.50 on BURN-4. $4.49 was billed and never reported, so Done is BLOCKED. A person must count it. A project admin opens the Burnrate panel on BURN-4 and chooses Confirm spend.
PASS     Done after a person counts it — a person counted $4.49 in the panel resolver, $4.50 is on the ledger, and Done passes
JUDGE PATH PASS — 31/31 steps: reserve -> measure -> hook deny + stop record -> human approve -> Done gate
```

More ways in, and the judge FAQ: [JUDGES.md](JUDGES.md).

## What it cannot prove

- Provider receipts see what passed your gateway or your organisation's keys. Work on a private API key is in no log you have.
- The receipt is as right as its mapping. With one key per ticket, the gateway says who spent. With one shared key, the total is the gateway's, but the split between tickets is what the agent's machine said.
- By default, an agent that never contacts Burnrate on a ticket with no budget goes unnoticed, unless a provider receipt names it. Set the receipt rule to every issue to close that.
- Without a provider key, the reported cost stands: the agent's machine reports it, and a ticket proves who reserved, not the amount.
- The hook and the gate are local files. Without them no cost arrives. If the ticket has a budget, Done waits for a project admin, and that person's word is all there is.
- An agent that reports honestly and then keeps working in silence is noticed only through a provider receipt.
- The signature shows that a record was changed outside Burnrate. An older record put back is noticed by a counter kept beside it. Somebody who can write to the app's storage could put back both.
- A Jira admin puts the gate on, and can take it off.
- With the hook alone, cost arrives after each request, so an issue can go over before the stop.

Full list: [docs/TRUST.md](docs/TRUST.md).

## Docs

[Setup](docs/SETUP.md) · [Trust](docs/TRUST.md) · [Architecture](docs/ARCHITECTURE.md) · [Evidence](docs/EVIDENCE.md) · [Product tour](docs/TOUR.md) · [Judge guide](JUDGES.md) · [Privacy](PRIVACY.md) · [Support](SUPPORT.md)

## License

[MIT](LICENSE). Secret scan clean before every push; no credentials in the repo or its history.

<p align="center"><sub>Burnrate+ · Forge · Jira · rovo:mcp · The meter runs. A person decides.</sub></p>
