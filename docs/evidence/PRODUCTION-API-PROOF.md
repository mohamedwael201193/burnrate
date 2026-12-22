# Burnrate production proof via API/CLI — 2026-12-22T02:04–02:08Z

> **Newer state, 06:57Z:** BURN-1 now reads $2.37 of $2.00, verdict over, Jira refuses
> its Done, and the `over` query returns it. See
> [`PRODUCTION-DEPLOY.md`](PRODUCTION-DEPLOY.md). A Jira admin who can see the project
> can now approve its request, so the "gain Administer Projects" step below is no
> longer needed.

No browser, no secrets in this file. Jira REST calls used the owner's Atlassian
API token (basic auth) against burnrate.atlassian.net; Forge state came from the
Forge CLI (`whoami`, `install list`, `environments list`, `variables list`,
`webtrigger list`) logged in as the owner. Webtrigger URLs and secret values are
not recorded here.

## 1. Production install state (Forge CLI)

- `forge install list`: exactly two installations, both **production**,
  version 2, **Up-to-date** — burnrate.atlassian.net (Jira) and the demo site
  one-atlas-x0t0v.atlassian.net (Jira). No development installation remains.
- `forge environments list`: production last deployed
  2026-12-22T01:55:20.420Z (after commit 53cfdf0, the v2.15.0 build);
  development last deployed 2026-12-22T01:08:16.198Z but not installed anywhere.
- `forge variables list`: production — **no variables** (the legacy
  `BURNRATE_SECRET` variable is gone from production); staging — none;
  development — `BURNRATE_SECRET` still set (name only; value not read here).

## 2. JQL search on the `burnrate` issue property — VERIFIED LIVE

`POST /rest/api/3/search/jql` on burnrate.atlassian.net, 2026-12-22T02:04–02:06Z.
The mirrored property values at query time (read back via
`GET /rest/api/3/issue/{key}/properties/burnrate`, all HTTP 200):

| Issue | budgetUsd | spentUsd | remainingUsd | verdict | pendingIncreases | doneGate |
|---|---:|---:|---:|---|---:|---|
| BURN-1 | 5 | 2.37 | 2.63 | within | 1 | attached |
| BURN-2 | 5 | 1.84 | 3.16 | within | 0 | attached |
| BURN-3 | 5 | 0.62 | 4.38 | within | 0 | attached |

(Spend on BURN-1/2/3 is the labelled SAMPLE seed, `hasSampleSpend: true`.)
BURN-4/5/6 do not exist (404). Query results — each alias discriminates, it is
not merely accepted by the parser:

| JQL | HTTP | Result keys |
|---|---:|---|
| `burnrateVerdict = "within"` | 200 | BURN-3, BURN-2, BURN-1 |
| `burnrateVerdict = "over"` | 200 | (none — correct, nothing is over) |
| `burnrateVerdict = "unconfigured"` | 200 | (none) |
| `burnrateVerdict = "nonexistent"` | 200 | (none) |
| `burnrateSpentUsd >= 0` | 200 | BURN-3, BURN-2, BURN-1 |
| `burnrateSpentUsd > 2` | 200 | BURN-1 only |
| `burnrateSpentUsd > 1` | 200 | BURN-2, BURN-1 |
| `burnrateSpentUsd > 10` | 200 | (none) |
| `burnrateRemainingUsd < 3` | 200 | BURN-1 only |
| `burnrateRemainingUsd < 0` | 200 | (none) |
| `burnrateBudgetUsd = 5` | 200 | BURN-3, BURN-2, BURN-1 |
| `burnrateBudgetUsd > 5` | 200 | (none) |
| `burnrateVerdict = "within" AND burnrateSpentUsd > 2 ORDER BY burnrateSpentUsd DESC` | 200 | BURN-1 only |
| `project = BURN ORDER BY key ASC` (control) | 200 | BURN-1, BURN-2, BURN-3 |

`POST /rest/api/3/search/approximate-count` agreed (within = 3, over = 0,
spent >= 0 = 3). So the `jira:entityProperty` indexing works in production:
verdict, spent, remaining and budget are all searchable and return the right
issues. An `over` hit is still unshown only because no production issue is
currently over budget.

