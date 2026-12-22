# A real agent on a real task: reserve, stop, ask, approve, finish (2026-12-22)

**Where:** Burnrate's production code on the **local harness**, which stands in for Jira. This is not a Forge install.

**Raw capture:** [`coding-session.json`](coding-session.json): every ledger event, tool call and answer.

| Real | Stand-in or scripted |
|---|---|
| Claude Code (haiku), its work and its own cost | Jira: titles, permissions and status |
| The setup command and the hook, downloaded from the public site | The budget tools ran over the backup endpoint, not Atlassian MCP |
| Panel, ledger, hook and budget tools: production code | The clicks: a browser script pressed the real panel buttons |

The task was a small invoice project with one bug in each of three files and a test for each.

## The run in the video

| Time (UTC) | What happened | On the ledger |
|---|---|---|
| 09:17:46 | A person's budget: $0.0035, typed into the panel | $0 |
| 09:18:17 | The agent reserves $0.002 before it works | $0.0013 |
| 09:18:26 | It fixes `round.js`; that test passes | $0.0021 |
| 09:18:35 | **Its edit to `tax.js` is denied**, then its next command. Both stops are on the ticket | $0.0036 of $0.0035 |
| 09:18:38 | It asks for +$0.01 and says what is left to do | $0.0036 |
| 09:18:52 | **Approve +$0.01**, one click. New limit $0.0135 | $0.0060 |
| 09:19:04 | The same session reserves again and carries on | $0.0060 |
| 09:19:12 | `tax.js` and `total.js` are fixed, 3 of 3 tests pass | $0.0078 |
| 09:19:15 | Last cost report | $0.0088 |

- **The ledger equals Claude Code's own total: $0.00881633.**
- It halted at $0.0060, 1.73 times its limit. The cost of taking the denial and asking arrived after the stop.
- 7 of its 14 requests were fully covered by money it had reserved.

## The other runs

Three more were recorded the same morning.

- **$0.05 budget:** never reached the limit. All three bugs fixed. The ledger equalled Claude Code's total, $0.0058128.
- **$0.0045 budget:** at 80% the hook told the agent to finish and ask. It finished `tax.js`, asked for more and stopped **with no denial**. It ended at $0.0072, 1.61 times the limit, equal to Claude Code's total. This run is in the capture too.
- **No budget:** a fault in our recording script kept the budget click from landing, so the ticket had no budget. The hook denied the first call, as it should. No work was done.

## What this does not show

Live Jira, a Forge install, an Atlassian MCP sign-in or a human hand on the button. See [`FOUNDATION-LIVE.md`](FOUNDATION-LIVE.md) and [`ROVO-OAUTH-LIVE.md`](ROVO-OAUTH-LIVE.md).
