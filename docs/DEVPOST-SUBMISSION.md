# Burnrate+ — Devpost submission (copy-paste ready)

> **How to use this file:** paste each labelled block into the matching Devpost field. Replace every `[BRACKETED PLACEHOLDER]` before submitting — placeholders mark things that are **not done yet** (production install link, public YouTube URL, final AI-tools list). Do not submit with a placeholder still in place. Status as of 2026-12-22 01:14 EET, from `README.md`, `JUDGES.md`, and `manifest.yml` in this repo.
>
> **Category:** Apps for Software Teams
> **Bonus claimed:** Best app with Atlassian MCP — **only this bonus.** No Teamwork Graph claim. No Rovo agent claim.

---

## Project name

```
Burnrate+
```

## Tagline / one-sentence story

```
Burnrate+ is an Atlassian Forge app for Jira that stops an AI agent before its next tool call when its issue is over its AI budget — the agent reserves through rovo:mcp, real Claude Code cost lands on the ticket, Done is refused while over budget, and only a human can approve more.
```

## Category (select exactly this)

```
Apps for Software Teams
```

## Bonus (select exactly this, and no other bonus)

```
Best app with Atlassian MCP
```

We claim the MCP bonus through the Forge `rovo:mcp` module only. The webtrigger MCP endpoint in this repo is a fallback for local/hook use and is **not** claimed as the bonus. We make no Teamwork Graph claim and no Rovo agent claim: Rovo agent included, production proof pending (in the deployed v2.20.0 manifest; not yet exercised live).

## What it does (paste into "What it does" / description)

```
Burnrate+ is an Atlassian Forge app for Jira (Apps for Software Teams) claiming only Best app with Atlassian MCP, through the Forge rovo:mcp module. No Teamwork Graph claim. No Rovo agent claim.
It stops an AI agent before its next tool call when its Jira issue is over its AI budget: the agent reserves through rovo:mcp, real Claude Code cost lands on the ticket, Done is refused while over budget, and only a human can approve more.
Prove it locally in one command, no Atlassian account: npm run judge (reserve -> measure -> hook deny -> human approve -> Done gate, PASS/REFUSED per step; production handlers, KVS/Jira labelled stand-ins, live proofs in the repo evidence).

Burnrate+ puts a per-issue AI spend budget on a Jira ticket and enforces it at three points.

Sample scenario (labelled sample everywhere it appears): a $2.00 budget, $2.37 spent, the agent asks for +$1.00, a person approves in the Burnrate panel, work resumes.

1. Stop before the next tool call. A Claude Code PreToolUse hook (hooks/burnrate-hook.mjs) checks the issue ledger before each tool call and blocks the tool while the issue is over budget. Verified live 2026-12-21T20:33:20Z on the development install with a hand-run payload on BURN-1 (budget $0.001, spent $0.00449301, permissionDecision: deny). This is a checkpoint between tool calls, not a guarantee against overspend: cost already incurred, and spend still in flight between telemetry exports, can take an issue past its budget before the hook sees it.

2. Reserve before expensive work, through Atlassian MCP. The Forge rovo:mcp module exposes five tools to agents: get-budget, reserve-budget, release-budget, request-increase, spend-report. A reservation above the unreserved remainder is refused, and reservations are refused until a human has set a budget. There is no approve tool — an agent cannot approve its own increase. Verified live via rovo:mcp OAuth 2026-12-21T22:28Z: get-budget, reserve $0.50 (res-2), reserve $5 refused, request-increase $0.25 (inc-1), release.

3. Real cost on the ticket. Claude Code exports OpenTelemetry to the app's otel-ingest webtrigger; each claude_code.api_request event carries cost_usd and request_id. The webtrigger checks the install secret, adds each request's cost once (dedupe window: last 5,000 request/datapoint ids per issue), and consumes open reservations FIFO. The ledger is stored in Forge KVS and mirrored to the burnrate issue property.

4. Done is refused while over budget. A jira:workflowValidator ("Burnrate budget validator") on the Done transition refuses the move while spend is at or above budget — the same exact-budget rule the hook uses. Verified live in Jira 2026-12-21: budget cut to $0.001, Done refused, a human raised the budget, Done passed. The validator fails open if Burnrate itself errors, so an app outage cannot freeze Jira.

5. A person approves. In the Burnrate issue panel, a user with Edit Issues sets the budget or approves an increase; the approver is recorded. An editor cannot approve their own request; a project admin approving their own is the labelled solo-site exception, recorded as selfApproved. Until a human sets a budget the issue is unconfigured: budget $0, reservations refused, the hook denies.

The Jira global page "Burnrate+" has four tabs: Overview, Issues, Activity, Setup. Setup walks a fresh site through generating the install secret in-app, connecting Claude Code and the hook, seeding labelled sample data in one click, and attaching the validator. Backend tests: 187/187 (npm test). No savings or impact figure is claimed; none has been measured.

Expected numbers: Load sample: $2.37 of $2.00, SAMPLE. Reserve $0.50: refused. Done check: refused. Approve +$1.00: budget $3.00. Both checks pass. Clear sample.
```

