# Burnrate+ UI notes (Custom UI, static/)

Two Custom UI apps, one `static/package.json` (single `npm install`). Build: `cd static && npm run build` →
`static/issue-panel/dist`, `static/dashboard/dist`. Dev-only shim build: `npm run build:shim` → `dist-shim/` (swaps
`@forge/bridge` for `shared/shim-bridge.js`, reads `./dev-data.json` = `{ "<resolverName>": <response> }`; never deploy it).

## manifest changes needed (supervisor / backend builder)
```yaml
modules:
  jira:issuePanel:
    - key: burnrate-panel
      resource: panel-ui
      resolver: { function: panelResolver }
      title: Burnrate
  jira:projectPage:            # or jira:globalPage
    - key: burnrate-dashboard
      resource: dashboard-ui
      resolver: { function: panelResolver }
      title: Burnrate+
resources:
  - key: panel-ui
    path: static/issue-panel/dist
  - key: dashboard-ui
    path: static/dashboard/dist
permissions:
  content:
    styles: [unsafe-inline]    # only if Forge CSP blocks inline style attributes (meter widths use style=); try without first
```
The old `resources: main -> src/frontend/index.jsx` (UI Kit) is replaced. Custom UI needs no `@forge/react`.

## Resolver contract (all via `invoke(name, payload)`; money = USD numbers; ISO-8601 timestamps)
Issue panel (issue key from `context.extension.issue.key`, never sent by the client):
- `getLedger()` → `summary(l)` fields {issueKey,budgetUsd,spentUsd,reservedUsd,remainingUsd,tokens,verdict:'within'|'at-risk'|'over',pendingIncreases,updatedAt}
  + `events: [{at, kind:'spend'|'reserve'|'release'|'increase-request'|'approve', deltaUsd?, amountUsd?, model?, who?, id?, requestId?}]` (oldest→newest; UI reverses, shows 10)
  + `increaseRequests: [{id, amountUsd, reason, who, status:'pending'|'approved', at}]`.
  **Needed from backend:** put `requestId` (Claude `request_id` from the api_request log event) on `spend` events in `applyPoints`/ingest. UI prints `requestId || id` in mono.
- `setBudget({budgetUsd})` → summary or `{ok:false, reason}` (existing).
- `approve({id})` → `{ok:true, approved, ...summary}` or `{ok:false, reason}` (existing; UI re-calls getLedger after).
- `getConnectInfo()` → `{ ingestUrl, mcpUrl }` = `webTrigger.getUrl('otel-ingest')`, `webTrigger.getUrl('mcp-endpoint')` (from `@forge/api`... `@forge/events`-less: `import { webTrigger } from '@forge/api'`). **Never return the secret.** If it throws/absent the UI prints visible `<placeholder>` text.
Dashboard:
- `getDashboard()` → `{ ledgers: [summary(l)...], events: [{issueKey, ...same event fields}] (newest first, cap ~200, merged across issues), connect: {ingestUrl, mcpUrl} }`
  One call feeds all four tabs (no spinner on tab switch); refreshed every 30 s. Needs `kvs.query()` over `ledger:` prefix.
  If hosted as `jira:projectPage`, filter by `context.extension.project.key` (keys start `KEY-`).
Env block the UI shows: CLAUDE_CODE_ENABLE_TELEMETRY=1, OTEL_METRICS_EXPORTER/OTEL_LOGS_EXPORTER=otlp, OTEL_EXPORTER_OTLP_PROTOCOL=http/json,
OTEL_EXPORTER_OTLP_{METRICS,LOGS}_ENDPOINT=<ingestUrl>, OTEL_EXPORTER_OTLP_HEADERS="x-burnrate-secret=<BURNRATE_SECRET>", OTEL_RESOURCE_ATTRIBUTES="burnrate.issue=KEY";
MCP: `claude mcp add --transport http burnrate "<mcpUrl>" --header "x-burnrate-secret: <BURNRATE_SECRET>"`. If the backend ingest expects different names, tell the UI builder.

## Design notes
Palette from DIGEST §5 (#101010/#1D1D20/#37383A/#2E2E32, accent #F96808, info #2078DA). Panel always its own dark card; `view.theme.enable()` called so the
Jira frame themes correctly. One glowing primary per view (panel: first pending "Approve +$X"; dashboard has none, display-only).
Coal texture: `static/dashboard/public/coal.webp` (81 KB), dashboard backdrop only. Fonts: system stack, no CDNs.
