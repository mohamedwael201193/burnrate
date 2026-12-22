# Burnrate+ trust model

[Setup](SETUP.md) · [Architecture](ARCHITECTURE.md) · [Evidence](EVIDENCE.md) · [README](../README.md)

What stops an agent, what does not, and what the app stores.

> [!IMPORTANT]
> **No agent tool can approve budget.** The five MCP tools can read, reserve, release and *ask* — approval exists only as a human click in the Jira panel, checked against Jira permissions. Spend is agent-reported OpenTelemetry, secret-authenticated: once spend is on the ledger, Burnrate denies the next tool call while the hook is installed, refuses Done and keeps approval human-only. It is not unforgeable metering. Full trust model below.

## Trust model

### What stops what

| What holds | Residual risk / limits |
|---|---|
| No approve tool exists for agents; approval is a human panel click, Edit-Issues checked, approver recorded | The hook is opt-in local config — remove it and the stop is gone, leaving after-the-fact unreserved-spend flagging |
| Self-approval refused; unverified-identity requests need a project admin (or a Jira admin who can see the project); labelled solo-admin exception recorded as `selfApproved` | Spend is agent-reported telemetry: the secret proves the reporter holds it, not that the number is true |
| Ingest and fallback MCP fail closed: no secret 503, wrong secret 401, constant-time hash compare | Anyone holding the install secret can post spend to any issue key on that site |
| Dashboard lists only issues the viewer can browse; MCP reads need Browse, writes need Edit; refusals reveal nothing | Reservations are advisory by default, and telemetry lags the export interval, so an issue can cross before the hook sees it |
| No external egress (`manifest.yml` declares no `permissions.external`); prompts, code and file contents are never stored | Ledger concurrency is serialized per issue with a KVS lock; expired-lock takeover races remain, documented in `src/transact.js` |
| Done validator fails open if Burnrate itself errors — an outage cannot freeze Jira | Validator attach is a manual admin step in the workflow editor |

## What Burnrate+ cannot do

- **Promise a hard limit in every setup.** With the hook alone, spend already on its way still lands: $0.03 to $0.13 over on budgets of $0.20 to $0.40. The gate closes that for Claude Code started through it. It can still be passed by web search results, a prompt cache entry that expires early, or another machine spending on the same ticket at the same moment. It refuses models whose price it does not know.
- **Stop an agent that has neither hook nor gate.** Both are local. Without them, only the Done gate and the unreserved-spend flag are left.
- **See spend nobody reports**, or prove that a reported number is true.
- **Hold a project cap at Done.** The Done gate checks the issue budget only, and it lets Done through if Burnrate itself errors.
- **Show a saving.** None has been measured.

## Can it go over?

> [!NOTE]
> **Can it go over? Measured, not promised.** Start Claude Code through the [gate](evidence/GATE-SESSION.md) and each request is priced first; one the ticket cannot pay for is not sent. In seven runs of the same refactor, on $0.20 to $0.40, none ended over. With the hook alone the stop is late, because cost arrives after each request. We gave a real agent the same 14-file refactor on five budgets. On $0.20 to $0.40 it ended [$0.03 to $0.13 over](evidence/BILLING-SESSION.md): once its next command was denied, once it wound down at 80% and asked, and **twice it finished the job in a few large requests before the hook could see the cost**. Done was refused all four times. On test budgets under one cent, sessions ended at 1.2× to 3.05× their limit; `npm run replay` recomputes the 3.05×. The project's notes changed by a line or two between runs, and the $0.40 run was asked for one file per step, which is why it was caught in time. [Try to break it](#try-to-break-it) lists what gets past us.

## Try to break it

| Attempt | What happens |
|---|---|
| Spend everything in one huge answer | Started through the gate: the answer is capped at what the ticket can pay, or not sent. With the hook alone: **gets past**, by $0.13 at worst in our runs, and Done is refused |
| Delete the hook | **Gets past the stop.** Reported spend still lands and is flagged as unreserved, and Done is still refused over budget |
| Turn telemetry off | **Invisible to us.** No cost reaches the ledger, so nothing trips. The panel says no cost has been reported instead of showing $0.00 as free |
| Report a false cost with the install secret | **Accepted.** The secret proves who holds it, not that the number is true |
| Agent approves its own request | Refused. The approver comes from the Forge context; a name sent in the payload is ignored |
| Call an approve or set-budget tool | There is none: unknown tool, JSON-RPC -32602 |
| Name a server `burnrate-evil` to use the always-allowed tools | Checked like any other tool. Server names match exactly |
| Replay the same telemetry | Counted once, within the last 5,000 ids per issue |
| Cut the network to the budget check | Tool calls are denied. `BURNRATE_FAIL_CLOSED=false` turns that off |

`npm test` covers the refusals in this table; `node scripts/rogue-agent-drill.mjs` runs the approval, Done and missing-tool attempts end to end.

## Data stored and the secret

**Stored per issue** (one KVS key, `ledger:<KEY>`): budget, spent, reservations (id, amount, remaining, status, reserver label), spend events (model, cost, tokens), session totals keyed by Claude Code session id, recent request/datapoint ids for dedupe, increase requests (amount, reason up to 500 chars), approver account id. The `burnrate` issue property mirrors the summary for JQL.

**Not stored:** prompts, responses, code, file contents. The parser reads only the fields named in `src/otel.js`; account/email telemetry attributes are not read; test fixtures are redacted.

**Secret:** generated in-app by a site admin (Setup tab), stored in Forge KVS secret storage, checked by SHA-256 hash; rotate revokes immediately. A legacy `BURNRATE_SECRET` Forge variable is still accepted if set — delete it to fully rotate. Webtrigger URLs are public; the secret is the only check on them.

The [privacy policy](../PRIVACY.md) lists what is stored and for how long.

## Limitations

- **The hook alone is a checkpoint, not a guarantee.** Spend arrives after each request, so an issue can cross its budget before the hook or validator sees the cost. The gate checks before the request instead, for Claude Code started through it; [what can still pass it](evidence/GATE-SESSION.md#what-can-still-pass-it).
- **Agent-reported spend.** Telemetry is secret-authenticated, not unforgeable metering. Unreserved spend is flagged, never silently accepted.
- **Manual validator attach** in the workflow editor; `gateLastSeenAt` records when it last ran — "attached" means it has run, not proof it is still attached. The validator checks the issue budget only, not the project cap, and fails open on app error.
- **Project cap races:** two issues reserving concurrently can jointly pass the cap; ingest spend records even past the cap, then the hook stops further calls. Dashboard totals count only issues the viewer can browse.
- **Dedupe bounds:** last 5,000 hashed request/datapoint ids and 1,000 sessions per issue; older replays would recount. Id-less log events always count. Cumulative high-water marks are not pruned.
- **Caps:** 100 open reservations / 3 pending requests per issue refuse new ones until cleared; open items are never evicted. Forecast suppressed until ≥3 events over ≥1 day and ≥$0.05.
- **Sample data** is labelled, included in totals/verdict until cleared, needs admin + untouched issue; clearing restores the pre-seed budget exactly.
- **Jira only.** A thread on the hackathon forum (46161) reports that Atlassian's gateway refused `rovo:mcp` tools to apps on both products; staff confirmed it and said a fix was rolling out. We have not tested whether it has reached everyone. `rovo:mcp` is Preview; external MCP is off until an admin enables it. The fallback endpoint has no Jira user — the secret is its only check.
- **Runtime** `nodejs24.x`; webtrigger payloads seen so far are ~1–8 KB.