## Technology requirement explanation (paste into the tech-requirement field)

```
Burnrate+ is an Atlassian Forge app for Jira, built to satisfy the Codegeist technology requirement as follows.

Forge app: manifest.yml declares a Forge app (app id ari:cloud:ecosystem::app/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c, runtime nodejs24.x) with Forge modules only: jira:issuePanel (Burnrate panel), jira:globalPage (Burnrate+ dashboard, Custom UI in static/), jira:entityProperty (the burnrate issue property, with JQL search aliases), jira:workflowValidator (Burnrate budget validator), two webtriggers (otel-ingest for OpenTelemetry cost, mcp-endpoint as a fallback), and the rovo:mcp module below. Ledger state lives in Forge KVS (storage:app). Scopes are minimal and each is used: storage:app, read:jira-work, write:jira-work. The manifest declares no permissions.external, so the app makes no outbound requests. The repo manifest also declares a rovo:agent and a rovo:skill: Rovo agent included, production proof pending; no bonus is claimed for it.

At least one Atlassian product: Jira. The app is Jira-only on purpose — no Confluence modules (Jira+Confluence rovo:mcp installs hit open forum bugs, and Jira-only keeps install simple). It is installed and live-verified on a Jira site, burnrate.atlassian.net (production v2.20.0 deployed 2026-12-22; see honest limits).

Atlassian MCP (the bonus): manifest.yml declares a rovo:mcp module (key burnrate-mcp, name "Burnrate MCP") with five action-backed tools: get-budget (GET), reserve-budget (CREATE), release-budget (UPDATE), request-increase (CREATE), spend-report (GET). External MCP clients connect through Atlassian's Forge MCP gateway (https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c) with OAuth; an admin enables the external MCP tools once per installation (off by default). They were enabled for the development install on 2026-12-21, which is where the OAuth calls below ran. The production install needs Enable tools again; that is not confirmed yet. rovo:mcp calls check Jira permissions: reads need Browse, writes need Edit Issues, and a refusal reveals nothing about the issue. Verified live 2026-12-21T22:28Z on the development install, with development-suffixed tool names: tools/list, get-budget, reserve $0.50 (res-2), reserve $5 refused, request-increase $0.25 (inc-1), release. There is deliberately no approve tool.

Supporting pieces, not claimed as the bonus: a Claude Code PreToolUse hook (hooks/burnrate-hook.mjs, fail-closed by default) that checks the ledger before each tool call, and a secret-authenticated webtrigger fallback MCP endpoint running the same handlers with underscore tool names. The bonus claim rests on rovo:mcp only.
```

## Judge install instructions (paste into the install / try-it field)

> There is ONE signed sharing link (generated once 2026-12-21; regenerating disables it). Before submitting: redeploy production from the current code, then open the link signed out on a site without Burnrate and confirm it installs that production version. Until both are done, do not call it a production link. Delete the bracketed sentence below once confirmed.

