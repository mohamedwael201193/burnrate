# Under-reported cost refused by live Jira (2026-12-23)

An agent reported $0.01. The provider's signed receipt said $4.50. Jira refused to move the ticket to Done, in these words:

```
HTTP 400
Burnrate: reported $0.01 vs verified provider usage $4.50 on BRLIVE-5. $4.49 was billed and never reported, so Done is BLOCKED. A person must count it. Open the Burnrate panel on BRLIVE-5 and choose Confirm spend.
```

After the $4.49 was counted, the same transition answered 204. Every call is in [`provider-live.json`](provider-live.json), 44 entries, 03:13 to 03:17 UTC.

## Development install, burnrate.atlassian.net

| What was tried | Answer | Entry |
|---|---|---|
| Guided demo: make the ticket, attach the gate, move it to Done | Jira 400, `reported $0.01 vs verified provider usage $4.50` (SAMPLE data) | #3 to #6 |
| Guided demo: count $4.49, move again, remove | Jira 204, then the ticket is gone and the gate is off | #7 to #10 |
| A receipt before any key is set | 503 `NO_PROVIDER_KEY` | #11 |
| A receipt signed with another key | 401 `BAD_SIGNATURE` | #17 |
| A genuine signature on a changed amount | 401 `BAD_SIGNATURE` | #19 |
| An older, cheaper receipt sent again | 409 `STALE_RECEIPT` | #21 |
| Done on under-reported cost | Jira 400, and `reconcile_status` answered `UNDER_REPORTED` with both figures | #22, #23, #39 |
| Hooks deleted, a person confirmed $0.00, the provider billed $2.20 | Jira 400 | #26 to #28 |
| Strict verification, agent active after the last receipt | Jira 400, then 204 once a newer receipt arrived | #29 to #33 |
| `forge uninstall` with the gate attached | The gate was off the workflow afterwards | #42, #43 |

**Real:** the Forge runtime, storage and webtriggers; the Jira project, workflow, tickets and every answer to a transition; the receipt signatures.

**Scripted:** the person, and the amounts. Panel and dashboard functions were called through a temporary password-protected webtrigger that is in no committed version, as the app and not as a signed-in person. No model ran and no provider was asked: the receipts were signed by the script, and once by `connectors/provider-receipt.mjs send --source file`. The install, the project and that webtrigger were removed afterwards.

**Not shown here:** the connector reading a real LiteLLM, Anthropic or OpenAI account. That part is tested on recorded shapes from their documentation only.

## Production install, v3.1.0, burnrate.atlassian.net

03:19 to 03:20 UTC, over Jira's REST API and the webtriggers. No ticket changed state.

| What was tried | Answer |
|---|---|
| BURN-1 to Done, $2.37 of $2.00, SAMPLE data | Jira 400: `Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on. …` |
| BURN-2 to Done, sample cost and no signed receipt | Jira 400: `Burnrate has no spend receipt for BURN-2: no agent session reported its cost, and no person confirmed it. …` |
| JQL `burnrateStatus = "over-budget"`, `burnrateSpendUsd > 2`, `burnrateOverCap = "yes"` | BURN-1 only, each |
| JQL `burnrateStatus = "no-receipt"` | BURN-2, BURN-3, BURN-4 |
| A forged provider receipt | 503 `NO_PROVIDER_KEY`: no key is set there yet, so it takes none |
| Budget and cost webtriggers without the secret | 401 |
| `https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c` without signing in | 401, asks for OAuth |

The workflow of that project also carries another app's validator, which refused both moves too. Only Burnrate's lines are quoted. v3.1.0 was deployed at 03:19:27 UTC. It differs from v3.0.0 in one download link in Setup.
