# Burnrate+ trust model

[Setup](SETUP.md) · [Architecture](ARCHITECTURE.md) · [Evidence](EVIDENCE.md) · [README](../README.md)

What stops an agent, what does not, and what the app stores.

Production runs v4.1.0, deployed from this repository on 23 December 2026.

> [!IMPORTANT]
> **No agent tool can approve budget.** The six MCP tools can read, reserve, release and *ask* — approval exists only as a human click in the Jira panel, checked against Jira permissions. Spend is agent-reported OpenTelemetry, secret-authenticated: once spend is on the ledger, Burnrate denies the next tool call while the hook is installed, refuses Done and keeps approval human-only. Reported cost can be false, so it is checked against what your gateway or provider signs that it billed. Without that receipt it stands as reported.

## Trust model

### What stops what

| What holds | Residual risk / limits |
|---|---|
| No approve tool exists for agents; approval is a human panel click, Edit-Issues checked, approver recorded | The hook is local config: remove it and the stop is gone. The Done rules remain |
| Self-approval refused; unverified-identity requests need a project admin (or a Jira admin who can see the project); labelled solo-admin exception recorded as `selfApproved` | Spend is agent-reported telemetry: the secret proves the reporter holds it, not that the number is true. The provider's receipt is what checks it |
| Ingest and fallback MCP fail closed: missing or wrong secret 401, constant-time hash compare, and `PROJECT_NOT_ALLOWED` for every issue outside the secret's own project | A secret opens one project. Its holder can post cost to any issue of that project. Where tickets are required, cost with no ticket is held, not counted, but held money still counts against the budget |
| Dashboard lists only issues the viewer can browse; MCP reads need Browse, writes need Edit; refusals reveal nothing | The hook needs a reservation before work by default, but a reservation does not cap a request, and cost arrives after it, so an issue can cross before the hook sees it |
| No external egress (`manifest.yml` declares no `permissions.external`); prompts, code and file contents are never stored | Ledger concurrency is serialized per issue with a KVS lock; a dead instance's lock goes to exactly one taker, and a save is refused if another landed since the read. What is left: a project-cap lock holder that freezes for over 20 seconds and wakes has no counter to stop it (`src/transact.js`) |
| Done refused, wherever AI work was planned or done, unless the issue has a valid signed receipt: cost metered against a ticket, or a person's confirmation. Also refused over budget, over the project cap, and when Burnrate cannot check | A Jira admin puts the gate on and can take it off. No setting lets an outage through. By default, an agent that never contacts Burnrate on a ticket with no budget goes unnoticed, unless a provider receipt names it; the **Every issue** setting closes that. A confirmation is a person's word |
| A cost is confirmed by a project admin, never by the account the agent worked under. So an agent with its user's Edit permission cannot confirm its own $0, or re-seal a record somebody altered | On a site with one admin nobody qualifies, so a site admin can turn on single-user mode. Then the same person may confirm, and the record says so. Two people can still agree to write down a wrong number |
| Setup runs only a script whose SHA-256 the app carries, and installs only a hook and gate whose hashes that script carries | It protects against a changed download, not against somebody who can change the app itself. A file already in the folder is kept, and reported when it differs |
| Every stored ledger carries an HMAC-SHA256 made in Forge, over the whole record: amounts, names, history and settings; the key is in encrypted secret storage and no function returns it | It shows a record was changed outside the app. It does not prove a reported cost is true. A counter kept beside each record shows when an older one was put back or the record was deleted; somebody who can write to the app's storage could put back both. Records from before v4.1 have no counter until their next change. Records signed by an earlier version cover fewer fields until their next change |
| The provider's bill is signed with an Ed25519 key that stays on your gateway. Burnrate holds the public half, a site admin sets it, and an older receipt sent again is refused | It covers what passed the gateway or your organisation's keys. One key per ticket ties cost to a ticket; with one shared key, the total is the gateway's and the split is the word of the agent's machine. Whoever holds the private key can sign anything |
| Done is refused when the bill is more than was reported, beyond a cent or 5%, on every site with a key. A person cannot confirm it away with a smaller number | Inside that tolerance nothing is said. A person can count the cost without asking why it was not reported; their name is on it |
| Strict verification: Done also waits for a receipt newer than the agent's last work, and at most 24 hours old | Off by default. If the receipt job stops, nothing closes until it runs again or a site admin turns this off. An agent that never contacted Burnrate has no last work to compare, so only its bill gives it away |
| One reported amount over $10,000 (a site admin can lower it) is set aside: not spent, not held, and Done on that issue waits for a person | Many amounts under the limit still add up, and count toward the project's cap |
| A one-time ticket binds a reservation to one session, and is refused without the account ID that reserved it, or with another | It proves who reserved and for which issue, not that the amount is true. An account ID is not a secret |

