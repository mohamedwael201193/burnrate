# v4 on live Forge and Jira (2026-12-23)

A temporary project on burnrate.atlassian.net, the development install, 09:39 to 09:46 UTC. Every call and answer is in [`v4-live.json`](v4-live.json), 37 entries.

| What was tried | Answer | Entry |
|---|---|---|
| A ticket no agent touched, moved to Done with the gate attached | 204. People's own work closes with no extra step | #4 |
| A call without the agent secret, and with a wrong one | 401 | #6, #7 |
| The secret of one project used on another: read a budget, send cost, record a stop | `PROJECT_NOT_ALLOWED` each time | #8 to #10 |
| Reserve $5.00 of the $1.50 left | Refused, `INSUFFICIENT_REMAINING`, with what to do next as data | #13 |
| Reserve, redeem the ticket, report $0.20, move to Done | 204 | #12 to #18 |
| An agent reserved and reported nothing, moved to Done | 400, `An agent reserved budget here, but no cost was reported.` | #19 |
| An editor who is no admin confirms $0 | Refused: needs a project admin | #23 |
| The account the agent worked under confirms $0, as project admin | Refused: another project admin must | #24 |
| Another project admin confirms $0, moved to Done | 204 | #25, #26 |
| Only the history in the stored record is changed behind the app's back | 400, `does not match its signature`. An editor cannot confirm it away | #27, #28 |
| The workflow condition's expression, evaluated by Jira | `true` on the ticket Done lets through, `false` on the one it refuses | #17, #22 |
| The badge for the issue's right-hand column | `$0.20 of $2.00`, `Needs a person`, `Under-reported` | #16, #21, #32 |
| The weekly account-ID report to Atlassian | Accepted | #29 |
| Guided demo: refuse, count, move, remove | Jira 400, then 204, then the ticket is gone | #30 to #36 |

**Found by this run and fixed:** the first weekly report was rejected by Atlassian, because one stored entry without a date sent none. It is now sent with the date of the run, and `test/privacy-storage.test.js` covers it.

**Real:** the Forge runtime, storage and webtriggers; the Jira project, workflow and tickets; every answer to a transition; the expression's evaluation; Atlassian's answer to the report.

**Scripted:** the people, their permissions, and the amounts. Panel, dashboard and agent functions were called through a temporary password-protected webtrigger that is in no committed version, as the app and not as a signed-in person. No model ran.

**Not shown here:** the badge on Jira's own screen (this is the answer the app gives Jira), the condition attached to a workflow, a click by a person, an agent signed in over Atlassian MCP.

## Production install, v4.0.0

Deployed at 09:53 UTC and read at 09:54 UTC on 23 December 2026, over the webtriggers, Jira's REST API and the public site. No ticket was moved.

| What was read | Answer |
|---|---|
| Cost and budget webtriggers, no secret and a made-up one | 401 each |
| `https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c` without signing in | 401 |
| JQL `burnrateStatus = "over-budget"` | BURN-1, SAMPLE data |
| The workflow condition's expression on BURN-1, evaluated by Jira | `false`: Done would be hidden |
| The four files Setup downloads from the public site | Byte for byte the files in this repository |

The refusals in the first table have not been repeated on production.
