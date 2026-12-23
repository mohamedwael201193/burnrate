# Burnrate+

<p align="center"><a href="https://burnrate-james32135s-projects.vercel.app"><img src="docs/readme/banner.png" alt="Burnrate+: put the agent on a meter. At the limit, it stops. Sample: $2.37 of a $2.00 budget." width="100%"></a></p>

**Burnrate+ is an Atlassian Forge app for Jira that stops an AI agent before its next tool call when its issue is over its AI budget — agents can reserve through `rovo:mcp`, real Claude Code cost lands on the ticket, Done is refused while over budget, and only a human can approve more.**

It is for software teams that run coding agents on Jira tickets (category **Apps for Software Teams**, bonus **Best app with Atlassian MCP**; no Teamwork Graph claim; the included Rovo agent has not been exercised live). Try `npm run judge`.

<p align="center">
  <a href="https://burnrate-mirror.vercel.app"><img src="https://img.shields.io/badge/PLAY-demo_mirror-14161B?style=for-the-badge&labelColor=14161B&color=FFCB1F" alt="Play the demo mirror"></a>
  <img src="https://img.shields.io/badge/FORGE-Jira-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="Forge app for Jira">
  <img src="https://img.shields.io/badge/MCP-rovo%3Amcp-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="rovo:mcp">
  <img src="https://img.shields.io/badge/TESTS-385%2F385-14161B?style=for-the-badge&labelColor=14161B&color=45DB91" alt="385 of 385 tests">
  <img src="https://img.shields.io/badge/LICENSE-MIT-14161B?style=for-the-badge&labelColor=14161B&color=5E5F68" alt="MIT license">
</p>

> [!IMPORTANT]
> **Installed and in the repository are not the same.** Production runs v2.25.0. Spend tickets, signed spend receipts, the strict Done rule, Confirm spend, the dashboard gadget, the Automation actions, the Confluence macro, four of the JQL fields and reservation-on-by-default are in this repository and tested offline. They are **not deployed** to either install.

<p align="center"><a href="https://burnrate-james32135s-projects.vercel.app/#held"><img src="docs/readme/held.png" alt="Column chart of one recorded run. Spend climbs to $0.3569 over 21 requests under a $0.40 limit. The next request is held. After an approval it goes on by itself, and the run ends at $0.5389 of $0.80 with 21 of 21 tests passing." width="100%"></a><br><sub>One recorded run through the optional gate. Real Claude Code, local stand-in for Jira, scripted approval.</sub></p>

## How it works

1. **Reserve.** The agent reserves money through the Atlassian MCP server. Until it does, the hook refuses its tools.
2. **Bind.** The reply carries a one-time ticket. The hook redeems it, so the reservation belongs to that session.
3. **Meter.** Claude Code reports each request's cost, and it lands on the ticket.
4. **Stop.** Over budget, the hook refuses the next tool call. The agent can ask for more; it has no tool to approve.
5. **Close.** Done opens only on a signed record: cost metered against a ticket, or a person's confirmation.

```mermaid
flowchart LR
    A[Reserve via Atlassian MCP] --> B[One-time ticket bound to session] --> C[Cost lands on the issue] --> D[Hook stops the agent] --> E[Person approves or confirms] --> F[Done opens]
```

## Done is refused unless the cost is accounted for

The hook on the developer's machine is a convenience. The decision is made in Forge, when Jira asks the workflow validator. Done is refused when:

- the issue is over its budget, or its project is over its cap;
- an agent reserved and reported no cost, or cost came without a valid ticket;
- nothing was ever reported and no person confirmed it;
- the stored record does not match its signature (HMAC-SHA256, key in Forge secret storage);
- Burnrate cannot check, for example because storage is down.

A site admin can relax the last one, or ask for a receipt only where an agent worked. `npm run attacks` tries 27 ways around this against the app's Forge entry points, with no hook present: deleted hooks, forged payloads, replayed reservations, races between two app instances, passed caps. `npm test` also takes ten protections out one at a time and checks that the suite notices.

## Where it shows up

