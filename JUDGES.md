# Burnrate+ for judges

**A Jira issue gets an AI budget. Over it, the coding agent is stopped before its next tool call, Done is refused, and only a person can approve more.**

Category: **Apps for Software Teams**. Bonus: **Best app with Atlassian MCP**, through the Forge `rovo:mcp` module.

## Pick a way in

| You have | Do this | You see |
|---|---|---|
| A browser, 1 minute | [Play the demo mirror](https://burnrate-mirror.vercel.app). The stop plays by itself, then press the black key | The agent denied, Done refused, your approval, then Done. The app's own screens, rules and hook on sample data, with a scripted agent. Not live Jira |
| A Jira site, 2 minutes | [Install Burnrate+](https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira), open any issue, find the Burnrate panel, click **Load sample** | $2.37 of $2.00 refused three times, then allowed after you approve |
| Claude Code and that Jira site, 5 minutes | Dashboard, **Setup** tab: generate the secret, paste the command into a project folder | Your own agent's cost on the ticket, and its next tool call denied once the ticket is over. We have run this on the development install and locally, not yet on production ([table below](#what-ran-live-and-where)) |
| Nothing but this page | [Read a recorded run](docs/evidence/JUDGE-RUN.md) of `npm run judge`. With the repository you can run it: no install, no Atlassian account | The same path through the production handlers, PASS or REFUSED per step |

App ID: `bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`. Jira only, on purpose: one product, one install.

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

The checks are dry runs of the real rules on a copy of the ledger. For Jira itself to refuse Done, attach the validator once: Project settings, Workflows, edit, the transition into Done, Rules, Validators, **Burnrate budget validator**, Publish.

## With your own agent

1. **Setup** tab, step 1: a site admin clicks **Generate install secret**.
2. Step 2: type your issue key, copy the command, run it in a project folder. It downloads two readable files, asks for the secret, and ends with `WOULD RUN` or `WOULD BE DENIED` for the next tool call on that issue.
3. In the issue's Burnrate panel, set a small budget, for example $0.05.
4. `source .claude/burnrate.env && claude`, then give it work. Its cost appears on the ticket within seconds of each request. From 80% it is told to finish and ask; at 100% its next tool call is denied.

**The Atlassian MCP tools** need one more switch, once per install: Atlassian Administration, Apps, Sites, your site, Connected apps, Burnrate+, Details, **Enable tools**. Then `/mcp` in Claude Code and sign in. You get `get-budget`, `reserve-budget`, `release-budget`, `request-increase` and `spend-report`. There is no approve tool. Ask for: "get-budget on the issue, reserve 0.50 USD, then reserve 5 USD." The second one is refused.

## What ran live, and where

Two installs, never mixed. Production is what you install.

| | Production install | Development install |
|---|---|---|
| Jira refuses Done over budget | **Yes**, 22 December, sample data ([capture](docs/evidence/PRODUCTION-DEPLOY.md)) | **Yes**, 21 and 22 December |
| JQL on the budget, for example `burnrateVerdict = "over"` | **Yes**, 22 December | **Yes** |
| A whole Claude Code session stopped, approved and finished | Not yet: no install secret there | **Yes**, 22 December ([capture](docs/evidence/FOUNDATION-LIVE.md)). Three sessions: one wound down at the 80% note, two were denied at the limit, two were approved and finished. The person who approved was scripted |
| The agent's cost on the ticket | Not yet, same reason | **Yes**, equal to Claude Code's own total to 8 decimals |
| `rovo:mcp` tools over OAuth, one reservation refused | Not yet: **Enable tools** is not confirmed there | **Yes**, 21 December ([capture](docs/evidence/ROVO-OAUTH-LIVE.md)) |
| Approve in full, in part, reject; own request refused | Not yet clicked | **Yes**, 22 December, scripted people |
| Project cap, also when the cap cannot be read | Not tried | **Yes**, 22 December |
| Rovo agent | In the manifest, never exercised | Same |

Production is v2.23.0, deployed 22 December 2026. The sessions in the right-hand column ran on development version 2.7.0. Local: `npm test` 198/198, `npm run judge` 16/16.

**The whole chain in one run**, on the local harness with the app's production code: a real Claude Code agent got a 14-file refactor and a $0.40 budget, and was asked for one file per step. It reserved, was told to wrap up at 80%, asked for more, was refused Done, was approved by a scripted click in the panel, and finished with every test passing. On a $0.35 budget its next command was denied. The ledger equals Claude Code's own total each time ([five runs](docs/evidence/BILLING-SESSION.md), and the video). What no run has joined yet is that chain with the reservation going through Atlassian MCP.

The production refusal is on sample data with the sample's $2.00 budget. Until v2.20.0 that ticket carried a $5.00 budget from an early script, which nobody had set.

## Judge FAQ

**Does it stop the agent, or only warn?** It stops it. At 100% the hook denies every tool call except the four Burnrate tools that cannot spend, and loading those four. From 80% it warns and denies subagents.

**So can an issue never go over budget?** It can. Cost arrives after each request, and the hook acts between tool calls. On budgets of $0.20 to $0.40 the same refactor ended $0.03 to $0.13 over. In two of those four runs the agent finished the job in a few large requests before the hook could see the cost, so nothing stopped it. Done was still refused. On budgets under one cent, sessions ended at 1.2× to 3.05× their limit. A budget smaller than one or two big requests is not a stop for that work.

**What if a developer deletes the hook?** The stop is gone. Reported spend still lands, is flagged when it was not reserved, and Done is still refused over budget.

**Can the agent approve its own increase?** No tool lets it, and an editor cannot approve their own request. An admin can approve their own, for one-person sites, and the receipt says so.

**Is the spend figure trustworthy?** It is Claude Code's own cost report, sent with an install secret. The secret proves who holds it, not that the number is true.

**How big is the problem?** Anthropic puts the average for Claude Code at about $13 per developer per active day, and under $30 for 90% of users ([Manage costs](https://code.claude.com/docs/en/costs), read 22 December 2026). Burnrate does not claim to lower that. It shows which ticket spent it and lets a person say stop.

**Why not a cap at the AI provider, or an LLM gateway?** Those caps are per key, team or month. They cannot say which ticket spent the money, stop only that ticket's agent, or ask the person who owns the work.

**Why not `claude --max-budget-usd`?** It caps one run in print mode, and whoever starts the run picks the number. It is gone when the run ends. Burnrate's budget belongs to the ticket: it adds up every session, a different person raises it, and Jira refuses Done while it is over.

**Does the money in your runs look like real work?** The refactor cost $0.33 to $0.55 a run with Claude Opus, on budgets of $0.20 to $1.00. The earlier runs on Forge used budgets under one cent, to reach the limit quickly.

**What does it save?** Unknown. We have not measured it and claim nothing.

**Why no Rovo agent or Teamwork Graph claim?** The Rovo agent ships in the manifest but has not been exercised live. Teamwork Graph is not used.

## Criteria

| Criterion | Where to look |
|---|---|
| Technological implementation | Live table above. Rules in one pure file, `src/budget.js`; hook, Done validator, MCP tools and panel all use it. 96 captured checks in [`docs/evidence`](docs/evidence/README.md) |
| Design | The [mirror](https://burnrate-mirror.vercel.app) and the panel: one meter everywhere for spent, held and limit. One paste connects an agent |
| Potential impact | Anyone who runs coding agents on tickets. The panel prices the smallest approval that unblocks the work, and the dashboard shows cost per Done issue. No savings figure is claimed |
| Innovation | The ticket's budget is enforced at three points on measured cost: before work, before the next tool call, and at Done. The agent can ask but has no way to approve |
| Presentation | This page, the mirror, the video |

## Reproduce locally

1. `npm run judge`: reserve, measure, hook deny, approve, Done, through the production handlers. Jira and storage are labelled stand-ins.
2. `npm test`: the rules, captured Claude Code payloads, and a rogue agent whose four break-out attempts are refused.
3. `npm run replay`: the recorded session, request by request, and how far past its budget it stopped.

This does not replace the live proofs above.
