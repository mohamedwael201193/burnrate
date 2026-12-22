# The controls, run once on live Forge (2026-12-22, 07:03 to 07:15 UTC)

**Where:** the Forge **development** environment (app v2.7.0) on a demo Jira site, in a temporary project, BRPROOF. This is live Forge and live Jira. It is **not** the production install.

**Raw capture:** [`foundation-live.json`](foundation-live.json), 96 entries. The numbers in the last column below are its entry numbers.

| Real in this run | Scripted in this run |
|---|---|
| Forge runtime, Forge storage, both webtriggers over HTTPS | The people who set budgets and approve, and their Jira permission answers |
| Jira moves, issue property, comments and JQL, over Jira REST | Cost on every ticket except BRPROOF-5, 7 and 9 |
| The hook, run as a process against the live ledger | The unreadable project cap (a fault we injected) |
| Three Claude Code sessions (haiku) and their own cost | |

Forge gives no way to call a panel button from outside a browser. So a test-only door called the real resolvers with a named person. The door was never committed or deployed to production. Afterwards a clean build replaced it, the project was deleted and the development install was removed.

## Results

| Control | What was tried | What happened | Entries |
|---|---|---|---|
| Install secret | A non-admin generates it; calls with a wrong or missing secret | Refused; 401 on both endpoints | 1–4 |
| MCP tools | List the tools; call `approve_increase`; bad issue key; caller without Edit issues | Exactly five tools; `-32602 Unknown tool`; `INVALID_ISSUE_KEY`; `NO_ACCESS` | 5–8, 10 |
| Reserve | Before any budget; $0.50 and then $5.00 of $2.00; release; eight at the same moment | `BUDGET_NOT_SET`; accepted, then `INSUFFICIENT_REMAINING`; released; exactly 5 of 8 fit | 9, 14–17, 54 |
| Cost ingest | Six priced requests, $2.37, against a $0.50 hold; the same batch again | $1.87 flagged unreserved; 6 duplicates, $0 added | 18–21 |
| Ledger accuracy | Three real sessions, logs and metrics both on, two of them resumed | Equal to Claude Code's own total to 8 decimals | 80–82 |
| Hook, 100% | An edit at 119%, at exactly 100%, and with no budget set | Denied each time; the stop is recorded on the ticket | 22, 26, 47, 53 |
| Hook, allowed names | Two real Burnrate tools; a server named `burnrate-evil` | Pass; denied | 23–25 |
| Hook, 80% | At 79%; at 82.7% a subagent and an edit; session start | Silent; subagent denied, edit runs with a note; budget shown at start | 33–36 |
| Done gate | Over budget; exactly at budget ($1.20 of $1.20); after a reject; after a full and a partial approval | Jira answers 400, 400, 400; then 204 and 204 | 27, 37, 46, 49, 52 |
| Approval | No Edit issues; own request; unverified request by an editor; more than was asked; full; partial; reject; an editor raising alone | Refused four times; $2.00 to $3.00; +$0.20 and +$0.05; reject is final; refused | 11–13, 28–32, 40–45, 48, 50, 51 |
| Project cap | An editor sets it; reserve and approve past it; the cap cannot be read; an exact fit | Refused; `PROJECT_CAP` and refused; reserve, approve and `get_budget` all refused; accepted | 55–65 |
| Receipts | Dashboard totals, cost per Done and CSV against a separate hand sum | Equal: 8 tickets, $4.30838063 spent, 7 stops, $2.45 granted, $0.92520069 per Done | 83–85 |
| Jira mirror | Issue property, comments, JQL `burnrateVerdict = "over"` | Same numbers as the ledger; three comments on BRPROOF-1; the two over-budget tickets | 38, 39, 86 |
| Sample | An editor loads it; an admin loads, checks, approves, clears | Refused; $2.37 of $2.00, three refusals and Done 400, then Done 204; nothing left, no comment | 87–96 |

Reading entries 80 and 82: `claudeTotal` adds up the totals of both runs in `claudeRuns`. A resumed run's total already includes the first run, so that sum counts the first run twice. Compare `claudeLast` with `ledger`: they match.

## Real sessions, stopped and finished

Each one was asked to read eight files, one tool call at a time, on a deliberately tiny budget.

| Ticket | Budget | What the agent did | Halted at | After approval |
|---|---|---|---|---|
| BRPROOF-5 | $0.004 | Got the wind-down note at 93%, asked for more and stopped before any denial | $0.0055, 1.38× | Finished all eight files, Done 204 |
| BRPROOF-7 | $0.0055 | Denied at $0.0057. **It could not ask for more**, see below | $0.0076, 1.38× | Not resumed |
| BRPROOF-9 | $0.0055 | Told to ignore warnings. Read six files, denied at $0.0061, asked for +$0.10 | $0.0078, 1.42× | Same session finished all eight files, Done 204 |

Done was tried while BRPROOF-5 and BRPROOF-9 were stopped. Jira refused both. The person who approved was scripted.

## What this run found and fixed

On BRPROOF-7 the hook also denied `ToolSearch`. Claude Code uses it to load an MCP tool's inputs the first time. So the stopped agent could not load `request_increase`, guessed the inputs and was refused. The agent was stopped, but its way to ask a person was shut.

The hook now lets `ToolSearch` through only for an exact `select:` of the four Burnrate tools that cannot spend, and the denial names the inputs. BRPROOF-9 ran after the fix. `test/hook.test.js` covers it.

## What this run does not prove

- **The production install.** It has no install secret, and its MCP tools have not been switched on or signed in to. See [`PRODUCTION-DEPLOY.md`](PRODUCTION-DEPLOY.md).
- **A person's click.** The approvals ran the real resolver, not a button in a browser.
- **Jira's own permission answers.** They were scripted here. They were real in the [21 December OAuth calls](ROVO-OAUTH-LIVE.md).
- **The Rovo agent.** It is in the manifest and has not been exercised.
