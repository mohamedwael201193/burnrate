# `npm run judge`, recorded (2026-12-23)

The whole path through the production handlers on one machine: no install, no Atlassian account. Jira and storage are labelled stand-ins and the money is the sample. This is the full output of one run, from the code in this repository. `npm test` fails if the README lines taken from it go stale.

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
         hook said: Burnrate budget guard: BURN-1 is OVER budget — spent $2.37 of $2.00 (remaining -$0.37). This tool call is denied. Do not retry it: each retry costs another model request. This stop was recorded on BURN-1 (agent stopped before Bash). Call the Burnrate request-increase tool (fallback name: request_increase) with issueKey "BURN-1", amountUsd and reason to ask a human for a budget, then stop and wait. Your last requests are still being billed, so ask for enough to cover them and the work that is left. Remember: only a person can approve, in the Burnrate panel on the issue. get-budget, spend-report and release-budget stay available, and so is loading any of these four with ToolSearch "select:<full tool name>".
PASS     stop recorded on issue — panel/dashboard show: Agent stopped before Bash — $2.37 of $2.00 (recorded via burnrate/stop, amounts stamped from the ledger)
REFUSED  Done gate (over budget) — Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on.
PASS     agent requests increase — request-increase filed inc-1 for +$1.00, pending a human
REFUSED  no agent approve tool — agent tools are exactly [get_budget, reserve_budget, release_budget, request_increase, spend_report, reconcile_status] — approval is not one of them
PASS     Rovo agent + skill: same six tools, none approves — manifest lists [get-budget, reconcile-status, release-budget, request-increase, reserve-budget, spend-report] for rovo:mcp, rovo:agent and rovo:skill (manifest check only; agent not proven live)
REFUSED  agent self-approve — You requested this increase, so another human must approve it. (A project admin approving their own request is the labelled solo-site exception; editors cannot self-approve.)
PASS     human approve — human acct-human-approver approved +$1.00 in the panel resolver; budget now $3.00, spent $2.37
PASS     reserve after approval — agent reserved $0.50 again (res-2), $0.13 remaining
PASS     hook allows after approval — hook printed nothing (no deny) — normal permission prompts apply, it never auto-approves
         first refused: An agent reserved budget here, but no cost was reported. A person must confirm. A project admin opens the Burnrate panel on BURN-1 and chooses Confirm spend. A person then confirmed $0.00.
PASS     Done gate (within budget) — workflow validator let Done through at $2.37 spent of $3.00

Now with spend tickets required, as on a new install (small SAMPLE amounts on fresh issues):
REFUSED  tool call without a reservation — hook denied Bash on BURN-2: RESERVATION_REQUIRED, though the budget is untouched
PASS     same call runs after reserving — reserved $0.50 (res-1), the hook bound its ticket to the session, and Bash is no longer denied
REFUSED  forged ticket — TICKET_FORGED: That ticket does not match any reservation on this issue. It may have been replaced by a newer one.
REFUSED  BURN secret used on another project — PROJECT_NOT_ALLOWED: This secret is for project BURN, so it cannot be used for CAP-1.
REFUSED  spend added with the secret alone — TICKET_MISSING: $0.25 is on hold, $0.00 counted as spend
REFUSED  Done with unreported work — An agent reserved budget here, but no cost was reported. A person must confirm. An agent reported $0.25 here without a valid ticket. A person must confirm. A project admin opens the Burnrate panel on BURN-2 and chooses Confirm spend.
REFUSED  Done with no hook and no report — Burnrate has no spend receipt for BURN-3: no agent session reported its cost, and no person confirmed it. If no AI agent worked on it, 0 is the answer. A project admin opens the Burnrate panel on BURN-3 and chooses Confirm spend.
PASS     Done on work no agent touched — BURN-5 has no budget, reservation, cost or stop, so people close it with no extra step
REFUSED  agent account confirms its own cost — An agent worked on BURN-2 under your account, so another project admin must confirm what it cost. If this site has only one admin, a Jira site admin can turn on single-user mode in Burnrate Setup, under Rules for this site.
PASS     Done after a person confirms — a person confirmed $0.00 in the panel resolver, and Done passes
REFUSED  Done on a record changed outside Burnrate — The Burnrate record of BURN-2 does not match its signature, so its amounts cannot be trusted. A person must check them and confirm. A project admin opens the Burnrate panel on BURN-2 and chooses Confirm spend.
REFUSED  two issues over one project cap — requested $2.00 but the CAP project cap allows only $1.00 more (project spent + reserved $2.00 of the $3.00 cap). Do not spend; a project admin must raise the project cap.
REFUSED  provider receipt signed by somebody else — BAD_SIGNATURE: That receipt is not signed with the key set on this site.
REFUSED  Done on under-reported cost — Burnrate: reported $0.01 vs verified provider usage $4.50 on BURN-4. $4.49 was billed and never reported, so Done is BLOCKED. A person must count it. A project admin opens the Burnrate panel on BURN-4 and chooses Confirm spend.
PASS     Done after a person counts it — a person counted $4.49 in the panel resolver, $4.50 is on the ledger, and Done passes

JUDGE PATH PASS — 31/31 steps: reserve -> measure -> hook deny + stop record -> human approve -> Done gate
Local proof only: KVS/Jira are stand-ins and the $2.37 is the labelled sample sent as OTLP. Live Forge/Jira/rovo:mcp proofs: docs/evidence/.
```