## What Burnrate+ cannot do

- **Promise a hard limit in every setup.** With the hook alone, spend already on its way still lands: $0.03 to $0.13 over on budgets of $0.20 to $0.40. The gate closes that for Claude Code started through it. It can still be passed by web search results, a prompt cache entry that expires early, or another machine spending on the same ticket at the same moment. A Claude model it has no price for is held at the dearest Claude rate; any other unknown model is refused.
- **Stop an agent that has neither hook nor gate.** Both are local. Without them, only Done is left: on a ticket with a budget it waits for a project admin.
- **See spend on a private API key.** It is in no log your organisation has.
- **Check reported cost without a provider key.** Then it stands as reported, and an agent that goes quiet after a valid receipt leaves no trace. `npm run reconcile` still compares totals with an export you download.
- **Know the bill sooner than the provider does.** A gateway's log is minutes behind, Anthropic's cost API usually hours, OpenAI's a day. Without strict verification, a ticket can close before the bill arrives; the gap then shows in the panel, the comment and JQL (`burnrateStatus = "under-reported"`).
- **Show a saving.** None has been measured.

## Can it go over?

> [!NOTE]
> **Can it go over? Measured, not promised.** Start Claude Code through the [gate](evidence/GATE-SESSION.md) and each request is priced first; one the ticket cannot pay for is not sent. In seven runs of the same refactor, on $0.20 to $0.40, none ended over. With the hook alone the stop is late, because cost arrives after each request. We gave a real agent the same 14-file refactor on five budgets. On $0.20 to $0.40 it ended [$0.03 to $0.13 over](evidence/BILLING-SESSION.md): once its next command was denied, once it wound down at 80% and asked, and **twice it finished the job in a few large requests before the hook could see the cost**. Done was refused all four times. On test budgets under one cent, sessions ended at 1.2× to 3.05× their limit; `npm run replay` recomputes the 3.05×. The project's notes changed by a line or two between runs, and the $0.40 run was asked for one file per step, which is why it was caught in time. [Try to break it](#try-to-break-it) lists what gets past us.

## Try to break it

| Attempt | What happens |
|---|---|
| Spend everything in one huge answer | Started through the gate: the answer is capped at what the ticket can pay, or not sent. With the hook alone: **gets past**, by $0.13 at worst in our runs, and Done is refused |
| Delete the hook | **Gets past the stop.** On a ticket with a budget or a reservation, Done is still refused: it waits for a project admin who is not the agent's own account. If the provider billed it, that person cannot confirm $0 |
| Report $0.01 for $4.50 of work | Done is refused with both figures, once the provider's receipt is in. The missing $4.49 also counts against the budget, so the next reservation is refused |
| Forge, change or replay a provider receipt | Refused: `BAD_SIGNATURE`, or `STALE_RECEIPT` for an older one |
| Turn telemetry off | No cost reaches the ledger. If the agent reserved, Done waits for a person to confirm. If it never reserved but the ticket has a budget, Done says there is no receipt and waits too. The amount is what that person types |
| Use the secret of one project on another | Refused: `PROJECT_NOT_ALLOWED`, for reading, cost, stops and tickets |
| Confirm $0 as an editor, or from the agent's own account | Refused. It needs another project admin, or single-user mode |
| Work on a ticket with no budget and never contact Burnrate | **Gets past** by default. Refused with the **Every issue** setting, or once a provider receipt names the ticket |
| Serve a changed setup script, hook or gate | Not run and not installed: the SHA-256 differs |
| Report a false cost with the agent secret | With no ticket, on a site that requires them: held. With tickets optional: counted, and Done waits for a person. From a session that holds a ticket: **accepted**, until a provider receipt says otherwise |
| Put an older stored record back, or delete it | Done is refused: the counter beside it says a newer one existed |
| Report $1,000,000,000,000,000 to shut a whole project under its cap | `COST_OUT_OF_RANGE`. Only that issue waits for a person |
| Use somebody else's ticket | Refused: `TICKET_NO_ACTOR` or `TICKET_WRONG_ACTOR`. Somebody who also knows the account ID, and holds the secret, **gets past** this |
| Edit the stored record, or copy a receipt from another issue | The signature does not match, for any field. Done is refused until a project admin checks and confirms |
| Write "ready, $0" into the Jira issue property | JQL and the workflow condition believe it until the next write. The validator ignores it, and `reconcile-status` reports the difference |
| Two issues reserve the last of a project cap at once | One gets it. Reservations in a capped project take turns |
| Take storage down, or delete the signing key | Done is refused |
| Agent approves its own request | Refused. The approver comes from the Forge context; a name sent in the payload is ignored |
| Call an approve or set-budget tool | There is none: unknown tool, JSON-RPC -32602 |
| Name a server `burnrate-evil` to use the always-allowed tools | Checked like any other tool. Server names match exactly |
| Replay the same telemetry | Counted once, within the last 5,000 ids per issue |
| Cut the network to the budget check | Tool calls are denied. `BURNRATE_FAIL_CLOSED=false` turns that off |

