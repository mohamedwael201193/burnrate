# Production, v2.17 (2026-12-22)

Read through Atlassian's own APIs: the Forge CLI, the Developer Console's metrics API and Jira REST. No webtrigger URL, secret or account ID is recorded here.

## Deploy

v2.17.0 was deployed to production at 2026-12-22T03:46Z as a minor version. Both installs stayed up-to-date, so nobody was asked for new consent. Scopes did not change.

## The Done validator ran

BURN-3 was moved In Progress, then Done, over Jira REST at 03:47:54Z and 03:47:55Z. Both answered HTTP 204. The issue property `burnrate` recorded the gate at **2026-12-22T03:47:59.611Z** (before: 2026-12-21T23:57:38Z).

This was an **allowed** move: the issue is within its budget. It proves that the validator runs in production on this version. It is not a refusal. The refusal was captured on 21 December on the development install.

## The 404s are gone

The Developer Console was counting failed API requests. The cause was not a Jira call. Forge storage answers a single read of a missing key with HTTP 404, and every panel or dashboard refresh reads keys that normally do not exist: no project cap, no install secret, an issue nobody has budgeted.

| Production API requests | `GET` storage read, 404 | Batch storage read, 200 |
|---|---|---|
| 7 days before the deploy | 223 | 0 |
| From 03:47:16Z, after the deploy | 0 | 7 |

The seven reads cover one validator run and six webtrigger calls, each of which looks up the install secret, which does not exist on that site. The fix is `src/storage.js`.

## The webtriggers are closed until an admin opens them

Three calls to each production webtrigger answered HTTP 503, "No install secret is configured yet". That is the intended answer. No telemetry reaches the production ledger until a site admin presses **Generate install secret** in the Burnrate+ Setup tab, so there is **no recent production telemetry to show**.
