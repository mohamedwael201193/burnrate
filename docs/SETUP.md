# Burnrate+ setup

[Trust](TRUST.md) · [Architecture](ARCHITECTURE.md) · [Evidence](EVIDENCE.md) · [README](../README.md)

Install the app in Jira, connect Claude Code, and change the settings.

## Setup for admins

Jira only — do not add Confluence (see [Limitations](TRUST.md#limitations)).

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

   App ID: `bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c`. The UI build is required; `static/*/dist` is not in the repo. Fresh uninstall + reinstall verified on a clean demo site 2026-12-22; production v2.23.0 installed/up-to-date on burnrate.atlassian.net.

2. **Generate the install secret.** Dashboard → Setup tab → **Generate install secret** (site admin). No terminal needed. Without a secret both webtriggers return 503 with that instruction; a wrong secret gets 401. **Rotate secret** revokes the old value immediately.

3. **Attach the validator to Done.** Project settings → Workflows → edit → transition into Done → Rules → Validators → "Burnrate budget validator" → Publish. Attached and refusal verified live on burnrate.atlassian.net; it refused BURN-1 in production on 2026-12-22.

4. **Enable external MCP.** Atlassian Administration → Apps → Sites → your site → Connected apps → Burnrate+ → Details → **Enable tools**. Off by default and set per installation; without it the sign-in page has no site to pick and Claude Code cannot reach `rovo:mcp`. On burnrate.atlassian.net it was on for the development install; the production install needs it again, not confirmed yet.

5. **Try it in two minutes.** Open any issue → Burnrate panel → **Load sample** (admin, untouched issue): the labelled $2.00/$2.37 scenario writes to a real ledger, **Check the agent stop** denies, **Reserve $0.50 as the agent** and **Check the Done gate** refuse before approval, and all three pass after it, **Clear** restores the issue exactly. Sample writes nothing to Jira comments and is badged SAMPLE until cleared.

## Setup for Claude Code users

One command per project folder. The Setup tab prints it with your site's addresses and your issue key filled in. Its last line there starts plain `claude`; the gate line below comes from these docs:

```
curl -fsSLO https://burnrate-james32135s-projects.vercel.app/burnrate-setup.mjs
node burnrate-setup.mjs --issue BURN-1 --mcp "<mcp webtrigger URL>" --ingest "<ingest webtrigger URL>" --rovo "https://mcp.atlassian.com/forge/<APP_ID>"
source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude
```

[`hooks/burnrate-setup.mjs`](../hooks/burnrate-setup.mjs) asks for the install secret without showing it, then:

| It writes | What it is |
|---|---|
| `hooks/burnrate-hook.mjs` | The hook. Kept if it is already there |
| `hooks/burnrate-gate.mjs` | The gate: prices each model request before it is sent. Kept if it is already there |
| `.claude/settings.local.json` | Two hook entries, merged into what the file has |
| `.claude/burnrate.env` | Cost reporting, the budget address and the secret. Readable by you only, and kept out of git |

It also adds the budget tools to Claude Code, and ends by asking the hook what it would do now: `WOULD RUN` or `WOULD BE DENIED`. Ask again at any time with `node burnrate-setup.mjs --check`, which records no stop on the issue.

**If you forget the `source` step, nothing runs unmetered.** Claude Code ignores cost reporting that comes from a project folder, so a person has to turn it on in their own shell. Without it the hook has no budget to read and denies every tool call.

For the Atlassian tools, do admin step 4 first, then run `/mcp` in Claude Code, choose `burnrate` and sign in. To set everything up by hand, open **Set it up by hand instead** in the Setup tab; it has the full hook file too.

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

What can still pass it: [the list](evidence/GATE-SESSION.md#what-can-still-pass-it).

## Optional: require a reservation first

`BURNRATE_REQUIRE_RESERVATION` is off by default, and then nothing changes. **Deployed to development and production on 22 December. Tested locally only: not yet run live on either install.**

| Value | While the issue is within budget, a tool call is denied unless the issue has |
|---|---|
| `atlassian` | an open reservation made through the Atlassian MCP action path (`rovo:mcp`) |
| `1` or `true` | any open reservation, including one made through the backup webtrigger |

To turn it on, add `export BURNRATE_REQUIRE_RESERVATION='atlassian'` to `.claude/burnrate.env` and start Claude Code from a shell that has read it. Running the setup command again keeps the line. `yes`, `on` and `any` mean the same as `1`; any other value counts as `atlassian`.

The denial carries `RESERVATION_REQUIRED` and the next action `reserve_budget`. `reserve-budget` itself, and `ToolSearch` loading only it, pass. When a reservation is used up, released or expired, the agent must reserve again.

Limits:

- The budget check itself still goes over the backup webtrigger.
- The reservation belongs to the issue, not to one agent. A Rovo agent's reservation goes through the same action path, so it counts too.
- The hook is a local file.
- `atlassian` needs the app version that stores where a reservation came from. That version is deployed to development and production (22 December). On an older version no reservation carries that mark, so every tool call except reserving and the four that always pass is denied.
- It needs the hook file from this version. Setup keeps a hook file that is already there, so replace an older one by hand.

## Settings

Set these in `.claude/burnrate.env` or in the shell that starts Claude Code.

| Setting | Default | What it does |
|---|---|---|
| `BURNRATE_ISSUE` | none | The issue key the hook and the gate check. One issue key per session |
| `BURNRATE_MCP_URL` | none | The address of the budget (the backup webtrigger) |
| `BURNRATE_SECRET` | none | The install secret |
| `BURNRATE_FAIL_CLOSED` | on | `false` lets tool calls through when the budget cannot be read |
| `BURNRATE_REQUIRE_RESERVATION` | off | [Require a reservation first](#optional-require-a-reservation-first) |
| `BURNRATE_MCP_SERVER` | none | One more server name whose Burnrate tools always pass |
| `BURNRATE_HOOK_TIMEOUT_MS` | 4000 | How long the hook waits for the budget, at least 250 |
| `BURNRATE_GATE_WAIT` | 300 | Seconds the gate waits for a person before it stops. Continue with `--continue` |
| `BURNRATE_GATE_LOG` | none | A file that gets one line of numbers per request (no text, no keys) |
| `BURNRATE_MAX_ANSWER` | 32000 | The longest answer, in tokens, the gate allows |
| `BURNRATE_PRICES` | none | JSON with extra model prices for the gate |
| `OTEL_LOGS_EXPORT_INTERVAL` | 5 seconds | How often Claude Code sends cost. The metrics export (60 s) is only the fallback |

## Troubleshooting

| What you see | What it means | What to do |
|---|---|---|
| "No install secret is configured yet" (HTTP 503) | Nobody has generated the secret | A site admin presses **Generate install secret** once, in the Burnrate+ dashboard, Setup tab |
| "bad secret" (HTTP 401) | The secret is wrong, for example after a rotate | Copy the new one from Setup |
| Every tool call is denied with "could not check the budget" | The hook cannot reach the app. It denies on purpose when it cannot check | Check `BURNRATE_MCP_URL`, `BURNRATE_SECRET` and `BURNRATE_ISSUE` |
| The denial says "BURNRATE_MCP_URL is not set" | Claude Code was started without the address of the budget | Start it from a shell that has read the file: `source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude` (or plain `claude`, with the hook alone) |
| "Not checked yet" on Move to Done | The validator is not on the Done transition, or nobody has used that transition since | An admin adds it (install step 3) |
| Approve is refused | The request has no verified person behind it, or it is your own | A project admin, or a Jira admin who can see the project, approves it |
| The Atlassian sign-in shows no site to pick | The app's tools are not enabled | A site admin enables them (install step 4) |

To see what the hook would do now, without recording a stop on the issue: `node burnrate-setup.mjs --check`. For help and what to put in a report, see [SUPPORT.md](../SUPPORT.md).

## Run it yourself

| Command | What it does | Atlassian account |
|---|---|---|
| `npm run judge` | One-command judge path: reserve → measure → hook deny + stop record → human approve → Done gate, PASS/REFUSED per step | no |
| `npm test` | 223 unit + captured-payload tests, incl. rogue drill | no |
| `npm --prefix static ci && npm run build:ui` | Build panel + dashboard Custom UI | no |
| `npm run replay` | Replays the recorded session: the overshoot numbers, then the same requests against other caps (`-- --cap 0.005`) | no |
| `npm run harness` | Local server running the same handlers (dev only, needs `build:shim`) | no |
| `node scripts/rogue-agent-drill.mjs` | 4 break-out attempts, all must refuse | no |
| `node scripts/otlp-capture.mjs` | Local OTLP receiver writing fixtures | no |
