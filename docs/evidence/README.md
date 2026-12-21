# Evidence index

Proof artifacts for Burnrate+, one row per claim. A row is only marked
**captured** when the artifact named shows it; anything else is **pending**
and must not be cited as live proof. Local-harness recordings are labelled
as such — they run the production `src/` code, but they are not a live Jira
site. The live site is burnrate.atlassian.net running the **development**
environment; a production-environment deploy is still pending.

## Captured live (burnrate.atlassian.net, 2026-12-21)

| Claim | Artifact | What it shows, exactly |
| --- | --- | --- |
| `rovo:mcp` OAuth call works end to end | [`.build/ROVO-OAUTH-LIVE.md`](../../.build/ROVO-OAUTH-LIVE.md) | 2026-12-21T22:28Z: token exchange, MCP initialize and tools/list all 200; get-budget on BURN-1 ($5.00 budget, $0.00449301 spent), reserve $0.50 (`res-2`), reserve $5.00 refused, request-increase $0.25 (`inc-1`, requester identity unverified so a project admin must approve), release $0.50. Tool names carried the `_development` environment suffix. No token or code recorded. |
| PreToolUse hook denies while over budget | [`.build/HOOK-DENY-LIVE.md`](../../.build/HOOK-DENY-LIVE.md) | 2026-12-21T20:33:20Z: BURN-1 budget cut to $0.001 in the panel, spent $0.00449301, a hand-run PreToolUse Bash payload returned `permissionDecision: deny`. This is the hook answering a real payload against the live ledger — not yet a live Claude Code session stopped mid-work. |
| Fallback MCP endpoint + real OTel spend on BURN-1 | [`.build/LIVE-PROOF.md`](../../.build/LIVE-PROOF.md) §1 | Live fallback MCP `initialize`/`tools/list` (exactly 5 tools, no approve tool), `get_budget` and `spend_report` with exact numbers: spent $0.00449301 from two real Claude Code haiku sessions, reservation `res-1`, budget cut to $0.001 and human raise back to $5 recorded as events. §§2–3 of that file are superseded by the two rows above. |
| Done refused over budget, human raise, Done passes | [`.build/LIVE-PROOF.md`](../../.build/LIVE-PROOF.md) §1 (events) + README/JUDGES status | Verified live in Jira 2026-12-21: budget cut to $0.001, Done refused with the Burnrate message, human raised the budget, Done passed. The budget cut/raise events are in the captured `spend_report`; there is no screenshot of the refusal itself yet. |
| Panel budget set/raise by a human | [`.build/HOOK-DENY-LIVE.md`](../../.build/HOOK-DENY-LIVE.md), [`.build/LIVE-PROOF.md`](../../.build/LIVE-PROOF.md) §1 | The $0.001 cut and the raise back to $5 were done in the live issue panel. |

## Captured locally (not Forge, not live Jira)

| Artifact | What it proves | Surface |
| --- | --- | --- |
| [`local-recording.json`](local-recording.json) | Real Claude Code sessions' OpenTelemetry spend landing on issue ledgers, budgets set through the real resolver, MCP reserve/request flows | Local harness (`scripts/local-harness.mjs`) — **not** Forge, **not** live Jira |
| `npm test` (112/112) | Ledger accounting, dedupe, eviction, exact-budget and unconfigured-issue rules, hook decisions, validator, permission gates | Local, no Atlassian account |

## Pending live proof (not yet captured — do not cite as live)

| # | Claim to prove | Artifact to add | Status |
| --- | --- | --- | --- |
| 1 | Dashboard rollup across issues/projects on the live site | Dashboard screenshots per [`docs/DASHBOARD-LIVE-PROOF.md`](../DASHBOARD-LIVE-PROOF.md) | Pending — dashboard screens in `.build/screens/` are local-harness |
| 2 | A human approves (or partially approves) an increase request in the live panel and the budget moves | Before/after panel screenshots with the approval queue entry | Pending — panel set/raise is captured above; the approve-request click is tested locally only. The seeded sample request is unverified, so the approver must be a project admin |
| 3 | A live Claude Code session stopped mid-work by the hook | Transcript of a real session hitting the deny | Pending — hook deny above is a hand-run payload |
| 4 | JQL search on the `burnrate` issue property | Query + result screenshot | Pending — no query has run |
| 5 | Production-environment deploy of current HEAD + production install link | Deploy record + re-verification of hook/validator/MCP on production | Pending — live proofs above are the development environment |
| 6 | Demo video uploaded | YouTube link | Pending — the built cut predates the hook/OAuth proofs and must be recut (see [`docs/VIDEO-SCRIPT.md`](../VIDEO-SCRIPT.md)) |

## How to add an artifact

1. Put the file in this folder (screenshot, recording, or transcript), or
   link the `.build/*-LIVE.md` capture that already holds it.
2. Move its row to **Captured** with the date, the site, the issue key,
   and who verified it. Never backdate or relabel a local recording as live.
3. If a capture contradicts a claim in the README, fix the claim — do not
   quietly drop the row.
