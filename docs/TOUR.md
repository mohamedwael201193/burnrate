# Burnrate+ product tour

[Setup](SETUP.md) · [Trust](TRUST.md) · [Architecture](ARCHITECTURE.md) · [Evidence](EVIDENCE.md) · [README](../README.md)

The screens below are from the redesigned dashboard. They show the sample scenario, not every feature.

## The problem

AI coding agents spend real money per ticket, and nobody sees it on the ticket. Anthropic puts the average for Claude Code at about $13 per developer per active day, and under $30 for 90% of users ([Manage costs](https://code.claude.com/docs/en/costs), read 22 December 2026). That is an average per person. Nothing on a Jira issue says which work it paid for, caps it, or asks before the next dollar; the first signal is the monthly invoice, long after the work merged. Burnrate+ puts the budget where the work already lives: on the issue. The agent reserves before expensive work, real OpenTelemetry cost lands on the ledger, a hook stops the next tool call when the meter passes its limit, Done is refused while over, and a person — never the agent — approves more.

One labelled **sample** scenario runs through every screen and doc: **$2.00 budget, $2.37 spent (119%), +$1.00 requested**, cheapest unblock priced at **+$0.38**. In the web app the agent then works on and spends $0.11 more, so that ticket closes at $2.48. Recorded amounts are labelled recorded; sample amounts are labelled SAMPLE everywhere they appear.

## Tour of the product

Screens captured 2026-12-23 at 1280 px and 390 px with the labelled sample scenario: the landing and the dashboard from the web app, the issue panel from the local harness. Both run production code. None of them is live Jira. The live site is [burnrate.atlassian.net](https://burnrate.atlassian.net) and the landing is [live here](https://burnrate-plus.vercel.app).

### 1 · Landing — the agent on a meter

<table>
<tr>
<td width="72%"><img src="readme/landing-1440.png" alt="Burnrate+ landing page: Put the agent on a meter. At the limit, it stops. The real dashboard stands on a yellow ground above a full-width tick meter that has run past its limit post"></td>
<td width="28%" valign="top"><img src="readme/landing-390.png" alt="Burnrate+ landing on mobile"><br><sub>390 px</sub></td>
</tr>
</table>

The landing shows the mechanism before any feature list: the real dashboard in the first screen, one ticket whose meter runs from budget to stop as you scroll, and a printer that prints the receipt only after an approval. Every amount in it is the one labelled sample scenario.

### 2 · Dashboard — every ticket on its meter

<table>
<tr>
<td width="72%"><img src="readme/app-home.png" alt="Home: the sidebar with six views, a taxi at a closed barrier with $2.37 spent of a $2.00 limit, five numbered steps and four figures"><br><sub>The web app, SAMPLE data. Jira shows the same views.</sub></td>
<td width="28%" valign="top"><img src="readme/app-390.png" alt="Burnrate+ dashboard on mobile"><br><sub>390 px, the web app</sub></td>
</tr>
</table>

Six views in a sidebar: Home, Issues, Gates & Demo, Activity & Ledger, Proof & Judges, Setup & MCP. Each has its own address, and an issue opens in a drawer. The limit post stands in the same place on every meter, so a stack of tickets shows who crossed without reading a number. The approval queue prices the **cheapest unblock** beside the full request — sample: +$0.38 unblocks, leaving $0.62 ungranted — and exposes under-sized asks. Project cap, 80% alert, forecast (suppressed until the data can support it) and CSV export live here. So does **cost per Done issue**: reported cost over issues Jira counts as done, real and SAMPLE in separate columns, blank below three Done issues. Each issue also has a **what-if budget**: type a limit and its recorded spend is replayed against it.

<p align="center"><img src="readme/live-dashboard.png" alt="The earlier dashboard in live Jira: BURN-1 hit its limit, $2.37 of a $2.00 budget, badged Sample, with the request for $1.00 beside it" width="72%"><br><sub>Live Jira, burnrate.atlassian.net, 23 December 2026, app v4.0.0: the layout before this one. SAMPLE data. The new layout has not been photographed in live Jira yet.</sub></p>

### 3 · Issue panel — over, then approved

<table>
<tr>
<td width="50%"><img src="readme/panel-over.png" alt="Issue panel over budget on sample data: 119 percent, hook denies, Done refused, approve key on the first screen"></td>
<td width="50%"><img src="readme/panel-within.png" alt="Issue panel after a person approved: the printer has printed the sample receipt"></td>
</tr>
</table>

Left: $2.37 of $2.00, Done blocked, +$1.00 pending, cheapest unblock +$0.38 one click away. Right: after a human approves, the limit moves, work resumes and the approval prints. Approve, approve-part, reject, set budget and load/clear sample all sit in the panel; every action is permission-checked as the viewing user and fails closed.

### 4 · The identity — one meter

<img src="readme/meter-anatomy.png" alt="Meter anatomy: yellow ticks are spent, half-height blue ticks are held and not spent, the post is 100 percent of budget, red is past the limit" width="100%">

Yellow ticks are spent, half-height blue ticks are reserved and not spent, the post is 100% of budget, and red is past it. The same geometry renders in the panel, the dashboard and the landing, so the state reads identically everywhere.

<img src="readme/flow.png" alt="Five-beat flow: reserve, spend, stop, ask, approve" width="100%">

Five beats: reserve → spend lands → hook stops → agent asks → human approves. The agent can do four of them; the fifth is structurally human-only.

## Roadmap

On the installed app: per-issue budgets, MCP reserve and ask, the cost ledger, the hook stop, the Done check, cheapest unblock, project cap, sample, spend tickets, signed records, provider receipts and strict verification, Confirm spend, the guided demo, the dashboard gadget, the issue badge, the workflow condition, the Automation actions, the Confluence macro. Next: the connector on a real provider account, a whole session on the production install, a savings study.
