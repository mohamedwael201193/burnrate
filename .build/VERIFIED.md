# VERIFIED LIVE — 2026-12-21 (fetched official pages; quotes short)

## a. jira:workflowValidator (function form)
URL: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/
- Manifest: `jira:workflowValidator: [{key, name, description, function: validate}]` + `function: [{key: validate, handler: status.validate}]`.
- Arg: `{issue:{id,key}, configuration?, context:{cloudId}, user:{accountId}, transition:{from?,to}, modifiedFields}`.
- Return: `{result: boolean, errorMessage: string}` (errorMessage shown when result false). Matches src/index.js `validate`.
- Projects: "By default, workflow rules are enabled only for company-managed projects." `projectTypes: ['company-managed','team-managed']` enables both (manifest sets both). "can be added to workflow transitions in company-managed projects" via the workflow editor; the module `description` is shown when adding it.
- Docs table marks `resolver` required but the function example omits it (unexplained; we follow the example).
- REST attach: NOT documented. Community thread (https://community.developer.atlassian.com/t/forge-workflow-validator-deployment-via-rest-api-returns-invalid-request-payload-or-update-in-progress/100057) shows `POST /rest/api/3/workflows/update` with ruleKey `forge:expression-validator` + parameters {key: extension ARI, id: uuid, config} failing ("Invalid Request Payload"/"Update in Progress"), unanswered; ECO-911 (https://jira.atlassian.com/browse/ECO-911) is a related bug. => Plan: attach via the workflow editor UI (KILLGATE gate), REST only as an unverified experiment.
- Expression form (issue.assignee != null style, key/name/description/expression) exists per docs search result; NOT tested live (needs login).

## b. Web trigger
URLs: https://developer.atlassian.com/platform/forge/manifest-reference/modules/web-trigger/ , https://developer.atlassian.com/platform/forge/events-reference/web-trigger/ , .../runtime-reference/web-trigger/
- urlFormat v2: "The new installation-based URL format ... Use `v2` for new web triggers" e.g. `https://<uuid>.webtrigger.atlassian.app/public/<id>`. URLs unauthenticated; `asUser` calls don't work inside.
- Request: `{method, headers (name -> array of strings), body (string), path, userPath, queryParameters}`. `userPath` = "Additional path segments provided by the caller after the web trigger ID" (`/x1/{id}/hello/world` -> `/hello/world`), so extra path segments DO work.
- Dynamic response: `{statusCode (required int), headers (name -> array), body (string), statusText}`; non-conforming result -> 500. Default X-Ratelimit-* headers added.
- Size limits: NOT stated on these pages or the quotas page (https://developer.atlassian.com/platform/forge/platform-quotas-and-limits/ links to invocation limits; that URL 404'd for the fetch). Treat as unknown; our payloads are ~1–8 KB.
- Header-name casing not specified → src/ingest.js lowercases when matching.

## c. Forge MCP
URL: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/
- `rovo:mcp` EXISTS (Preview). Props: `key` (letters/digits/_/-), `name` (≤30 chars), `tools` (list of action keys, each unique <64 chars, ≤50). Max one per app. Actions are normal `action` modules. Action key regex `^[a-zA-Z0-9_-]+$`; return ≤1 MB JSON (https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/); payload = defined inputs.
- External clients: endpoint `https://mcp.atlassian.com/forge/<appId>` (appId = UUID in app.id), OAuth 2.1 consent (user picks site), OFF by default: admin enables in Atlassian Administration > Apps > Sites > <site> > Connected apps > app > enable tools (per installation per site). Tools run within the user's permissions.
- From 2027-01-05 apps with rovo:mcp must define `app.rovo` metadata (manifest has it).
- Known bugs (forum): Jira+Confluence installs reject external tool listing (https://community.developer.atlassian.com/t/rovo-mcp-external-endpoint-returns-not-allowed-to-expose-its-tools-when-enable-tools-is-turned-on-while-the-app-is-connected-to-jira-confluence/103670) and asUser tools return MCP_UNAUTHENTICATED with both scopes (…/104088). => keep app Jira-only (it is).
- Plan B (kept small): webtrigger `mcp-endpoint` = stateless Streamable-HTTP JSON-RPC (src/mcp.js), shared-secret header. Does NOT qualify for the MCP bonus; only a backup for `claude mcp add --transport http`.
- Runtime: https://developer.atlassian.com/platform/forge/function-reference/nodejs-runtime/ "Forge functions support Node.js 22, 24, and 26" (runtime page example shows `nodejs26.x`; "Node.js 20 reached end-of-life on April 30, 2026"). Manifest keeps `nodejs24.x` (valid per that statement; exact manifest string for 24 not shown on the page — `forge lint` at login must confirm).

## d. Claude Code OTel
URL: https://code.claude.com/docs/en/monitoring-usage (and REAL capture, claude 2.1.353)
- Metrics: `claude_code.cost.usage` (USD), `claude_code.token.usage` (attr `type` = input|output|cacheRead|cacheCreation), `claude_code.session.count`, `active_time.total`, … Attrs include `session.id` (default on, OTEL_METRICS_INCLUDE_SESSION_ID), `model`.
- Temporality default = **delta** (OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE; "Set to cumulative if your backend expects it"). CONFIRMED by real capture: `aggregationTemporality: 1`.
- Env vars (all in docs table): CLAUDE_CODE_ENABLE_TELEMETRY=1, OTEL_METRICS_EXPORTER, OTEL_LOGS_EXPORTER, OTEL_EXPORTER_OTLP_PROTOCOL, OTEL_EXPORTER_OTLP_METRICS_PROTOCOL, OTEL_EXPORTER_OTLP_METRICS_ENDPOINT, OTEL_EXPORTER_OTLP_HEADERS ("Authorization=Bearer token"), OTEL_RESOURCE_ATTRIBUTES, OTEL_METRIC_EXPORT_INTERVAL (ms, default 60000).
- REAL capture (this machine, `claude -p "reply with the word ok" --model haiku`): metrics POST to exact `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT`, `content-type: application/json`, no compression; resource attrs carry the OTEL_RESOURCE_ATTRIBUTES (`burnrate.issue` / `jira.issue`) AND are copied onto every datapoint. LOGS (OTEL_LOGS_EXPORTER=otlp, OTEL_EXPORTER_OTLP_LOGS_ENDPOINT, http/json) emit `claude_code.api_request` with `cost_usd`, `request_id`, `model`, `session.id`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`.
- Fixtures: test/fixtures/otlp-real-{cost,cost-jiraissue,session,logs}.json. PII attrs (user.email, user.id, user.account_*, organization.id) are replaced with "REDACTED"; all other values are the raw captured values. Unredacted originals stay in gitignored .build/raw*/.
- Finding: cost reported per token-metrics batch differs between metric (0.00248 first run) and log (0.000216 second run) simply because they are different runs; not compared. Both sources feed the ledger; a session uses only its first-seen source (no double counting).
