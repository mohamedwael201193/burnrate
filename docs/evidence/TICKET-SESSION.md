# Reservation first, then work: two real Claude Code sessions, local

**22 December 2026, 22:42 UTC. Local harness, not Forge and not Jira.** Claude Code 2.1.356 with a Haiku model, the hook and settings that `hooks/burnrate-setup.mjs` writes, and the app's own handlers on this machine with spend tickets required. The Atlassian MCP server was a local stand-in (`/atlassian` in `scripts/local-harness.mjs`) that runs the same reserve code. The person was a scripted call. BURN-9 is a harness issue with a $2.00 budget.

| # | Session | What happened | On the ledger |
|---|---|---|---|
| 1 | Atlassian MCP server not connected, told to run `echo one` | The hook refused the call: a reservation through the Atlassian MCP server is needed first. The command did not run | The session's own $0.00259539 is held (`TICKET_MISSING`), not counted as spend |
| 2 | Server connected, same command | Refused, then `reserve-budget` for $0.50 with an idempotency key, then the same command ran | One reservation (`res-1`). The hook redeemed its ticket. $0.00208904 reported before the ticket was adopted, $0.00166450 followed: $0.00375354 spent, all against `res-1` |
| 3 | The Done rule | Refused: "An agent reported $0.0026 here without a valid ticket. A person must confirm." | |
| 4 | A scripted person confirmed the cost | The Done rule passed | `conf-1` |

Also measured: the hook's `session_id` and the `session.id` in Claude Code's telemetry are the same value. The ticket relies on that, and the Claude Code hooks page does not state it.

**An earlier run the same minute** made two reservations for one call. The fault was in the harness stand-in, which ran the tool twice, not in the app. It is fixed and `test/local-harness.test.js` covers it.

**What this does not show.** Nothing here ran on Forge, in Jira or through Atlassian's own MCP gateway. Whether Claude Code receives the ticket unchanged through that gateway has not been tried.
