# Burnrate+ for judges

**A Jira issue gets an AI budget. Through the optional gate, a model request the issue cannot pay for is not sent. Done is refused over the limit, or when the provider billed more than the agent reported, and only a person can approve more.**

Production runs v4.1.0, deployed from this repository on 23 December 2026. What you install is what you read here.

Category: **Apps for Software Teams**. Bonus: **Best app with Atlassian MCP**, through the Forge `rovo:mcp` module.

## Pick a way in

| You have | Do this | You see |
|---|---|---|
| A Jira site and no terminal | [Follow the no-terminal script](docs/JUDGE-NO-TERMINAL.md) | It says which steps are verified in code only |
| One click | [Open the demo](https://burnrate-james32135s-projects.vercel.app/demo/#demo) | An agent said $0.01, the provider billed $4.50, Done is refused. Count the $4.49 and it moves. Sample data; the page stands in for Jira. In Jira: Apps, Burnrate+, **Run the demo**, and the refusal is Jira's own |
| A browser, 1 minute | [Play the demo mirror](https://burnrate-james32135s-projects.vercel.app/demo/). The stop plays by itself, then press the black key | The agent denied, Done refused, your approval, then Done. The app's own screens, rules and hook on sample data, with a scripted agent. Not live Jira |
| A Jira site, 2 minutes | [Install Burnrate+](https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira), open any issue, find the Burnrate panel, click **Load sample** | $2.37 of $2.00 refused three times, then allowed after you approve |
| Claude Code and that Jira site, 5 minutes | Dashboard, **Setup** tab: make the agent secret, paste the command into a project folder | Your own agent's cost on the ticket, and its next tool call denied once the ticket is over. We have run this on the development install and locally, not yet with a Claude Code session on production ([table below](#what-ran-live-and-where)) |
| 20 seconds | [See a request held](https://burnrate-james32135s-projects.vercel.app/#held) | One recorded run, bar by bar: the next request did not fit the budget and waited, the approval came, that same request went on, all tests passed. Real agent, local stand-in for Jira, scripted approval |
| Nothing but this page | [Read a recorded run](docs/evidence/JUDGE-RUN.md) of `npm run judge`. With the repository you can run it: no install, no Atlassian account | The same path through the production handlers, PASS or REFUSED per step |

App ID: `bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`. The installed app is for Jira. Confluence is optional and adds one macro.

## In Jira: the sample, step by step

Installing needs a site admin. Loading the sample and approving needs an admin of the site or the project. No terminal, no secret, no workflow edit.

| Do | Expect |
|---|---|
| Install, open any issue, open the **Burnrate** panel, click **Load sample** | $2.37 of $2.00 spent, badged SAMPLE, an agent asking for +$1.00 |
| Look at the three checks. They run by themselves | The agent stop, a $0.50 reservation and Done: all three refused, in the exact words the agent and Jira get |
| Click **Approve +$1.00** | Budget $3.00, and a receipt with your account on it |
| Look at the checks again | All three allowed; $0.13 would be left after the reservation |
| Click **Clear sample** | The issue is as it was before. Nothing was posted on it |

**Approve cheapest +$0.38** is the smallest amount that opens Done. After it, Done is allowed and the $0.50 reservation still is not, because only $0.01 is free.

The checks are dry runs of the real rules on a copy of the ledger. For Jira itself to refuse Done, press **Attach the gate to Done** in Apps, Burnrate+, Setup, step 5. It needs a Jira admin. The guided demo on Overview does that for you, and undoes it.

## With your own agent

1. **Setup** tab, step 1: a site admin picks the project and clicks **Make a secret**. It opens that project only.
2. Step 2: type your issue key, copy the command, run it in a project folder. It downloads readable files and checks each against a SHA-256 before it runs or installs it. It asks for the secret, and ends with `WOULD RUN` or `WOULD BE DENIED` for the next tool call on that issue.
3. In the issue's Burnrate panel, set a small budget, for example $0.05.
4. `source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude`, then give it work. Each model request is priced before it is sent, and one the ticket cannot pay for waits for a person to approve more. The gate waits 300 s by default (`BURNRATE_GATE_WAIT`), then stops, and you continue with `--continue`. Its cost appears on the ticket within seconds. Plain `claude`, the line the Setup tab still shows, works too, with the hook alone: at 100% its next tool call is denied. With the hook the first tool call is refused until the agent reserves through the Atlassian MCP server, so enable the tools first ([setup](docs/SETUP.md#the-reservation-rule)).

**The Atlassian MCP tools** need one more switch, once per install: Atlassian Administration, Apps, Sites, your site, Connected apps, Burnrate+, Details, **Enable tools**. Then `/mcp` in Claude Code and sign in. You get `get-budget`, `reserve-budget`, `release-budget`, `request-increase`, `spend-report` and `reconcile-status`. There is no approve tool. Ask for: "get-budget on the issue, reserve 0.50 USD, then reserve 5 USD." The second one is refused.

## What ran live, and where

Two installs, never mixed. Production is what you install.

| | Production install | Development install |
|---|---|---|
| Jira refuses Done over budget | **Yes**, 22 December, sample data ([capture](docs/evidence/PRODUCTION-DEPLOY.md)) | **Yes**, 22 December ([capture](docs/evidence/foundation-live.json) #27, #32, #37; the approver was scripted) |
| JQL on the budget, for example `burnrateVerdict = "over"` | **Yes**, 22 December | **Yes** |
| A whole Claude Code session stopped, approved and finished | Not yet | **Yes**, 22 December ([capture](docs/evidence/FOUNDATION-LIVE.md)). Three sessions: one wound down at the 80% note, two were denied at the limit, two were approved and finished. The person who approved was scripted |
| The agent's cost on the ticket | Not yet | **Yes**, equal to Claude Code's own total to 8 decimals |
| `rovo:mcp` tools over OAuth | 22 December, our own script, not Claude Code; the endpoint points to production but the reply does not name the environment ([capture](docs/evidence/PRODUCTION-MCP.md)) | **Yes**, 21 December, one reservation refused ([capture](docs/evidence/ROVO-OAUTH-LIVE.md)) |
| Approve in full, in part, reject; own request refused | Not yet clicked | **Yes**, 22 December, scripted people |
| Project cap, also when the cap cannot be read | Not tried | **Yes**, 22 December |
| Gate: holds a request the ticket cannot pay for | Not run | Not run. Local harness only |
| **Cost below the provider's signed bill: Done refused** | Deployed. No provider key is set there, so it takes no receipt | **Yes**, 23 December, on v3: $0.01 against $4.50, also with the hooks deleted. Forged, changed and replayed receipts refused ([capture](docs/evidence/PROVIDER-LIVE.md); person and amounts scripted) |
| One secret per project; an editor or the agent's own account cannot confirm $0; a changed record refused; people's own tickets close freely | Deployed, v4.0.0 | **Yes**, 23 December, on v4 ([capture](docs/evidence/V4-LIVE.md); people and amounts scripted) |
| Workflow condition's expression | Deployed | **Yes**, evaluated by Jira on two tickets, before v4.1 closed it for issues with no status ([same capture](docs/evidence/V4-LIVE.md)); not yet attached to a workflow |
| Done refused without a spend receipt; new JQL fields | **Yes**, 23 December, on v3.1.0, sample tickets ([same capture](docs/evidence/PROVIDER-LIVE.md)) | **Yes**, 23 December |
| One-click demo; gate on, off, and off at uninstall | Deployed, not clicked yet | **Yes**, 23 December, called by script |
| Reservation rule in the hook | Earlier opt-in form, hand-fed payloads, 22 December ([capture](docs/evidence/PRODUCTION-MCP.md)) | On by default; [one local session](docs/evidence/TICKET-SESSION.md) |
| Gadget, badge, macro, Automation actions | Deployed, not opened yet | Tested locally |
| Rovo agent | In the manifest, never exercised | Same |

Production runs v4.1.0. The Claude Code sessions in the right-hand column ran on development version 2.7.0. Local: `npm test` 490/490, `npm run judge` 31/31, `npm run attacks` 59/59 blocked.

**The whole chain in one run**, on the local harness with the app's production code: a real Claude Code agent got a 14-file refactor and a $0.40 budget, and was asked for one file per step. It reserved, was told to wrap up at 80%, asked for more, was refused Done, was approved by a scripted click in the panel, and finished with every test passing. On a $0.35 budget its next command was denied. The ledger equals Claude Code's own total each time ([five runs](docs/evidence/BILLING-SESSION.md), and the video). **Then the same work through the gate:** at $0.3569 of $0.40 it held the next request, a scripted approval came, the same request went on by itself, and the agent finished with 21 of 21 tests passing ([seven runs](docs/evidence/GATE-SESSION.md), after the video). What no run has joined yet is that chain with the reservation going through Atlassian MCP.

The production refusal is on sample data with the sample's $2.00 budget. Until v2.20.0 that ticket carried a $5.00 budget from an early script, which nobody had set.

## Judge FAQ

**Does it stop the agent, or only warn?** It stops it, twice. The gate does not send a model request the ticket cannot pay for. At 100% the hook denies every tool call except the Burnrate tools that cannot spend, and loading those. From 80% it warns and denies subagents.

**So can an issue never go over budget?** With the hook alone it can, because cost arrives after each request. On budgets of $0.20 to $0.40 the same refactor ended $0.03 to $0.13 over, and on budgets under one cent at 1.2× to 3.05× the limit. So we built the gate, which checks *before* each request. In seven runs of the same refactor, on $0.20 to $0.40, none ended over. That is a local harness and one task, not a proof for every case; [what can still pass the gate](docs/evidence/GATE-SESSION.md#what-can-still-pass-it) is a short list.

**What if a developer deletes the hook, or starts Claude Code without the gate?** Then that stop is gone. Both are files on their machine. Over budget, Done is still refused. On a ticket with a budget, Done is also refused when nothing was reported, until a project admin who is not the agent's own account confirms what the work cost. With provider receipts, a person cannot wave it through at $0 either: Done stays shut until the billed amount is counted. All of that runs in Forge, not on the developer's machine. `npm run attacks` tries it 59 ways.

**And an agent that never touches Burnrate, on a ticket with no budget?** By default nobody notices, unless a provider receipt names the ticket. The default leaves people's own work alone. A site admin can switch the rule to **Every issue**, and then a project admin confirms 0 once on work no agent did.

**Does it have to reserve first?** Yes by default: without an Atlassian MCP reservation the first tool call is refused. A machine can set `BURNRATE_REQUIRE_RESERVATION=off`, unless the site requires tickets ([details](docs/SETUP.md#the-reservation-rule)).

**Can the agent approve its own increase?** No tool lets it, and an editor cannot approve their own request. An admin can approve their own, for one-person sites, and the receipt says so.

**Is the spend figure trustworthy?** Through the gate it is worked out from the usage in each API answer, and it equals Claude Code's own total to the last digit in every run. Without the gate it is Claude Code's own report. Both come from the developer's machine, sent with an agent secret. The secret proves who holds it, not that the number is true. So Burnrate does not have to trust it: your gateway or provider signs what it billed per ticket ([`connectors/provider-receipt.mjs`](connectors/provider-receipt.mjs)), Burnrate checks the signature and refuses Done when that is more than was reported. It cannot see work done on a private API key.

**How big is the problem?** Anthropic puts the average for Claude Code at about $13 per developer per active day, and under $30 for 90% of users ([Manage costs](https://code.claude.com/docs/en/costs), read 22 December 2026). Burnrate does not claim to lower that. It shows which ticket spent it and lets a person say stop.

**Why not a cap at the AI provider, or an LLM gateway?** Those caps are per key, team or month. Our gate is a gateway too, but its limit is the ticket's. They cannot say which ticket spent the money, stop only that ticket's agent, or ask the person who owns the work.

**Why not `claude --max-budget-usd`?** It caps one run in print mode, and whoever starts the run picks the number. It is gone when the run ends. Burnrate's budget belongs to the ticket: it adds up every session, a different person raises it, and Jira refuses Done while it is over.

**Does the money in your runs look like real work?** The refactor cost $0.33 to $0.55 a run with Claude Opus, on budgets of $0.20 to $1.00. The earlier runs on Forge used budgets under one cent, to reach the limit quickly.

**What does it save?** Unknown. We have not measured it and claim nothing.

**Why no Rovo agent or Teamwork Graph claim?** The Rovo agent ships in the manifest but has not been exercised live. Teamwork Graph is not used.

## Criteria

| Criterion | Where to look |
|---|---|
| Technological implementation | Live table above. Rules in one pure file, `src/budget.js`; hook, Done validator, MCP tools and panel all use it. Every stored record is signed and checked (`src/receipt.js`), and so is the provider's bill (`src/provider.js`). `npm test` 490/490, 96, 44 and 37 captured live entries in [`docs/evidence`](docs/evidence/README.md) |
| Design | The [mirror](https://burnrate-james32135s-projects.vercel.app/demo/) and the panel: one meter everywhere for spent, held and limit. One paste connects an agent |
| Potential impact | Anyone who runs coding agents on tickets. The panel prices the smallest approval that unblocks the work, and the dashboard shows cost per Done issue. No savings figure is claimed. Project cap, 80% alert and unreserved-spend flags are on the dashboard |
| Innovation | The ticket's budget is enforced at four points on measured cost: when work is reserved, before each model request (when started through the gate), before each tool call, and at Done. The agent can ask but has no way to approve. **An approval on the ticket releases the very request that was held,** so nobody restarts the agent. The gate waits 300 s by default (`BURNRATE_GATE_WAIT`), then stops, and you continue with `--continue` |
| Presentation | This page, the mirror, the video |

## Reproduce locally

1. `npm run judge`: reserve, measure, hook deny, approve, Done, then tickets, a missing receipt, an altered record, a secret used on the wrong project, Confirm spend and an under-reported cost, 31/31 steps, through this repository's handlers. Jira and storage are labelled stand-ins.
2. `npm test`: the rules, captured Claude Code payloads, and a rogue agent whose four break-out attempts are refused.
3. `npm run attacks`: 59 ways to reach Done without the cost being accounted for, against the functions Forge calls, with no hook present.
4. `npm run replay`: the recorded session, request by request, and how far past its budget it stopped.

This does not replace the live proofs above.
