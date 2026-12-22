# Production, v2.17.0 to v2.19.0 (2026-12-22)

Read through Atlassian's own APIs: the Forge CLI, the Developer Console's metrics API and Jira REST. No webtrigger URL, secret or account ID is recorded here.

## Deploy

v2.17.0 went to production at 2026-12-22T03:46Z, v2.18.0 (commit b306026) at 04:00Z and v2.19.0 (commit 2360a25) at 04:36Z. All are minor versions with unchanged scopes. Both installs report up-to-date, so nobody was asked for new consent.

## The Done validator ran

BURN-3 was moved In Progress, then Done, over Jira REST at 03:47:54Z and 03:47:55Z. Both answered HTTP 204, on v2.17.0. The issue property `burnrate` recorded the gate at **2026-12-22T03:47:59.611Z** (before: 2026-12-21T23:57:38Z).

The same two moves on v2.19.0, at 04:38:12Z and 04:38:13Z, also answered 204, and the gate was recorded at **2026-12-22T04:38:17.031Z**.

Both were **allowed** moves: the issue is within its budget. They prove that the validator runs in production. They are not refusals. The refusal was captured on 21 December on the development install.

## The 404s are gone

The Developer Console was counting failed API requests. The cause was not a Jira call. Forge storage answers a single read of a missing key with HTTP 404, and every panel or dashboard refresh reads keys that normally do not exist: no project cap, no install secret, an issue nobody has budgeted.

| Production API requests | `GET` storage read, 404 | Batch storage read, 200 |
|---|---|---|
| 7 days before the deploy | 223 | 0 |
| From 03:47:16Z, after the deploy | 0 | 7 |

Those seven reads are one validator run and six webtrigger calls. Each webtrigger call looks up the install secret, which does not exist on that site.

v2.18.0 made the check stricter. If batch storage ever reports a missing key with a code the app does not know, the app asks again with the single read, so a fallback would show up as a `GET`. Six more webtrigger calls at 04:01Z gave **six batch reads with 200 and no `GET`**. The code is `src/storage.js`.

## The app has its own icon

Forge published the icon in the manifest to its own CDN for both the issue panel and the dashboard page. Both files answer 200 and are identical to `static/shared/public/icon.svg`. The generic Atlassian icon is no longer referenced by the production version.

## The webtriggers are closed until an admin opens them

Three calls to each production webtrigger answered HTTP 503, "No install secret is configured yet". That is the intended answer. No telemetry reaches the production ledger until a site admin presses **Generate install secret** in the Burnrate+ Setup tab, so there is **no recent production telemetry to show**.

## Not proven: the weekly privacy run

The app has a weekly job that reports the account IDs it stores to Atlassian and erases closed ones (`src/privacy.js`). It is deployed and tested locally. **Forty-five minutes after the first deploy it had not run on either site**, and Atlassian's guide names a permission, `report:personal-data`, that the manifest does not ask for. Adding a permission makes a major version that site admins must approve, so it has been left for the owner to decide.
