# Burnrate+ setup

[Trust](TRUST.md) · [Architecture](ARCHITECTURE.md) · [Evidence](EVIDENCE.md) · [README](../README.md)

Install the app in Jira, connect Claude Code, and change the settings.

Production runs v4.1.0, deployed from this repository on 23 December 2026.

## Setup for admins

Install it in Jira. Confluence is optional and only adds the audit macro (see [Limitations](TRUST.md#limitations)).

1. **Install.** Use the signed install link (generated once 2026-12-21; do not regenerate — regenerating invalidates it; sharing links install the production environment):

   [Install Burnrate+ in Jira](https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira)

   Or deploy yourself with the Forge CLI logged in to the owning account:

   ```
   npm ci
   npm --prefix static ci && npm run build:ui
   npx forge register burnrate      # first time only: writes app.id
   npx forge lint
   npx forge deploy -e production
   npx forge install --site <your-site>.atlassian.net --product jira -e production
   ```

   App ID: `bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`. The UI build is required; `static/*/dist` is not in the repo. Fresh uninstall + reinstall verified on a clean demo site 2026-12-22; production runs v4.1.0 on burnrate.atlassian.net.

2. **Make the agent secret.** Dashboard → Setup tab → pick the project → **Make a secret** (site admin). No terminal needed. Each secret opens one project: with it, nobody can read or write a ticket anywhere else. On a new install, this also sets spend tickets to **Required** at this step ([site settings](#site-settings)). A missing or wrong secret gets 401, and a secret used on another project gets `PROJECT_NOT_ALLOWED`. **Replace** and **Remove** stop the old value immediately.

3. **Attach the gate to Done.** Dashboard → Setup → step 5 → pick the project → **Attach the gate to Done** (Jira admin). It adds the Burnrate validator to every transition into a Done status and changes nothing else on the workflow. If other projects share that workflow, it asks first. **Take the gate off** undoes it, and so does uninstalling the app. By hand: Project settings → Workflows → edit → transition into Done → Rules → Validators → "Burnrate budget validator" → Publish. Optional: add the **Burnrate budget condition** to the same transition. It shows Done only when Burnrate's last answer was yes, and Jira evaluates it with no call to the app. An issue Burnrate has never seen has no answer yet, so Done stays hidden there until somebody opens the issue with the Burnrate panel or badge on it. It reads the copy on the issue, which can be behind or edited, so keep the validator: that one has the last word.

4. **Enable external MCP.** Atlassian Administration → Apps → Sites → your site → Connected apps → Burnrate+ → Details → **Enable tools**. Off by default and set per installation; without it the sign-in page has no site to pick. With the reservation rule on, an agent cannot work without these tools. On 22 December the endpoint answered OAuth calls made by our own script ([what that shows](evidence/PRODUCTION-MCP.md)).

5. **Try it in two minutes.** Open any issue → Burnrate panel → **Load sample** (admin, untouched issue): the labelled $2.00/$2.37 scenario writes to a real ledger, **Check the agent stop** denies, **Reserve $0.50 as the agent** and **Check the Done gate** refuse before approval, and all three pass after it, **Clear** restores the issue exactly. Sample writes nothing to Jira comments and is badged SAMPLE until cleared.

## Setup for Claude Code users

One command per project folder. The Setup tab prints it with your site's addresses and your issue key filled in. Its last line there starts plain `claude`; the gate line below comes from these docs.

```
curl -fsSLO https://burnrate-james32135s-projects.vercel.app/burnrate-setup.mjs
node burnrate-setup.mjs --issue BURN-1 --mcp "<mcp webtrigger URL>" --ingest "<ingest webtrigger URL>" --rovo "https://mcp.atlassian.com/forge/<APP_ID>" --actor "<your account ID>"
source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude
```

[`hooks/burnrate-setup.mjs`](../hooks/burnrate-setup.mjs) asks for the agent secret without showing it. Setup prints the command with a check in the middle: the script must match a SHA-256 the app carries, or it is not run. The script in turn carries the hashes of the hook and the gate, and installs neither if they differ. Then:

| It writes | What it is |
|---|---|
| `hooks/burnrate-hook.mjs` | The hook. Kept if it is already there; you are told when it is not the current file |
| `hooks/burnrate-gate.mjs` | The gate: prices each model request before it is sent. Kept if it is already there |
| `.claude/settings.local.json` | Three hook entries (`SessionStart`, `PreToolUse`, `PostToolUse`), merged into what the file has |
| `.claude/burnrate.env` | Cost reporting, the budget address and the secret. Readable by you only, and kept out of git |

It also adds the budget tools to Claude Code, and ends by asking the hook what it would do now: `WOULD RUN` or `WOULD BE DENIED`. Ask again at any time with `node burnrate-setup.mjs --check`, which records no stop on the issue.

**If you forget the `source` step, nothing runs unmetered.** Claude Code ignores cost reporting that comes from a project folder, so a person has to turn it on in their own shell. Without it the hook has no budget to read and denies every tool call.

The Atlassian tools are needed while the reservation rule is on, which is the default. Do admin step 4 first, then run `/mcp` in Claude Code, choose `burnrate` and sign in. To set everything up by hand, open **Set it up by hand instead** in the Setup tab; it has the full hook file too.

## The hook

**What always passes:** the four Burnrate tools that cannot spend, with or without the `_development` and `_production` endings, and loading exactly those four with `ToolSearch`. Server names must match exactly (`burnrate`, `burnrate-backup`, `atlassian`, `rovo`, or the one in `BURNRATE_MCP_SERVER`), so `mcp__burnrate-evil__get_budget` is checked like any other tool. The hook never approves anything. A denial over budget is recorded on the issue with the tool's name; the amounts come from the ledger. If the budget cannot be read, the call is denied, unless you set `BURNRATE_FAIL_CLOSED=false`.

The hook tightens in steps, so an agent can land its work before the wall:

| Spent | What the agent gets |
|---|---|
| Session start | The budget and these rules, if the `SessionStart` entry is installed. Silent if the budget cannot be read |
| Below 80% | Nothing. Work runs |
| 80% to 100%, or spent + reserved above the budget | Every checked call carries a note: finish this step, write down what is left, ask now. Starting a subagent (`Agent` / `Task`) is denied, because each one spends on its own |
| 100% | Every tool call is denied except the four that cannot spend, and the stop is recorded on the issue |

The 80% step counts money spent, not money reserved, so an agent that reserves its whole budget up front is not penalised.

Cost arrives with Claude Code's log export, every 5 seconds by default (`OTEL_LOGS_EXPORT_INTERVAL` to change). The slower metrics export (60 s) is only the fallback. One issue key per session (`burnrate.issue` or `jira.issue`).

## The gate

**What the gate does.** `node hooks/burnrate-gate.mjs claude` starts Claude Code behind a small program on your own machine. Before each model request it counts the prompt, reads what the ticket has left, and lowers the longest allowed answer to what the ticket can pay, the way a petrol pump holds an amount before it runs. If even a short answer does not fit, the request is not sent: the gate asks a person in Jira and waits up to five minutes for the approval. Plain `claude` still works, with the hook alone.

**Prices.** The gate has a table for current Claude models (read from Anthropic's price page on 23 December 2026) and matches dated, `-latest`, Bedrock and Vertex names to it. Your own prices come first: put a JSON file's path, or the JSON itself, in `BURNRATE_PRICES`.

```
{ "my-gateway/claude-*": { "in": 5, "out": 25 }, "claude-next": { "in": 10, "out": 50 } }
```

US dollars per million tokens. A `*` matches the rest of a name. A Claude model neither table knows is priced at the dearest Claude rate for the hold, so it is never let through too cheaply, and its real cost still comes from Claude Code's own report. A name that is not Claude and has no price is refused. A price table that cannot be read stops the gate.

What can still pass it: [the list](evidence/GATE-SESSION.md#what-can-still-pass-it).

## The reservation rule

On by default. The hook refuses a tool call unless the issue has an open reservation made through the Atlassian MCP server (`rovo:mcp`). Over budget, everything is refused anyway.

| `BURNRATE_REQUIRE_RESERVATION` | A tool call needs |
|---|---|
| unset, blank, `atlassian`, or anything unrecognised | a reservation made through the Atlassian MCP server |
| `1`, `true`, `yes`, `on`, `any` | any open reservation, the backup endpoint's included |
| `0`, `false`, `no`, `off` | no reservation. Ignored where the site requires spend tickets |

The denial carries `RESERVATION_REQUIRED` and the next action `reserve_budget`. `reserve-budget` itself, and `ToolSearch` loading only it, pass. When a reservation is used up, released or expired (2 hours), the agent reserves again. The budget check goes over the backup webtrigger. Subagents share their parent's session, so they work on its reservation.

## Spend tickets

A reservation made through the Atlassian MCP server returns a one-time ticket. The `PostToolUse` entry redeems it, which binds the reservation to that session. The session's reported cost then counts against that reservation, up to its amount, and for 10 minutes after it closes. The session must name the account that reserved, in `BURNRATE_ACTOR`. Backup reservations get no ticket, and are refused where tickets are required.

Cost that no ticket covers is **held** where the site requires tickets: it is not counted as spend, it counts against the budget, and Done waits until a person confirms it. A ticket proves who reserved and for which issue. It does not prove the amount.

Send an `idempotencyKey` with `reserve-budget`: a retry then returns the same reservation instead of holding the money twice.

## Site settings

Dashboard → **Rules for this site**. Only a site admin can change them.

| Setting | Values | Without a record |
|---|---|---|
| Spend tickets | Required: cost with no ticket is held. Optional: it counts as spend | Optional. A new install is set to Required when its first secret is generated |
| Largest amount one cost report may carry | $10,000, $1,000 or $100. Anything over it is set aside, and Done waits for a person | $10,000 |
| Which issues need a spend receipt at Done | Where AI work was planned or done, or Every issue | Where AI work was planned or done |
| Who may confirm what an agent spent | Another project admin, or Single-user mode | Another project admin |
| Whose word counts for the cost | Reported, checked where a receipt exists, or Only the provider's | Reported |

When Burnrate cannot check a budget, Done is refused. Versions before 4.1 could turn that off; a stored choice is ignored now.

"Where AI work was planned or done" means a budget, a reservation, a request, reported or billed cost, or a stop. An issue with none of these closes freely. That includes one where an agent worked and never contacted Burnrate; **Every issue** catches that, and asks a project admin to confirm 0 once on work no agent did.

**Single-user mode** is for a site with one admin. That person may then confirm the cost of an agent that worked under their own account. It stays on the record and on screen. Without it, somebody else has to.

## Provider receipts

Agents report their own cost. This checks it against what was billed.

1. On the server where your LLM gateway runs, never where an agent works:

   ```
   curl -fsSLO https://burnrate-james32135s-projects.vercel.app/provider-receipt.mjs
   node provider-receipt.mjs new-key --key burnrate-provider.pem
   ```

2. Paste the `brk_…` line it prints into Dashboard → Setup → **Provider receipts** (site admin).
3. Say which spend belongs to which ticket. Either way works, and both can be used together:

   - **A key per ticket.** Give each ticket its own gateway key whose alias is the issue key, for example `BURN-12`, or write a map: `{"<API key ID or alias>": "BURN-12"}`. The gateway itself then says who spent.
   - **One shared key** (LiteLLM). Add `--shared-key <alias> --projects BURN,OPS`. Each request is counted for the ticket in its `issue_key` label. The gate sets that label by itself when it talks to your gateway, in the `x-litellm-spend-logs-metadata` header; without the gate, send the tag `issue_key:BURN-12` in `x-litellm-tags`. The total is the gateway's, but the split is the word of the agent's machine. Only the projects you list can be named, and cost with no usable label is reported as belonging to no issue.
4. Run this on a schedule. Keep `--since` fixed: totals are "so far", counted from that day.

   ```
   node provider-receipt.mjs send --key burnrate-provider.pem --url "<mcp webtrigger URL>" --source litellm --since 2026-12-01
   ```

| `--source` | Reads | Needs | How late the log is |
|---|---|---|---|
| `litellm` | `/spend/logs/v2` on your proxy | `LITELLM_URL`, `LITELLM_KEY` | about two minutes |
| `anthropic` | The organisation's cost report, by API key | `ANTHROPIC_ADMIN_KEY` | usually up to 4 hours |
| `openai` | The organisation's costs, by API key | `OPENAI_ADMIN_KEY` | up to a day |
| `file` | `{"through": time, "rows": [{"key", "usd", "requests"}]}` | `--file` | up to you |

`--dry-run` prints the totals and sends nothing. The three provider readers are written from the providers' documentation and tested on that shape; we have not run them on a real account.

A bill higher than the reported cost, beyond a cent or 5%, refuses Done on every site with a key. For strict verification, set **Whose word counts for the cost** to **Only the provider's**: Done then also waits for a receipt newer than the agent's last work. Do that with a gateway. With OpenAI's daily log, a ticket would wait until the next day.

## The Done rules

Done is refused when the provider billed more than was reported; when the issue is over budget; when its project is at its cap and agents have worked on the issue; when the stored record does not match its signature; when an agent reservation has no reported cost; when cost is held or came with no ticket; when AI work was planned or done and there is no receipt; or when Burnrate cannot check. In all but over budget, over the cap and cannot check, a project admin opens the panel and chooses **Confirm spend**, typing what the work cost, 0 included. It cannot be the account the agent worked under, unless the site is in single-user mode.

## Moving an existing install

From v3 to v4:

1. An admin approves the new version: it asks for one more permission, the weekly account-ID report.
2. **Old secrets stop working**, and so does a `BURNRATE_SECRET` Forge variable. They named no project. Make an agent secret for each project agents work in.
3. On each machine, delete `hooks/burnrate-hook.mjs` and `hooks/burnrate-gate.mjs` and run the setup line again. Setup keeps a file that is already there, and says so when it is not the current one.
4. If you never chose which issues need a receipt, the rule is now **Where AI work was planned or done**. A choice made earlier stays.
5. Confirming a cost now needs a project admin who is not the agent's own account. On a site with one admin, turn on single-user mode.
6. After the upgrade, switch the app's tools off and on once under Connected apps, so that Atlassian's gateway reads the new version.

**From v4.0 to v4.1.** Run the setup line again with `--actor`, and delete the old hook file first: tickets without an account ID are refused. If you use the workflow condition, open an issue once before you expect Done on it.

Records signed by v3 stay valid and are signed again, over the whole record, at their next change. A hook from before v3 cannot redeem tickets.

## Dashboard gadget, Automation and Confluence

Deployed, and not yet opened inside Jira or Confluence by us. The same goes for the **Burnrate** badge in an issue's right-hand column, which shows spend against budget, or why Done would be refused.

- **Gadget.** Jira dashboard → Add gadget → **AI spend and blocked tickets**. It shows spend against project caps, the tickets Done would refuse and why, and requests waiting.
- **Automation.** In a rule, add **Check AI budget** (it can stop the rule with Burnrate's reason) or **Ask a person for more AI budget**. They run as the account the rule's connection uses, which needs Browse for the first and Edit Issues for the second. Neither approves anything.
- **Confluence.** Install the app in Confluence too, then insert **Burnrate AI budget audit** on a page and give it a project key, and a sprint if you want one. Each reader sees only what Jira lets them see.

## Settings

Set these in `.claude/burnrate.env` or in the shell that starts Claude Code.

| Setting | Default | What it does |
|---|---|---|
| `BURNRATE_ISSUE` | none | The issue key the hook and the gate check. One issue key per session |
| `BURNRATE_MCP_URL` | none | The address of the budget (the backup webtrigger) |
| `BURNRATE_SECRET` | none | The agent secret of the issue's project |
| `BURNRATE_FAIL_CLOSED` | on | `false` lets tool calls through when the budget cannot be read |
| `BURNRATE_REQUIRE_RESERVATION` | `atlassian` | [The reservation rule](#the-reservation-rule) |
| `BURNRATE_ACTOR` | none, required for tickets | The Atlassian account ID that reserves. A ticket sent without it, or reserved by another account, is refused |
| `BURNRATE_MCP_SERVER` | none | One more server name whose Burnrate tools always pass |
| `BURNRATE_HOOK_TIMEOUT_MS` | 4000 | How long the hook waits for the budget, at least 250 |
| `BURNRATE_GATE_WAIT` | 300 | Seconds the gate waits for a person before it stops. Continue with `--continue` |
| `BURNRATE_GATE_LOG` | none | A file that gets one line of numbers per request (no text, no keys) |
| `BURNRATE_MAX_ANSWER` | 32000 | The longest answer, in tokens, the gate allows |
| `BURNRATE_PRICES` | none | [Your own model prices](#the-gate) for the gate: a JSON file's path, or the JSON |
| `OTEL_LOGS_EXPORT_INTERVAL` | 5 seconds | How often Claude Code sends cost. The metrics export (60 s) is only the fallback |

## Troubleshooting

| What you see | What it means | What to do |
|---|---|---|
| "bad secret" (HTTP 401) | No secret was made for that project, it was replaced, or it is from before v4 | A site admin makes or copies it in the Burnrate+ dashboard, Setup tab, and you run the setup line again |
| `PROJECT_NOT_ALLOWED` | The secret belongs to another project | Use the secret of the issue's own project |
| "is not the file Burnrate Setup expects" | The download does not match the SHA-256 the app carries | Do not run it. Reload Setup and copy the line again |
| Every tool call is denied with "could not check the budget" | The hook cannot reach the app. It denies on purpose when it cannot check | Check `BURNRATE_MCP_URL`, `BURNRATE_SECRET` and `BURNRATE_ISSUE` |
| The denial says "BURNRATE_MCP_URL is not set" | Claude Code was started without the address of the budget | Start it from a shell that has read the file: `source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude` (or plain `claude`, with the hook alone) |
| "Not checked yet" on Move to Done | The validator is not on the Done transition, or nobody has used that transition since | An admin adds it (install step 3) |
| `RESERVATION_REQUIRED` | No open reservation counts | Enable the tools, sign in with `/mcp`, and let the agent call `reserve-budget` there |
| `TICKET_REQUIRED` or another `TICKET_` code | This session holds no usable ticket (none, expired, used by another session, wrong account or issue) | Reserve again through the Atlassian MCP server; check `BURNRATE_ISSUE` and `BURNRATE_ACTOR` |
| "A person must confirm" on Done | Cost was held, or a reservation has no reported cost | Panel → **Confirm spend** |
| Approve is refused | The request has no verified person behind it, or it is your own | A project admin, or a Jira admin who can see the project, approves it |
| The Atlassian sign-in shows no site to pick | The app's tools are not enabled | A site admin enables them (install step 4) |

To see what the hook would do now, without recording a stop on the issue: `node burnrate-setup.mjs --check`. For help and what to put in a report, see [SUPPORT.md](../SUPPORT.md).

## Run it yourself

| Command | What it does | Atlassian account |
|---|---|---|
| `npm run judge` | One-command judge path: reserve → measure → hook deny + stop record → human approve → Done gate, PASS/REFUSED per step | no |
| `npm test` | 490 tests: rules, captured payloads, surfaces, manifest, rogue drill, attack suite | no |
| `npm run attacks` | 59 ways to reach Done without the cost being accounted for, each blocked in Forge code | no |
| `npm run manifest` | `manifest.yml` against the schema and rules in the Forge CLI package | no |
| `npm --prefix static ci && npm run build:ui` | Build panel + dashboard Custom UI | no |
| `npm run replay` | Replays the recorded session: the overshoot numbers, then the same requests against other caps (`-- --cap 0.005`) | no |
| `npm run harness` | Local server running the same handlers (dev only, needs `build:shim`) | no |
| `npm run reconcile -- --reported <file> --billed <file>` | Compares reported cost with a provider usage export you downloaded | no |
| `node scripts/rogue-agent-drill.mjs` | 4 break-out attempts, all must refuse | no |
| `node scripts/otlp-capture.mjs` | Local OTLP receiver writing fixtures | no |