`npm run attacks` runs 59 such attempts against the app's Forge entry points, with storage and Jira replaced by stand-ins and no hook present. `npm test` also removes 33 protections one at a time and checks that the suite notices. Six of them, about provider receipts, were also run on live Forge on 23 December ([record](evidence/PROVIDER-LIVE.md)), and so were the wrong project, the two confirmations and the changed record ([record](evidence/V4-LIVE.md)); the rest were not. `npm test` covers the other refusals in this table; `node scripts/rogue-agent-drill.mjs` runs the approval, Done and missing-tool attempts end to end.

## Data stored and the secret

**Stored per issue** (one KVS key, `ledger:<KEY>`): budget, spent, reservations (id, amount, remaining, status, reserver label), spend events (model, cost, tokens), session totals keyed by Claude Code session id, recent request/datapoint ids for dedupe, increase requests (amount, reason up to 500 chars), approver account id, a hash of each ticket and idempotency key, a shortened hash of the bound session, held cost rows, and confirmations (account id, amount, time, note). The site settings are one more record, with the account id of who changed them. A signature and a counter are stored with each ledger, and the time of its last write. The `burnrate` issue property mirrors the summary and that signature for JQL.

**Not stored:** prompts, responses, code, file contents. The parser reads only the fields named in `src/otel.js`; account/email telemetry attributes are not read; test fixtures are redacted.

**Secret:** one per project, `br1.<PROJECT>.…`, made in the app by a site admin (Setup tab), stored in Forge's encrypted secret storage and checked by SHA-256 hash; replacing or removing it works at once. Secrets from before v4 and the old `BURNRATE_SECRET` Forge variable open nothing. Webtrigger URLs are public; the secret is the only check on them, and replies there carry no account IDs.

The [privacy policy](../PRIVACY.md) lists what is stored and for how long.

## Limitations

- **The hook alone is a checkpoint, not a guarantee.** Spend arrives after each request, so an issue can cross its budget before the hook or validator sees the cost. The gate checks before the request instead, for Claude Code started through it; [what can still pass it](evidence/GATE-SESSION.md#what-can-still-pass-it).
- **Agent-reported spend.** Telemetry is secret-authenticated, not unforgeable metering; provider receipts check it.
- **One receipt-signing key per site**, and a receipt counts for the whole site. Two gateways need one job that reads both. Unreserved spend is flagged, or held where tickets are required.
- **The gate sits on a workflow.** Projects that share one share the gate, and the app asks before that. `gateLastSeenAt` records when it last ran, which is not proof it is still attached. When Burnrate cannot check, Done is refused.
- **Project cap:** reservations in a capped project take turns through a KVS lock, with the caveat above; ingest spend records even past the cap, then the hook stops further calls. Dashboard totals count only issues the viewer can browse.
- **Dedupe bounds:** last 5,000 hashed request/datapoint ids and 1,000 sessions per issue; older replays would recount. Id-less log events always count. Cumulative high-water marks are not pruned.
- **Caps:** 100 open reservations / 3 pending requests per issue refuse new ones until cleared; open items are never evicted. Forecast suppressed until ≥3 events over ≥1 day and ≥$0.05.
- **Sample data** is labelled, included in totals/verdict until cleared, needs admin + untouched issue; clearing restores the pre-seed budget exactly.
- **Confluence is optional, and one step matters.** Atlassian's gateway once refused `rovo:mcp` tools of apps on both Jira and Confluence (hackathon forum, thread 46161). The working setup that developers report there is an `app.compatibility` block in the manifest, one shared installation, and switching the app's tools off and on once after an upgrade. Burnrate has the block, asks only for Jira scopes, and on our site Jira and Confluence share one installation. Nobody has called its tools over OAuth since the macro was added, so this is not confirmed for Burnrate. The app cannot go back to Jira only while it is installed on both.
- **The gadget has an end date.** Atlassian has announced that the `jira:dashboardGadget` module is deprecated by May 2027. `rovo:mcp` is Preview; external MCP is off until an admin enables it. The fallback endpoint has no Jira user: the project's secret is its only check.
- **Runtime** `nodejs24.x`; webtrigger payloads seen so far are ~1–8 KB.
