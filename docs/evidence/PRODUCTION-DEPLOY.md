# Production, v2.17.0 to v2.23.0 (2026-12-22)

Read through Atlassian's own APIs: the Forge CLI, the Developer Console's metrics API and Jira REST. No webtrigger URL, secret or account ID is recorded here.

## Deploy

v2.17.0 went to production at 2026-12-22T03:46Z, v2.18.0 (commit b306026) at 04:00Z, v2.19.0 (commit 2360a25) at 04:36Z, v2.20.0 (commit aa9af12) at 06:55Z, v2.21.0 (commit c7557f7) at 08:55Z, v2.22.0 (commit 79550f4) at 09:29Z and v2.23.0 (commit 7612500, three panel labels in plainer words) at 10:47Z. All are minor versions with unchanged scopes. Both installs report up-to-date, so nobody was asked for new consent.

## Jira refused Done over budget (v2.20.0 to v2.23.0)

Over Jira REST, as the site owner. The spend is the labelled SAMPLE data.

| Time (UTC) | Move | Jira's answer |
|---|---|---|
| 06:56:39 | BURN-1 to In Progress | 204 |
| **06:56:47** | **BURN-1 to Done, $2.37 of $2.00** | **400**, "Burnrate: BURN-1 has spent $2.37 of its $2.00 AI budget. A human must approve a budget increase in the Burnrate panel before this can move on. This includes $2.37 of SAMPLE data: clear the sample in the Burnrate panel to remove it." |
| 06:56 to 06:57 | BURN-2 ($1.84 of $5.00) and BURN-3 ($0.62 of $1.00) to In Progress, then Done | 204 each |

The same move on later versions, same answer: **09:20:58Z** on v2.21.0, **09:29:46Z** on v2.22.0 and **10:47:52Z** on v2.23.0. The video shows the 09:29:46Z one. BURN-1 was read back In Progress each time.

Read back at 06:57:12Z: BURN-1 In Progress, verdict over, one request pending; BURN-2 and BURN-3 Done, within.

| JQL | Result |
|---|---|
| `burnrateVerdict = "over"` | BURN-1 |
| `burnrateVerdict = "within"` | BURN-3, BURN-2 |
| `burnrateSpentUsd > 2` | BURN-1 |

**Why BURN-1 changed.** Before this deploy it was Done with $2.37 spent of $5.00, and no person had set that $5.00. It came from an early sample script, so the ticket read as finished and within budget while every other surface shows the same sample over budget. v2.20.0 recognises that script's data as the app's own sample and gives it the sample's real budget, $2.00. A ledger with real spend, or that a person has touched, is left alone.

## Who can approve (changed in v2.20.0)

A Jira admin who can see the project now counts as a project admin in Burnrate. Before, a site owner without the project role could not approve an unverified request. Everyone else is unchanged: editors cannot raise a budget alone or approve their own request.

## The Done validator ran

BURN-3 was moved In Progress, then Done, over Jira REST at 03:47:54Z and 03:47:55Z. Both answered HTTP 204, on v2.17.0. The issue property `burnrate` recorded the gate at **2026-12-22T03:47:59.611Z** (before: 2026-12-21T23:57:38Z).

The same two moves on v2.19.0, at 04:38:12Z and 04:38:13Z, also answered 204, and the gate was recorded at **2026-12-22T04:38:17.031Z**.

Both were **allowed** moves: the issue is within its budget. The refusal is in the section above.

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

Three calls to each production webtrigger answered HTTP 503, "No install secret is configured yet". That is the intended answer, and it was the same at 07:14Z on v2.20.0. No telemetry reaches the production ledger until a site admin presses **Generate install secret** in the Burnrate+ Setup tab, so there is **no recent production telemetry to show**.

The external MCP tools are a second switch. An admin has to press **Enable tools** for this installation. Burnrate cannot read that switch, and it is not confirmed for production. The endpoint answers 401 without a sign-in, as it should.

## Not proven: the weekly privacy run

The app has a weekly job that reports the account IDs it stores to Atlassian and erases closed ones (`src/privacy.js`). It is deployed and tested locally. **Forty-five minutes after the first deploy it had not run on either site**, and Atlassian's guide names a permission, `report:personal-data`, that the manifest does not ask for. Adding a permission makes a major version that site admins must approve, so it has been left for the owner to decide.
