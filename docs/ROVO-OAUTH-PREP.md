# Rovo MCP OAuth prep — exact steps for parent browser / user

> **Done 2026-12-21T22:28Z.** The OAuth call this file prepared for was
> verified live on burnrate.atlassian.net, on the **development** install;
> evidence in
> `docs/evidence/ROVO-OAUTH-LIVE.md`. Everything below is the historical plan.
> The production install needs **Enable tools** and a sign-in of its own; neither
> is confirmed yet.

Purpose: complete the one pending live proof — a real `rovo:mcp` OAuth call from
Claude Code against Burnrate — and capture evidence that can replace the
"pending" lines in `README.md` / `JUDGES.md`. Prepared 2026-12-21. No secret
values in this file; none are needed for this path (OAuth, not the shared
secret).

## Known state going in (from README/JUDGES/`docs/evidence/LIVE-PROOF.md`)

- App ID: `bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c` (also in `manifest.yml` `app.id`
  and JUDGES "Links").
- Endpoint: `https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`
  — already probed unauthenticated: HTTP 401 `invalid_token` with a
  `WWW-Authenticate: Bearer realm="…/.well-known/oauth-protected-resource/forge/<app-id>"`
  challenge. The endpoint is live and correctly demanding OAuth.
- External MCP tools were enabled by an admin for the **development install** on
  burnrate.atlassian.net on 2026-12-21 (off by default, once per installation;
  this does not carry over to the production install). Install is Jira-only (required —
  Jira+Confluence installs hit the tool-listing bug, see Failure modes).
- A previous isolated-config attempt got as far as: server added,
  `claude mcp list` → `burnrate: … (HTTP) - ! Needs authentication`. The only
  missing step is the interactive browser consent. No token exists yet.
- Expected tools (hyphen names, from `manifest.yml` `rovo:mcp`):
  `get-budget`, `reserve-budget`, `release-budget`, `request-increase`,
  `spend-report`. There is deliberately **no approve tool**.
- Caller checks in code (`runAction`): reads need Browse on the issue, writes
  need Edit Issues; a refusal reveals no ledger numbers. Reserve is refused
  above the unreserved remainder; reservations expire after 2 hours;
  `request-increase` is capped at $1000 per request and the requester cannot
  approve it.

## Roles

- **User (owner):** does the Atlassian login and consent click himself, in his
  own browser or by taking over the parent browser. Passwords, login codes,
  and tokens are never typed into chat, a task brief, or this repo.
- **Parent agent / browser operator:** runs the CLI commands, opens the consent
  URL the CLI presents, screenshots each state, runs the tool calls, captures
  evidence (below). If a login wall appears, hand the browser to the user for
  that step only, then resume.

## Preconditions (check first, 2 minutes)

1. Confirm BURN-1's current budget state in the Jira panel (or fallback
   `get_budget`) so expected results are known before the OAuth calls. Do not
   assume the sample scenario ($2.00 budget / $2.37 spent / +$1.00 pending) is
   the live state — live proofs used $0.001 / $0.00449301 and a raise to $5.
   Write down: budget, spent, reserved, remaining, verdict.
2. Prefer running this while BURN-1 is **within** budget, and/or in a Claude
   Code session **without** the Burnrate `PreToolUse` hook wired. Reason: the
   hook allowlists only `get-budget`, `spend-report`, `request-increase` and
   `release-budget`; while over budget it will deny `reserve-budget` before the call reaches Atlassian.
   A hook deny is not a `rovo:mcp` failure — do not record it as one.
3. The Atlassian account used for consent must have Browse + Edit Issues on
   BURN-1 (the owner account does). A read-only account will pass
   `get-budget` and fail the writes by design.
4. Decide the test amounts from step 1: a small reserve that fits the
   unreserved remainder (JUDGES path uses 0.50 USD), and an over-ask that
   cannot fit (JUDGES path uses 5 USD — only valid if remaining < 5; scale to
   `remaining + 1` if the live budget is larger). `request-increase` creates a
   real pending request on BURN-1 — use a small amount (e.g. 0.25 USD) with a
   reason that says it is the OAuth proof, and plan to reject/clear it in the
   panel afterwards (the requester cannot approve it; rejection by a human in
   the panel is the clean-up).

## Step 1 — Register the MCP server in Claude Code

Run in a terminal (any directory; default scope is local to that project):

```bash
claude mcp add --transport http burnrate https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c
claude mcp list
claude mcp get burnrate
```

