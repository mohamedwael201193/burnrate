# Burnrate+ architecture

[Setup](SETUP.md) · [Trust](TRUST.md) · [Evidence](EVIDENCE.md) · [README](../README.md)

One Forge app for Jira, one signed ledger per issue, an optional Confluence macro.

Production runs v4.1.0, deployed from this repository on 23 December 2026. The architecture image predates tickets and provider receipts.

## Diagrams

<img src="screens/identity-architecture.png" alt="Architecture: the hook, the agent tools and Claude Code telemetry reach one ledger per issue in the Forge app; the ledger feeds the Done validator, the issue panel and the dashboard in Jira" width="100%">

```mermaid
flowchart LR
    subgraph Clients
        CC[Claude Code]
        HK[PreToolUse hook]
        HU[Human in Jira]
    end
    subgraph Forge["Forge app"]
        MCP[rovo:mcp tools]
        WT[webtriggers: otel-ingest, mcp-endpoint]
        RES[panel + dashboard resolvers]
        VAL[Done workflow validator]
        LED[(Signed KVS ledger per issue)]
        RO[gadget + macro resolvers, read-only]
        AUT[Automation actions]
    end
    subgraph Jira
        PROP[issue property burnrate]
        WF[Done transition]
        GAD[Dashboard gadget]
        RULE[Automation rule]
    end
    CONF[Confluence macro]
    GW[Your LLM gateway or provider log] -->|Ed25519 receipt| WT
    CC --> MCP --> LED
    CC --> WT --> LED
    HK --> WT
    HK -->|redeem ticket| WT
    HU --> RES --> LED
    LED --> PROP
    WF --> VAL --> LED
    GAD --> RO --> LED
    CONF --> RO
    RULE --> AUT --> LED
```

## How it works

```mermaid
sequenceDiagram
    autonumber
    actor Human
    participant Agent as Claude Code
    participant Hook as PreToolUse hook
    participant Forge as Forge app (KVS ledger)
    participant Jira
    participant Gateway as LLM gateway job
    Human->>Forge: set issue budget in panel (Edit Issues)
    Agent->>Forge: get-budget / reserve-budget (rovo:mcp)
    Forge-->>Agent: reserved with a one-time ticket, or refused
    Hook->>Forge: redeem ticket for this session (PostToolUse)
    Agent->>Forge: OTLP api_request (cost_usd, request_id)
    Forge->>Jira: mirror summary to issue property "burnrate"
    Agent->>Hook: next tool call
    Hook->>Forge: verdict?
    Forge-->>Hook: over budget
    Hook-->>Agent: permissionDecision: deny
    Agent->>Forge: request-increase (allowlisted, cannot spend)
    Human->>Forge: Approve +$X in panel (human only)
    Note over Hook,Forge: budget rises, hook lets work resume
    Human->>Forge: Confirm spend, if cost is missing or held
    Gateway->>Forge: signed receipt: billed cost per issue
    Agent->>Jira: move to Done
    Jira->>Forge: workflow validator
    Forge-->>Jira: refuse unless a valid signed record covers the cost and the bill
```

<sub>Exact-budget rule: an issue that has spent its budget is exhausted, and the verdict, the hook and the Done validator all use that one rule. The project cap is separate: it stops the hook, and Done on issues agents worked on. Done also needs a signed receipt: cost metered against a ticket, or a person's confirmation. That applies where AI work was planned or done, or to every issue if a site admin says so. A reservation is required by default ([the rule](SETUP.md#the-reservation-rule)); the hook is a checkpoint between tool calls, not a guarantee against cost already incurred.</sub>

## One meter

<img src="readme/meter-anatomy.png" alt="Meter anatomy: yellow ticks are spent, half-height blue ticks are held and not spent, the post is 100 percent of budget, red is past the limit" width="100%">

Yellow ticks are spent, half-height blue ticks are reserved and not spent, the post is 100% of budget, and red is past it. The same geometry renders in the panel, the dashboard and the landing, so the state reads identically everywhere.

<img src="readme/flow.png" alt="Five-beat flow: reserve, spend, stop, ask, approve" width="100%">

Five beats: reserve → spend lands → hook stops → agent asks → human approves. The agent can do four of them; the fifth is structurally human-only.

## Modules