```
Install Burnrate+ on your own Jira site (Jira only — do not add Confluence):

[CONFIRM ON A FRESH SITE FIRST] Install link: https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira


App ID: bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c
Owner's live site: burnrate.atlassian.net (production environment)
Repo: https://github.com/mohamedwael201193/burnrate

3-minute judge path, self-serve on a fresh install (no owner pre-seeding, no secret shared outside the repo):

1. Install on your Jira site with the link above, then open the "Burnrate+" global page and follow the Setup tab top to bottom.
2. Setup step 1: a site admin clicks "Generate install secret" in-app (reveal/rotate there; plaintext only in Forge KVS secret storage, hash checked by the webtriggers). No Forge variable or terminal needed.
3. Enable external MCP (needed for the rovo:mcp bonus path; off by default): Atlassian Administration -> Apps -> Sites -> your site -> Connected apps -> Burnrate+ -> Details -> Enable tools. Until then the sign-in page has no site to pick.
4. Connect Claude Code to the MCP tools: claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c — then run /mcp in Claude Code, authenticate, pick the site. Expect tools get-budget, reserve-budget, release-budget, request-increase, spend-report, and no approve tool. (Development installs show environment-suffixed tool names, e.g. request-increase_development.)
5. In Setup, seed the labelled sample data in one click (up to three recent issues that have no Burnrate budget or spend; no Jira comment: $2.00 budget / $2.37 spent / +$1.00 pending, plus two within-budget issues; clear/reset any time), then open that issue's Burnrate panel: the agent stop, a $0.50 reservation and the Done gate run by themselves and refuse. Approve the +$1.00 request and they run again: all allowed. They are dry runs of the real rules on a copy of the ledger. Faster still: open any new issue, open the Burnrate panel and click "Load sample" for the same steps on one screen, then "Clear sample".
6. Attach the validator to Done (manual workflow-editor step, Setup step 5): Project settings -> Workflows -> edit the workflow -> select the transition into Done -> Rules -> Validators -> "Burnrate budget validator" -> Publish. Then try moving the over-budget sample issue to Done: Jira refuses it. Approve +$1.00 in the Burnrate panel (needs Edit Issues; the seeded sample request is unverified, so the approver must be a project admin), and Done succeeds.
7. Hook stop (optional, needs Claude Code): follow the Setup copy blocks to install hooks/burnrate-hook.mjs as a PreToolUse hook and set BURNRATE_MCP_URL / BURNRATE_SECRET / BURNRATE_ISSUE. While the issue is over budget, the agent's next tool call is blocked; get-budget, spend-report, request-increase and release-budget always pass.

No Atlassian account? Play the demo mirror: https://burnrate-mirror.vercel.app. It runs the app's own panel, dashboard and rules in the browser on sample data: the agent is denied, Done is refused, you approve, the ticket closes. It is a mirror, not live Jira. In a terminal, npm run judge proves reserve -> measure -> hook deny -> human approve -> Done gate locally (PASS/REFUSED per step), npm test runs the backend tests (187/187) with captured Claude Code payloads, and JUDGES.md in the repo has a local-harness path. The local harness fakes Jira and is labelled as such; it is not a live Forge site.
```

## Built with (paste into "Built with")

```
Atlassian Forge (jira:issuePanel, jira:globalPage Custom UI, jira:entityProperty, jira:workflowValidator, webtriggers, rovo:mcp), Jira, Forge KVS, Node.js (nodejs24.x), React (Custom UI), OpenTelemetry (OTLP http/json), Claude Code (PreToolUse hook + MCP client)
```

## Try it out / links (paste each into its field)

```
Demo mirror (sample data, not live Jira): https://burnrate-mirror.vercel.app
Landing page: https://burnrate-james32135s-projects.vercel.app
Repo: https://github.com/mohamedwael201193/burnrate
Live site (production environment): https://burnrate.atlassian.net
Install link: [PASTE THE ONE SHARING LINK FROM ABOVE — only after the production redeploy and fresh-site check]
Demo video (public YouTube, under 5 minutes): [PASTE PUBLIC YOUTUBE URL — pending upload; current cut is 2:52 but predates the live hook/OAuth proofs and must be recut before upload, see docs/VIDEO-SCRIPT.md]
```

## Honest limits (paste into challenges / what's next, or keep in description)