Expected: add succeeds (exit 0); list/get show `burnrate` (HTTP) with
`! Needs authentication`. That status is correct at this point, not an error.

- If `burnrate` already exists from the earlier attempt, either reuse it
  (`claude mcp get burnrate` and check the URL matches exactly) or remove and
  re-add: `claude mcp remove burnrate`, then the add command above.
- Do **not** add the fallback webtrigger URL here and do not attach the
  `x-burnrate-secret` header — that is the separate `burnrate-backup` path and
  does not count for this proof. Hyphen tool names = official path;
  underscore names (`get_budget`) = fallback. If you see underscores, you are
  on the wrong server.

## Step 2 — OAuth consent (browser)

1. Start Claude Code in the same directory: `claude`
2. Run `/mcp`, select **burnrate**, choose **authenticate** (wording may be
   "Authenticate" / "Sign in"). Claude Code opens the Atlassian OAuth consent
   in the browser (or prints a URL — open that exact URL in the parent
   browser; do not construct or edit it).
3. **User logs in** to Atlassian if prompted (owner account; user types
   credentials himself).
4. On the consent screen, **pick the site `burnrate.atlassian.net`** — this
   is the critical choice. Picking any other site installs/authorizes against
   the wrong installation and every later call fails or, worse, succeeds
   against the wrong data. Screenshot the site picker with
   `burnrate.atlassian.net` selected before confirming.
5. Review scopes (expect Jira read/write scopes such as `read:jira-work`,
   `write:jira-work`, plus `offline_access` for refresh; the protected-resource
   metadata also lists Confluence/Compass/Teamwork Graph scopes — their
   presence in the consent list is Atlassian-side metadata, not a Burnrate
   claim). Approve/allow.
6. Browser should show success and return control to Claude Code; `/mcp` now
   shows `burnrate` as connected/authenticated. Screenshot the connected
   state. Never screenshot or copy any token, code, or callback URL
   parameters — if a URL with a code is visible, crop/redact before saving.

## Step 3 — Verify the tools list

In Claude Code, `/mcp` → `burnrate` should list exactly these five tools:

- `get-budget`
- `reserve-budget`
- `release-budget`
- `request-increase`
- `spend-report`

Screenshot the list. Confirm there is no approve tool (that absence is part of
the claim). If the list is empty or errors, stop and go to Failure modes —
do not fall back to the webtrigger and call it this proof.

## Step 4 — Tool calls (in order)

Ask Claude Code each prompt verbatim, one at a time, and keep the full tool
result JSON for evidence. Substitute amounts per Preconditions step 4 if the
live remaining differs from the JUDGES sample.

1. **get-budget**
   > Call the burnrate get-budget tool for issue BURN-1 and show me the full result.

   Expect: `ok: true` with budget/spent/reserved/remaining/verdict matching
   the panel numbers from Preconditions step 1. This is the first official
   `rovo:mcp` call — note the UTC time.

2. **reserve-budget (fits)**
   > Call burnrate reserve-budget for BURN-1 with amountUsd 0.50 and show me the full result.

   Expect: `ok: true` with a reservation id (e.g. `res-…`). Record the id —
   needed for clean-up release.

3. **reserve-budget (refused)**
   > Call burnrate reserve-budget for BURN-1 with amountUsd 5 and show me the full result.

   Expect: refusal (`ok: false`) because it exceeds the unreserved remainder,
   with guidance to call `request-increase` and wait for a human. A refusal
   here is a **pass**.

4. **request-increase**
   > Call burnrate request-increase for BURN-1 with amountUsd 0.25 and reason "rovo:mcp OAuth live proof" and show me the full result.

   Expect: `ok: true`, a pending request id; budget unchanged (no agent
   approval exists). Verify in the Jira panel that the pending request
   appeared, then reject/clear it in the panel as clean-up (requester cannot
   approve; do not approve it just to clear it unless the budget change is
   wanted and a different human approves).

5. **release-budget (clean-up)**
   > Call burnrate release-budget for BURN-1 with reservationId <id from step 2> and show me the full result.

   Expect: `ok: true`, reserved amount drops back. Optionally finish with
   `spend-report` for BURN-1 as a fifth-tool check and final state capture.

## Step 5 — Evidence capture

Save under `.build/` (or wherever the parent directs) a single evidence note,
e.g. `docs/evidence/ROVO-OAUTH-LIVE.md`, containing:

