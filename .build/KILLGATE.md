# KILLGATE — run the moment FORGE_EMAIL + FORGE_API_TOKEN exist in the env file

Setup (never print the token; strip CRLF, take first line):
```
cd ~/workspace/codegeist-2026/burnrate
ENV=~/workspace/user/files/env-80ae9980.txt
export FORGE_EMAIL=$(grep '^FORGE_EMAIL=' $ENV | head -1 | cut -d= -f2- | tr -d '\r\n')
export FORGE_API_TOKEN=$(grep '^FORGE_API_TOKEN=' $ENV | head -1 | cut -d= -f2- | tr -d '\r\n')
export XDG_CONFIG_HOME=/var/tmp/forgecfg TMPDIR=/var/tmp   # ~/.config/@forge is EPERM on this VM
npm ci && npm --prefix static ci && npm run build:ui   # dist/ is gitignored; deploy needs it
npx forge whoami            # expect: the owner's account name/email
```
## 0. Register + deploy + install
1. `npx forge register burnrate` → rewrites `app.id` in manifest.yml to `ari:cloud:ecosystem::app/<uuid>`. (Supervisor merges the UI resource/module entries first.)
2. `npx forge lint` → expect "No issues found". **Confirms** runtime string `nodejs24.x`, `projectTypes`, `rovo:mcp`, `release-budget` (UPDATE verb). Fix per message.
3. `npx forge deploy -e development` → expect "Deployed". 
4. `npx forge install --site burnrate.atlassian.net --product jira -e development` → "Install complete". Scopes prompt: accept. (Jira only — do NOT add Confluence: forum bugs 103670/104088.)
5. Secret: `SECRET=$(openssl rand -hex 24); npx forge variables set --encrypt BURNRATE_SECRET "$SECRET" -e development; npx forge deploy -e development`. Save SECRET into the env file as `BURNRATE_SECRET=` (never print/commit).
6. Webtrigger URLs: `npx forge webtrigger -e development -f ingest -s burnrate.atlassian.net` and `-f mcp` → each prints `https://<uuid>.webtrigger.atlassian.app/...`. Store as INGEST_URL / MCP_URL.

   Known lint risk: `app.rovo` is documented (required from 2027-01-05) but the schema in CLI 16.2.0 / @forge/manifest 13.11.0 rejects it as an additional property. If lint or deploy fails on it, comment out the `rovo:` block under `app:` for that deploy and record it. `keywords` must be a list.

## 1. Gate (b): real OTel POST → webtrigger → ledger (+ issue property)
```
curl -s -X POST "$INGEST_URL" -H "x-burnrate-secret: $SECRET" -H 'content-type: application/json' --data @test/fixtures/otlp-real-logs.json
```
Expect `{"ok":true,"results":[{"deltaUsd":0.00021639,...,"issueKey":"BURN-1","verdict":"within"}]}`. Repeat → `"duplicates":1`, spentUsd unchanged. Wrong/missing secret → 401. Verify property: `GET /rest/api/3/issue/BURN-1/properties/burnrate` (Basic auth FORGE_EMAIL:token) returns the summary JSON. (Issue BURN-1 must exist first — step 2.)
Then the REAL run:
```
CLAUDE_CODE_ENABLE_TELEMETRY=1 OTEL_LOGS_EXPORTER=otlp OTEL_METRICS_EXPORTER=otlp \
OTEL_EXPORTER_OTLP_PROTOCOL=http/json \
OTEL_EXPORTER_OTLP_METRICS_ENDPOINT="$INGEST_URL" OTEL_EXPORTER_OTLP_LOGS_ENDPOINT="$INGEST_URL" \
OTEL_EXPORTER_OTLP_HEADERS="x-burnrate-secret=$SECRET" OTEL_RESOURCE_ATTRIBUTES=jira.issue=BURN-1 \
OTEL_METRIC_EXPORT_INTERVAL=5000 OTEL_LOGS_EXPORT_INTERVAL=5000 \
claude -p "reply with the word ok" --model haiku
```
Expect: BURN-1's get_budget `spentUsd` > 0 within ~10 s (webtrigger may reject if the exporter cannot send the header — then fall back to `Authorization=Bearer <secret>`, also accepted).
## 2. Project + issue (company-managed BURN)
```
AUTH="$FORGE_EMAIL:$FORGE_API_TOKEN"; SITE=https://burnrate.atlassian.net
ME=$(curl -s -u "$AUTH" $SITE/rest/api/3/myself | python3 -c 'import sys,json;print(json.load(sys.stdin)["accountId"])')
curl -s -u "$AUTH" -X POST $SITE/rest/api/3/project -H 'content-type: application/json' -d '{"key":"BURN","name":"Burnrate","projectTypeKey":"software","projectTemplateKey":"com.pyxis.greenhopper.jira:gh-simplified-kanban-classic","leadAccountId":"'$ME'"}'
curl -s -u "$AUTH" -X POST $SITE/rest/api/3/issue -H 'content-type: application/json' -d '{"fields":{"project":{"key":"BURN"},"issuetype":{"name":"Task"},"summary":"Refactor billing module (AI)"}}'
```
Expect project JSON with `"key":"BURN"` and issue `"key":"BURN-1"`. (`gh-simplified-kanban-classic` = company-managed; if rejected use the Jira UI.)

