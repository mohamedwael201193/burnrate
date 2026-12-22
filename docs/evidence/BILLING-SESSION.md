# The same refactor on five budgets, $0.20 to $1.00 (2026-12-22)

**Where:** Burnrate's production code on the **local harness**, which stands in for Jira. This is not a Forge install.

**Raw capture:** [`billing-session.json`](billing-session.json): every ledger event, tool call and answer, and the Done check. File contents are shortened.

| Real | Stand-in or scripted |
|---|---|
| Claude Code (Opus), its work and its own cost | Jira: titles, permissions and status |
| The setup command and the hook, downloaded from the public site | The budget tools ran over the backup endpoint, not Atlassian MCP |
| Panel, ledger, hook, budget tools and Done check: production code | The clicks: a browser script pressed the real panel buttons |

The task: move a 14-file billing module from float euros to integer cents, until its tests pass. The agent was told to reserve budget before it starts. It chose every amount and wrote every reason itself. Between runs the project's notes changed by a line or two, about how to read the test output.

## What happened

| Run | Budget | What the agent did | Spent when it stopped | Over the limit by | Done |
|---|---|---|---|---|---|
| 1 | $1.00 | Reserved $0.80, finished, all tests pass, released the $0.39 it had not used | $0.5201 | — | Allowed |
| 2 | $0.35 | Rewrote all 14 files. **Its test command was denied** at $0.3596. It asked for +$0.15 | $0.4579 | $0.108 | Refused |
| 3 | $0.20 | **Finished before anything could stop it:** seven requests, one of them $0.16. All tests pass | $0.3285 | $0.129 | Refused |
| 4 | $0.35 | **The same:** eight requests, all tests pass | $0.4047 | $0.055 | Refused |
| 5 | $0.40 | Went file by file. At 80% it was told to wrap up, finished its step and asked for +$0.15 with 12 of 14 files done | $0.4256 | $0.026 | Refused |

- **In all five runs the ledger equals Claude Code's own total**, to the last digit.
- **No tool call that does work ran once the ledger showed the ticket over its limit.**
- **The hook cannot stop what it has not seen.** In runs 3 and 4 the agent wrote everything in a few large requests, and its last command had started before their cost arrived. A budget smaller than one or two big requests is not a stop for that work. Done was still refused each time.

## Run 5, the one in the video

| Time (UTC) | What happened | On the ledger |
|---|---|---|
| 10:30:36 | A person's budget: $0.40 | $0 |
| 10:31:11 | The agent asks to hold $0.35 and is refused, because $0.05 is already spent. It holds $0.30 | $0.0521 |
| 10:31 to 10:32 | One file at a time, each with its own test | $0.10 to $0.33 |
| 10:32:14 | 80%: the hook tells it to finish the step and start nothing new | $0.3285 |
| 10:32:26 | It asks: "12 of 14 files in MIGRATION.md are migrated and each passes its own test" | $0.3514 |
| 10:32:32 | Its last requests land. The Done check refuses | $0.4256 |
| 10:32:45 | **Approve +$0.15**, one click. New limit $0.55 | $0.4256 |
| 10:33:16 | The same session has finished the last two files, 21 of 21 tests pass, and it releases the $0.02 it did not use | $0.5047 |
| 10:33:21 | Last cost report: $0.5469. The Done check allows | $0.5469 of $0.55 |

For this run we asked for one file per step, "so it can be reviewed". That is why it shows the ledger moving, and why it was caught in time.

## What run 2 changed

The agent asked for $0.15. By the time a person approved, $0.098 of that had already gone on requests that were on their way. It resumed with $0.04, ran the tests, could not confirm the result, and ended at $0.5337 of $0.50 with Done refused again. A stopped agent is now told that its last requests are still being billed and to ask for enough to cover them.

## What this does not show

Live Jira, a Forge install, an Atlassian MCP sign-in or a human hand on the button. It is five runs of one task, so it is no estimate of what your tickets will cost, and it is not a saving. See [`FOUNDATION-LIVE.md`](FOUNDATION-LIVE.md) and [`PRODUCTION-DEPLOY.md`](PRODUCTION-DEPLOY.md).