- Date/time (UTC) of consent and of each call; site picked
  (`burnrate.atlassian.net`); account shown only as "owner account" (no email,
  no account ID).
- The exact add command used (URL contains only the public app ID — safe).
- Screenshots: site picker with `burnrate.atlassian.net` selected, `/mcp`
  connected state, five-tools list. Redact/crop any token, code, email, or
  callback parameters before saving.
- Full result JSON for get-budget, reserve (ok), reserve (refused),
  request-increase, release — with amounts, reservation/request ids, verdict.
  These ids and amounts are safe to publish; tokens are not and must not
  appear.
- Before/after panel state (budget/spent/reserved/remaining) and confirmation
  that the test request was rejected/cleared and the reservation released, so
  BURN-1 is left as found.
- One-line verdict: which of the five tools were exercised live via
  `rovo:mcp` OAuth, and anything that failed with its exact error text.

Then, and only then, update the pending claims in the same commit:
`JUDGES.md` header + status table ("Reserve through `rovo:mcp` … not yet
verified live", 3-minute path states, Criteria table) and `README.md` status
row "Agent calls reach the `rovo:mcp` module" + Limitations ("The `rovo:mcp`
OAuth call itself is still pending"). State amounts/times from the evidence,
not from this prep file. If only some tools passed, say exactly which.

## Failure modes (diagnose, do not improvise around)

| Symptom | Likely cause | Action |
|---|---|---|
| `! Needs authentication` persists after consent | Consent completed in a different browser/profile, or callback did not reach Claude Code | Re-run `/mcp` → burnrate → authenticate; complete consent in the browser the CLI opened; check the success page actually loaded. |
| Tools list empty / "not allowed to expose its tools" | External MCP not enabled for the site, or Jira+Confluence install bug (forum 103670/104088) | Atlassian Administration → Apps → Sites → burnrate.atlassian.net → Connected apps → Burnrate → enable external MCP tools; confirm install is Jira-only (no Confluence). Re-authenticate after toggling. |
| `MCP_UNAUTHENTICATED` on tool call (asUser) | Known forum bug class on some installs; or wrong site picked at consent | Confirm consent site was `burnrate.atlassian.net`; re-authenticate and pick it explicitly; confirm Jira-only install. Record exact error; do not claim the proof. |
| Calls succeed but numbers don't match BURN-1 panel | Wrong site authorized, or fallback server used (underscore tool names) | Check tool names are hyphenated; `claude mcp get burnrate` URL must be the `mcp.atlassian.com/forge/<app-id>` URL; re-consent picking `burnrate.atlassian.net`. |
| `get-budget` works, writes refused with no numbers | Consent account lacks Edit Issues on BURN-1 (by design: refusal reveals nothing) | Use the owner account, or grant Edit Issues; retest. This is correct behaviour, not a bug. |
| `reserve-budget` denied before any network call, hook message shown | `PreToolUse` hook active and issue over budget (only get-budget, spend-report, request-increase and release-budget are allowlisted) | Retest within budget or without the hook wired (Preconditions step 2). Record as hook behaviour, not `rovo:mcp` failure. |
| Reserve of the "fits" amount refused | Live remaining is smaller than assumed (spend landed since precondition check, or an earlier reservation is still open) | Re-run `get-budget`, recompute amounts from actual remaining, retry once. Note the amounts actually used in evidence. |
| `request-increase` refused | Amount over $1000 cap, or invalid issue key | Use a small amount and exact key `BURN-1`. |
| OAuth consent offers no site picker / wrong account | Browser already signed in to another Atlassian account | User signs in with the owner account in that browser profile, then restart authenticate. Never share credentials with the agent to "fix" this. |
| 401 `invalid_token` when probing the endpoint with curl | Expected without a token — this is the healthy state | Not a failure. Do not try to extract the OAuth token from Claude Code config to curl with it; the proof is the Claude Code tool call. |

## Hard rules

- No tokens, codes, passwords, or the `BURNRATE_SECRET` value in chat, task
  text, screenshots, evidence files, or git — ever. If one is accidentally
  captured, delete the capture, and treat the credential as exposed
  (re-authenticate / rotate as applicable) before proceeding.
- The fallback webtrigger path (underscore names, shared secret) is never
  presented as the `rovo:mcp` proof or the MCP bonus path.
- If consent cannot be completed (login wall, site missing, admin toggle
  unavailable), stop, record the exact blocker and screenshot, and leave the
  README/JUDGES "pending" lines unchanged. An honest pending beats a
  borrowed proof.