```
Honest limits, stated plainly:

- Checkpoint, not a guarantee. The hook blocks the next tool call once the ledger shows over budget; it does not undo cost already incurred, and spend in flight between telemetry exports (60 s default interval) can pass the budget first. Reservations are advisory for the same reason.
- Spend is agent-reported telemetry, secret-authenticated — not unforgeable metering. Claude Code reports cost_usd; the install secret proves the reporter holds the secret, not that the number is true. Anyone holding the secret can post spend to any issue key on that site. The guarantee is narrower and real: once spend is on the ledger, the hook denies, Done is refused, and no agent tool can approve more.
- The hook is opt-in local config. Remove it, or set BURNRATE_FAIL_CLOSED=false, and the stop is gone, leaving after-the-fact unreserved-spend flagging (unreserved spend is flagged on the ledger, never silently accepted as reserved).
- The fallback MCP webtrigger has no Jira user; the shared secret is its only check. The rovo:mcp path checks Jira permissions (Browse for reads, Edit Issues for writes).
- Validator attach is manual (workflow editor; no REST attach is documented). The validator checks the issue budget only, not the project cap, and fails open if Burnrate itself errors.
- rovo:mcp is Preview. External MCP tools are off by default until a site admin enables them, once per installation. On our own production install that step is not confirmed yet, so the OAuth sign-in is verified on the development install only.
- Jira only. Jira+Confluence rovo:mcp installs hit open forum bugs; keep the install Jira-only.
- Environment, plainly: production v2.20.0 deployed 2026-12-22 (commit aa9af12); sharing link installs production. No install secret has been generated on our production site, so its two webtriggers answer 503 on purpose and no agent cost has landed there yet. What production has shown live: Jira refusing Done on BURN-1 at $2.37 of $2.00 (sample data), Done passing on two issues within budget, and JQL.
- JQL search on the burnrate property (burnrateVerdict, burnrateSpentUsd, ...) was verified live in production on 2026-12-22. burnrateVerdict = "over" returned BURN-1 only, on sample data.
- Whole sessions ran on live Forge on the development install (2026-12-22): three real Claude Code sessions were stopped by tiny budgets, at 1.38x to 1.42x; two were approved and finished. The approving person and their Jira permission answers were scripted. The run also found that a stopped agent could not load the ask tool; that is fixed and re-run.
- The stop is late by design. In the first recorded session (local harness, real Claude Code cost, a deliberately tiny $0.0012 budget) the budget was crossed at request 3 and the agent halted at 3.05x the budget, because taking the denial, asking for more and signing off cost five more requests. The multiple is not representative of a normal budget.
- Dashboard screens in the repo/video are the local recording harness (labelled on screen; Jira is faked there, spend is recorded real Claude Code cost at fractions of a cent from short test sessions). Panel budget set/raise, Done refusal/raise/pass, hook deny (hand-run payload), and rovo:mcp OAuth were verified live in Jira on 2026-12-21, on the development install. The $2.00 / $2.37 / +$1.00 figures are one labelled sample scenario, not real spend.
- No savings or impact figure is claimed; none has been measured. One agent session per ticket is the assumed use; residual ledger races around expired-lock takeover are documented in src/transact.js.
```

## AI tools disclosure (placeholder — owner must confirm and complete)

```
[OWNER TO CONFIRM AND COMPLETE BEFORE SUBMITTING — list every AI tool used and what it did. Draft based on README "Use of AI tools":]

Burnrate+ was built with Claude Code. Agents wrote and reviewed parts of the code and docs; the owner directed the work, made the product decisions, and verified the live proofs. [ADD: any other AI tools/models used for code, design, docs, or video, and what each produced. DELETE this bracket once the list is complete and accurate.]
```

## Video

- Script and honesty rules: [`docs/VIDEO-SCRIPT.md`](VIDEO-SCRIPT.md) in this repo.
- Current cut: 2:52, 1920×1080, burned-in captions, no voice track — under the 5-minute limit, **but stale**: it predates the live hook deny (2026-12-21T20:33:20Z), the `rovo:mcp` OAuth proof (2026-12-21T22:28Z), and the design-redo screens. Scenes 1 and 9 must be recut before upload; do not upload this cut as current status.
- YouTube URL: `[PASTE PUBLIC YOUTUBE URL — pending recut + upload by owner]`. Must be public (not unlisted/private) and under 5:00 when pasted.

## Pre-submit sweep (delete nothing above; check every box)

- [x] Production redeployed from the current code (v2.20.0, commit aa9af12; fresh reinstall was verified on v2.11.0).
- [ ] Sharing link click-tested signed out on a fresh Jira site; Load sample, both checks, approve, clear all work there.
- [ ] Video recut (scenes 1 and 9 current), uploaded **public** on YouTube, runtime < 5:00, URL pasted above and opened in a logged-out browser.
- [ ] AI tools disclosure completed by owner; no brackets left anywhere in the form.
- [ ] Category = Apps for Software Teams; bonus = Best app with Atlassian MCP only.
- [ ] Repo link opens publicly; README/JUDGES match the submitted claims.
- [ ] Full checklist green: [`docs/COMPLIANCE-CHECKLIST.md`](COMPLIANCE-CHECKLIST.md).