## 3. Attach the validator (UI; REST unverified)
Project settings → Workflows → edit the project's workflow (new editor) → select the transition into Done → Rules → Validators → "Burnrate budget validator" → Update → Publish. Experimental REST (expected to fail per forum): `POST /rest/api/3/workflows/update` with ruleKey `forge:expression-validator`; record result in PROGRESS.md.
Optional A/B: add a second Forge validator in expression form (`expression: issue.properties['burnrate'].verdict != 'over'`) next to the function form, record which works.

## 4. Gate (a): refusal
Push BURN-1 over budget (budget default $5 → first lower it: panel "Set budget" 0.0001, or `set` via panel), send the real payload (step 1), then:
```
curl -s -u "$AUTH" -X POST $SITE/rest/api/3/issue/BURN-1/transitions -H 'content-type: application/json' -d '{"transition":{"id":"<Done id>"}}'
curl -s -u "$AUTH" $SITE/rest/api/3/issue/BURN-1/transitions   # to read the Done id
```
Expect HTTP 400 with errorMessages containing `Burnrate: BURN-1 has spent $0.0002 of its $0.0001 AI budget...`. Then in the panel: request via MCP (step 5), human clicks Approve, retry the transition → HTTP 204.

## 5. Gate (c)/(d): MCP
(c) Backup webtrigger MCP:
```
curl -s -X POST "$MCP_URL" -H "x-burnrate-secret: $SECRET" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
curl -s -X POST "$MCP_URL" -H "x-burnrate-secret: $SECRET" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'     # 5 tools
curl -s -X POST "$MCP_URL" -H "x-burnrate-secret: $SECRET" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"reserve_budget","arguments":{"issueKey":"BURN-1","amountUsd":1}}}'
claude mcp add --transport http burnrate-backup "$MCP_URL" --header "x-burnrate-secret: $SECRET"
claude -p "Use the burnrate-backup get_budget tool for BURN-1" --allowedTools "mcp__burnrate-backup__get_budget"
```
Expect initialize → `serverInfo.name":"burnrate"`, tools/call → `"reservedUsd":1`, claude prints the budget JSON. (The webtrigger MCP does NOT count for the bonus.)
(d) PRIMARY — `rovo:mcp` (the bonus path): 
1. Atlassian Administration → Apps → Sites → burnrate.atlassian.net → Connected apps → Burnrate → enable external MCP tools (expose all 5). **Owner/admin click.**
2. `APPID=$(grep -o 'app/[0-9a-f-]*' manifest.yml | head -1 | cut -d/ -f2)`; `claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/$APPID`; in Claude Code run `/mcp` → burnrate → Authenticate (OAuth 2.1 browser consent, pick the site) — **owner click**.
3. `claude -p "Call burnrate get-budget for BURN-1" --allowedTools "mcp__burnrate__*"` → expect the summary JSON. If tools list is refused ("not allowed to expose its tools") or asUser returns MCP_UNAUTHENTICATED, that is the forum bug 103670/104088: confirm the install is Jira-only, re-toggle, re-consent. Record exact result in PROGRESS.md.