| In | What |
|---|---|
| Jira issue | Budget panel, Done validator, `burnrate` property for JQL: `burnrateStatus`, `burnrateSpendUsd`, `burnrateBudgetUsd`, `burnrateOverCap`, `burnrateUnreported` |
| Jira dashboard | Gadget: spend against caps, tickets Done would refuse and why, requests waiting |
| Jira Automation | Check a ticket's budget and stop the rule, or ask a person for more |
| Confluence (optional) | Macro: read-only spend and approval record of a project or sprint |
| Agents | Six `rovo:mcp` tools, a Rovo agent and a skill. None can approve or confirm |

Each reader sees only issues Jira lets them see. Scopes are the same three as before.

## Why the MCP server is necessary

Without the Atlassian MCP server, the agent's first tool call is refused. With it, the same call runs after one reservation. We saw this in a real Claude Code session against the **local** harness, whose Atlassian MCP server is a stand-in ([record](docs/evidence/TICKET-SESSION.md)). A person can turn the rule off with `BURNRATE_REQUIRE_RESERVATION=off`, unless a site admin requires spend tickets.

## Live, tested, not tested

| Status | What |
|---|---|
| **Live** | Production: Jira refused Done on sample data (captured up to v2.23.0). On v2.25.0: [OAuth calls](docs/evidence/PRODUCTION-MCP.md) by our own script, and the hook's earlier opt-in reservation rule on hand-fed payloads. Development: real Claude Code sessions stopped, approved and finished, on v2.7.0 |
| **Tested locally** | `npm test`: 385/385. `npm run judge`: 25/25 steps. `npm run attacks`: 27/27 blocked. The manifest passes the schema and rules inside the Forge CLI package. Jira, Confluence and storage are stand-ins |
| **Not tested** | A Claude Code session on the production install, and its cost there. A ticket passing through Atlassian's own MCP gateway. The Rovo agent. The gadget, macro and Automation actions inside Jira or Confluence. `forge lint`, which needs an Atlassian login. The weekly privacy job. A click on Approve in the live panel |

What ran where, row by row: [docs/EVIDENCE.md](docs/EVIDENCE.md).

## Judge it in three minutes

[Install Burnrate+ in Jira](https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira) (this gives you production, v2.25.0).

- **No terminal:** follow [docs/JUDGE-NO-TERMINAL.md](docs/JUDGE-NO-TERMINAL.md), or [play the demo mirror](https://burnrate-mirror.vercel.app) (sample data, scripted agent, not live Jira).
- **Terminal, with this repository:** `npm run judge`. No install and no Atlassian account: the app's handlers, with Jira and storage as stand-ins.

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
REFUSED  Done with no hook and no report — Burnrate has no spend receipt for BURN-3: no agent session reported its cost, and no person confirmed it. If no AI agent worked on it, confirm 0. Open the Burnrate panel on BURN-3 and choose Confirm spend.
JUDGE PATH PASS — 25/25 steps: reserve -> measure -> hook deny + stop record -> human approve -> Done gate
```

More ways in, and the judge FAQ: [JUDGES.md](JUDGES.md).

## What it cannot prove

- A ticket proves who reserved, and for which issue. It does **not** prove that the reported amount is true: the agent's machine still reports it.
- `npm run reconcile` compares reported totals with a usage export you download from the provider. It cannot check that both cover the same work.
- The hook and the gate are local files. Without them no cost arrives, and Done then waits for a person. That person's word is all there is.
- An agent that reports honestly and then keeps working in silence is not noticed.
- The signature shows that a record was changed outside Burnrate. It does not notice an older signed record put back.
- An admin attaches the validator to the Done transition, and can take it off.
- With the hook alone, cost arrives after each request, so an issue can go over before the stop.

Full list: [docs/TRUST.md](docs/TRUST.md).

## Docs

[Setup](docs/SETUP.md) · [Trust](docs/TRUST.md) · [Architecture](docs/ARCHITECTURE.md) · [Evidence](docs/EVIDENCE.md) · [Product tour](docs/TOUR.md) · [Judge guide](JUDGES.md) · [Privacy](PRIVACY.md) · [Support](SUPPORT.md)

## License

[MIT](LICENSE). Secret scan clean before every push; no credentials in the repo or its history.

## Use of AI tools

Burnrate+ was built with Claude Code (Opus, Sonnet and Haiku). It wrote and reviewed code, tests, documentation, the demo mirror and the video. The owner directed the work and made the product decisions. `docs/evidence/README.md` records what was checked and when.

<p align="center"><sub>Burnrate+ · Forge · Jira · rovo:mcp · The meter runs. A person decides.</sub></p>
