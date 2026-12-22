# Rovo MCP OAuth — live proof

2026-12-21T22:28Z, site burnrate.atlassian.net, owner consent. Token exchange
200, MCP initialize 200 (protocol 2025-03-26), tools/list 200. Tool names
carried the `_development` environment suffix. No token/code recorded.

| Call | Result |
|---|---|
| get-budget_development BURN-1 | budget $5.00, spent $0.00449301, reserved $0, remaining $4.99550699, verdict within |
| reserve-budget_development $0.50 | ok, reservation `res-2`, reserved $0.50, remaining $4.49550699 |
| reserve-budget_development $5.00 | refused: only $4.50 unreserved; call request-increase and wait for a human |
| request-increase_development $0.25 | ok, pending `inc-1`, requester identity unverified so a project admin must approve in the panel |
| release-budget_development `res-2` | ok, released $0.50, reserved back to $0, remaining $4.99550699 |

Note added 2026-12-22 on `requester identity unverified`: the code then read only
`context.accountId`. Commit `5c2f42e` fixed it (it reads
`context.principal.accountId`). Not yet re-run live.

Cleanup note: reservation released; pending increase `inc-1` ($0.25) remains
for a human to reject/clear in the panel. No approve tool exists.
