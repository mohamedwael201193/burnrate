# One command connects a project folder (2026-12-22)

**Where:** the local harness, `scripts/local-harness.mjs`. Production ledger, ingest, MCP and hook code; Jira is faked. Not Forge. The agent is real: Claude Code 2.1.353 with haiku.

A new folder was connected with `hooks/burnrate-setup.mjs` and nothing else. The agent was asked to read six files, one call at a time.

| Run | Budget | What happened | On the ledger | Claude Code's own total |
|---|---|---|---|---|
| 1 | $0.005 | **Failed, and changed the design.** The first version wrote cost reporting into `.claude/settings.local.json`. No cost arrived | $0 | $0.00514556 |
| 2 | $0.004 | Finished all six files. Its last request passed the budget, and the check then said `WOULD BE DENIED` | $0.00494441 | $0.00494441 |
| 3 | $0.003 | Read four of six files, got the wind-down note and stopped by itself, at 1.21 times the budget | $0.00361752 | $0.00361752 |
| 4 | none read | The hook started without the env file: `deny`, "BURNRATE_MCP_URL is not set" | nothing spent | no session |

**Why run 1 failed.** Claude Code [ignores telemetry settings that come from a project folder](https://code.claude.com/docs/en/monitoring-usage), so that a repository cannot turn reporting on by itself. That is a good rule, and the setup now follows it: it writes `.claude/burnrate.env`, and a person sources it. Run 4 is the safety net. A session without that file cannot spend unseen, because the hook has no budget to read and denies.

`test/setup.test.js` covers the script itself.