- `manifest.yml` — modules, scopes, runtime; no external egress
- `src/budget.js` — pure ledger: reserve, release, spend, verdict, approve, cheapest unblock inputs
- `src/otel.js` / `src/ingest.js` — OTLP parsing, webtrigger handlers, secret check
- `src/resolvers.js` — panel/dashboard resolvers, validator, permission checks
- `src/done.js` — the one Done rule; validator, dry run, `reconcile-status`, Automation, gadget and JQL status all ask it
- `src/secret.js` — the agent secret: one per project, checked against its hash, opens nothing outside that project
- `src/advice.js` — the `advice` on every tool reply · `src/glance.js` — the badge in the issue's right-hand column
- `src/receipt.js` — signs every ledger on write, over the whole record, and checks it on read; the key stays in Forge secret storage
- `src/provider.js` — checks the provider's signed receipts, and how far its log has been read · `connectors/provider-receipt.mjs` — makes them, next to your gateway
- `src/workflow.js` — puts the gate on a Jira workflow and takes it off · `src/demo.js` — the guided demo · `src/jira-admin.js` — the Jira calls behind both
- `src/project.js` — project caps, and the lock that keeps two issues from both taking the last of one
- `src/property.js` — the `burnrate` issue property for JQL, written on every change, repaired hourly
- `src/audit.js` — read-only data for the gadget and the Confluence macro · `src/automation.js` — the two Automation actions
- `src/index.js` — Forge wiring and KVS
- `src/transact.js` — per-issue transactions: in-process chain + cross-instance lock, taken over by compare-and-set when its holder died
- `src/unblock.js` — cheapest-unblock pricing
- `src/ticket.js` — one-time spend tickets · `src/settings.js` — the five site settings · `src/privacy.js` — account ID reporting and erasure
- `scripts/reconcile.mjs` — reported cost against a downloaded provider export
- `hooks/burnrate-gate.mjs` — prices each request before it is sent · `hooks/burnrate-hook.mjs` — the stop between tool calls · `hooks/burnrate-setup.mjs` — connects a project folder in one command
- `skills/budget-guard/` — skill for the Rovo agent (production proof pending)
- `static/` — Custom UI: panel, dashboard, gadget, macro and its settings, two Automation forms; landing, identity
- `scripts/attacks.mjs` — the attack suite, through `src/index.js` · `scripts/manifest-check.mjs` — offline manifest check · `scripts/pins.mjs` — writes the SHA-256 of each download into the files that check it
- `test/` — 490 tests + redacted captured payloads · `docs/evidence/` — live-proof captures

## Repo map

| Path | What is in it |
|---|---|
| `manifest.yml` | Forge modules, scopes, runtime |
| `src/` | The app: ledger, ingest, resolvers, MCP |
| `connectors/` | The job that signs what your gateway or provider billed |
| `hooks/` | The hook, the gate and the setup command |
| `skills/budget-guard/` | Skill for the Rovo agent |
| `static/` | Custom UI for every surface, landing page, demo mirror |
| `scripts/` | Judge path, replay, local harness, screenshot and page builders |
| `test/` | Tests and redacted captured payloads |
| `docs/` | These documents and [evidence captures](evidence/README.md) |

## MCP tools

Defined in `manifest.yml` under `rovo:mcp`. Agents see these names (the Forge MCP gateway may suffix the environment, e.g. `get-budget_development`).

| Tool | Verb | What it does | Writes |
|---|---|---|---|
| `get-budget` | GET | Budget, spent, reserved, remaining, verdict, cheapest unblock | no |
| `reserve-budget` | CREATE | Reserves USD from the unreserved remainder; refused if it does not fit or no human set a budget. Takes an optional `idempotencyKey`; through `rovo:mcp` it returns a one-time ticket | reservation |
| `release-budget` | UPDATE | Releases the unused part of your reservation (owner identity; humans can release any in the panel) | reservation |
| `request-increase` | CREATE | Asks a human for more; max 3 pending per issue, identical asks deduped | request |
| `spend-report` | GET | Totals, open reservations, recent events, requests, unreserved-spend flags | no |
| `reconcile-status` | GET | What Done would answer and why, whether the signed record is intact, and whether Jira's copy of the figures still matches it. Shows reported beside verified cost | no |

A refusal is data, not only a sentence. Every refused call carries a stable `code` and a `nextAction` beside the `reason`, for example `OVER_BUDGET` → `request_increase`, `PROJECT_CAP` → `ask_project_admin`, `TOO_MANY_PENDING` → `wait_for_human` (full list: `REFUSALS` in `src/budget.js`). Both MCP paths return it. Every reply, refused or not, also carries `advice`: `{reasonCode, fixHint, allowedNextTools}`, with tool names spelled the way that server spells them. An empty list means no tool helps and the agent should stop. The fallback also sends `structuredContent` and tool annotations. Annotations are hints for the client; the refusals are enforced on the server.

There is no approve tool. A person approves in the issue panel. `rovo:mcp` is the MCP server of this app. The `mcp-endpoint` webtrigger is there for the hook and the receipt job, which cannot sign in to Atlassian: budget reads, stops, ticket redemption, signed receipts. It also answers the same tools with underscore names, and does not count as the MCP path: it has no Jira user, so its secret opens one project, account IDs are left out of its replies, and it refuses to reserve where tickets are required (`ATLASSIAN_MCP_REQUIRED`).

JQL (verified live in production 2026-12-22): `burnrateVerdict = "over"`, `burnrateSpentUsd > 2`, `burnrateRemainingUsd < 0`.

Since v2.27.0, answering on production on 2026-12-23: `burnrateStatus` (`ready`, `under-reported`, `over-budget`, `over-project-cap`, `unreported`, `held`, `no-ticket`, `no-receipt`, `provider-pending`, `not-in-provider-log`, `record-altered`, `out-of-range`, `cannot-check`), `burnrateSpendUsd`, `burnrateOverCap = "yes"` and `burnrateUnreported = "yes"`. Jira cannot index a boolean, so those two are text. An issue Burnrate has never written to has no property, so no value of these fields finds it. The property is a copy. Anyone who can edit an issue can change it, so nothing in Burnrate decides from it. The one reader is the optional workflow condition, which only hides a transition.

## Scopes

`storage:app`, `read:jira-work`, `write:jira-work`, `report:personal-data` for the weekly account-ID report, and `manage:jira-configuration` for the button that puts the gate on a workflow. Jira itself decides whether the person may change it. The Confluence macro needs no Confluence scope: it reads Jira as the person looking at the page. No external egress: `manifest.yml` declares no `permissions.external`.
