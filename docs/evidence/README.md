# Evidence index

Proof artifacts for Burnrate+, one row per claim. A row is only marked
**captured** when the artifact in this folder shows it; anything else is
**pending** and must not be cited as live proof. Local-harness recordings
are labelled as such — they run the production `src/` code, but they are
not a live Jira site.

## Captured

| Artifact | What it proves | Surface |
| --- | --- | --- |
| [`local-recording.json`](local-recording.json) | Real Claude Code sessions' OpenTelemetry spend landing on issue ledgers, budgets set through the real resolver, MCP reserve/request flows | Local harness (`scripts/local-harness.mjs`) — **not** Forge, **not** live Jira |

## Pending live proof (placeholders — not yet captured)

| # | Claim to prove | Artifact to add | Status |
| --- | --- | --- | --- |
| 1 | Real Claude Code spend lands on a live Jira issue panel | Screenshot/recording of the issue panel on the live site after an OTel session, with issue key and amounts visible | Pending |
| 2 | MCP tools work against the live Forge endpoint (`get_budget`, `reserve_budget`, `request_increase`) | Terminal transcript of `claude mcp add` + tool calls against the deployed endpoint | Pending |
| 3 | The PreToolUse hook denies a tool call while the live issue is over budget | Transcript of a live session hitting the deny message, plus the issue panel showing the over-budget verdict | Pending |
| 4 | Jira refuses the Done transition over budget (workflow validator) | Screenshot/recording of the transition error on the live site | Pending |
| 5 | A human approves (or partially approves) an increase in the panel and the budget moves | Before/after panel screenshots with the approval queue entry | Pending |
| 6 | Dashboard rollup across issues/projects on the live site | Dashboard screenshot with at least two issues and a project cap | Pending |

## How to add an artifact

1. Put the file in this folder (screenshot, recording, or transcript).
2. Move its row to **Captured** with the date, the site, the issue key,
   and who verified it. Never backdate or relabel a local recording as live.
3. If a capture contradicts a claim in the README, fix the claim — do not
   quietly drop the row.
