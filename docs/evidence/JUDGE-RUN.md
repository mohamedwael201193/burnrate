# `npm run judge`, recorded (2026-12-22)

The whole path through the production handlers on one machine: no install, no Atlassian account. Jira and storage are labelled stand-ins and the money is the sample. This is the full output of one run. `npm test` fails if the README lines taken from it go stale.

```
Burnrate+ judge path (local, production handlers; KVS + Jira permissions are labelled stand-ins)
Forge app for Jira · rovo:mcp bonus only · no Teamwork Graph claim
Sample scenario: BURN-1, $2.00 budget, $2.37 measured spend, +$1.00 requested

PASS     human sets budget — panel resolver set BURN-1 budget to $2.00 (approver acct-human-approver)
PASS     reserve — agent reserved $0.50 via reserve-budget handler (res-1), $1.50 remaining
REFUSED  reserve above remainder — requested $5.00 but only $1.50 is unreserved. Do not spend; call request_increase and wait for a human to approve.
PASS     measure — OTLP ingest landed $2.37 spent of $2.00 (verdict over, reservation consumed: $0.00 still held)
PASS     measure retry dedupes — same request_id replayed, spent still $2.37 (no double count)
REFUSED  hook deny — PreToolUse hook answered permissionDecision: deny before the agent's next tool call
         hook said: Burnrate budget guard: BURN-1 is OVER budget — spent $2.37 of $2.00 (remaining -$0.37). This tool call is denied. Do not retry it: each retry costs another model request. This stop was recorded on BURN-1 (agent stopped before Bash). Call the Burnrate request-increase tool (fallback name: request_increase) with issueKey "BURN-1", amountUsd and reason to ask a human for a budget, then stop and wait: only a person can approve, in the Burnrate panel on the issue. get-budget, spend-report and release-budget stay available, and so is loading any of these four with ToolSearch "select:<full tool name>".
PASS     stop recorded on issue — panel/dashboard show: Agent stopped before Bash — $2.37 of $2.00 (recorded via burnrate/stop, amounts stamped from the ledger)
REFUSED  Done gate (over budget) — Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on.
PASS     agent requests increase — request-increase filed inc-1 for +$1.00, pending a human
REFUSED  no agent approve tool — agent tools are exactly [get_budget, reserve_budget, release_budget, request_increase, spend_report] — approval is not one of them
PASS     Rovo agent + skill: same five tools, none approves — manifest lists [get-budget, release-budget, request-increase, reserve-budget, spend-report] for rovo:mcp, rovo:agent and rovo:skill (manifest check only; agent not proven live)
REFUSED  agent self-approve — You requested this increase, so another human must approve it. (A project admin approving their own request is the labelled solo-site exception; editors cannot self-approve.)
PASS     human approve — human acct-human-approver approved +$1.00 in the panel resolver; budget now $3.00, spent $2.37
PASS     hook allows after approval — hook printed nothing (no deny) — normal permission prompts apply, it never auto-approves
PASS     reserve after approval — agent reserved $0.50 again (res-2), $0.13 remaining
PASS     Done gate (within budget) — workflow validator let Done through at $2.37 spent of $3.00

JUDGE PATH PASS — 16/16 steps: reserve -> measure -> hook deny + stop record -> human approve -> Done gate
Local proof only: KVS/Jira are stand-ins and the $2.37 is the labelled sample sent as OTLP. Live Forge/Jira/rovo:mcp proofs: docs/evidence/.
```