## 3. Production MCP / webtrigger secret state — fail-closed, unconfigured

`forge webtrigger list -e production -s burnrate.atlassian.net -p jira` lists
both webtriggers (`mcp-endpoint`, `otel-ingest`) for the production install.
Probed 2026-12-22T02:07Z:

- Production `mcp-endpoint`: `initialize`, `tools/list` and
  `tools/call get_budget {issueKey:"BURN-1"}` all returned **HTTP 503**
  `{"error":"No install secret is configured yet: a site admin generates one in
  the Burnrate Setup tab (or sets the BURNRATE_SECRET Forge variable)"}` —
  with no secret header, with a wrong secret, and with the old development
  secret. Same 503 from production `otel-ingest` on an empty OTLP POST.
- That is the designed fail-closed state (`src/ingest.js` `checkSecret`): no
  in-app install secret has been generated on the production site yet and no
  legacy Forge variable is set (see §1), so both webtriggers refuse everything
  until a site admin generates the secret in the dashboard Setup tab.
- The development-era webtrigger URLs from the owner env file now return
  **HTTP 424 Failed Dependency** (development install removed) — they are dead
  and must not be used or cited as the production endpoint.

## 4. Official `rovo:mcp` endpoint — live, OAuth consent still required

- `POST https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`
  (initialize, no token) → **HTTP 401** `{"error":"invalid_token"}`.
- Protected-resource metadata → HTTP 200, scopes include `read:jira-work`,
  `write:jira-work`, `offline_access`.
- No OAuth token exists in this environment, so no production (`_production`
  suffixed) tool call could be made from the CLI. The 2026-12-21 OAuth proof
  (`ROVO-OAUTH-LIVE.md`) was against the development install. Completing the
  production proof needs the owner's interactive OAuth consent in a browser
  (Claude Code `/mcp` → burnrate → authenticate → pick burnrate.atlassian.net),
  then get-budget / reserve / refused reserve / request-increase / release.

## 5. Pending approval — no API path, by design; exact browser step

- BURN-1's property shows `pendingIncreases: 1`: the SAMPLE +$1.00 request
  (app comment on BURN-1, 2026-12-21T23:06:50+02:00). Budget $5.00, spent
  $2.37 (sample), verdict within.
- There is deliberately **no API/CLI path to approve it**: the five
  `rovo:mcp` tools and the five fallback webtrigger tools are
  get/reserve/release/request/report only (no approve tool in `manifest.yml`
  or `src/mcp.js`), and `approve`/`approveForIssue` exist only as panel/
  dashboard resolvers that require a verified Forge user context
  (`context.principal.accountId`, `src/resolvers.js`) plus Edit Issues.
  A Jira API token cannot invoke a Forge resolver.
- Permission check via API for the owner on BURN-1: `BROWSE_PROJECTS` true,
  `EDIT_ISSUES` true, global `ADMINISTER` true — but
  `ADMINISTER_PROJECTS` **false**. The pending SAMPLE request has an
  unverified requester identity, and `approveIncrease` (`src/budget.js`)
  refuses unverified-identity approvals from anyone who is not a project
  admin. So before the approve click can succeed, the owner must add himself
  to the BURN project's Administrators role (or otherwise gain
  Administer Projects on BURN), then click **Approve +$1.00** in the Burnrate
  panel/dashboard on BURN-1 in the browser. Expected after: budget $6.00,
  pending 0, verdict within (re-checkable via the property/JQL above).

## Blockers that need the owner in a browser (nothing else outstanding)

1. **Generate the production install secret** — dashboard Setup tab (site
   admin). Until then both production webtriggers stay 503 fail-closed and
   the hook/OTel path cannot run against production.
2. **`rovo:mcp` production OAuth consent** — Claude Code `/mcp` authenticate
   against burnrate.atlassian.net, then the five tool calls (§4).
3. **Approve the pending SAMPLE +$1.00 on BURN-1** — first gain
   Administer Projects on BURN (currently false for the owner), then the
   panel Approve click (§5).
