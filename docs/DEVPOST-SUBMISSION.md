# Burnrate+: Devpost form, ready to paste

Each block is one form field. `[OWNER: …]` marks the only things a person still has to fill in; nothing with a bracket may be submitted.

Rules used: Codegeist 2026 Rules §4 to §8 and the organiser's submission checklist (16 December 2026). Deadline: Tuesday 22 December 2026, 12:00 PT, which is 22:00 in Cairo.

## Project name

```
Burnrate+
```

## Tagline (elevator pitch, 200 characters at most)

```
Forge app for Jira that stops an AI agent before its next tool call once its ticket is over budget. It can reserve via rovo:mcp, real cost lands on the issue, and only a human can approve more.
```

## Category

```
Apps for Software Teams
```

Short explanation, if asked:

```
Software teams now run coding agents on Jira tickets, and nobody on the ticket sees what that costs or can stop it. Burnrate+ puts the budget, the stop and the approval on the ticket the agent is working on.
```

## Bonus (select this one only)

```
Best app with Atlassian MCP
```

Bonus explanation, if asked:

```
Burnrate+ declares a Forge rovo:mcp module with six action-backed tools: get-budget, reserve-budget, release-budget, request-increase, spend-report and reconcile-status. An agent signs in through Atlassian's MCP gateway with OAuth and works with that person's Jira permissions: Browse to read, Edit Issues to write. It can reserve money before expensive work and is refused above what is left. There is deliberately no approve tool. Four were called live over OAuth on the development install on 21 December 2026, including one refused reservation. On 22 December the endpoint answered OAuth calls for this app with 5 tools without a _development suffix; get-budget, reserve-budget, release-budget and spend-report were called by our own script, not Claude Code. It points to the production install, but the reply does not name the environment.
```

## What it does (project description)

```
Burnrate+ is a Forge app for Jira. It gives an issue an AI budget, and stops the agent working on that issue when the money is gone.
Agents can reserve through rovo:mcp, their real cost lands on the ticket, Done is refused while over budget, and only a person can approve more.
Try it with no account: https://burnrate-james32135s-projects.vercel.app/demo/ (the app's own screens, rules and hook, sample data, a scripted agent). What ran live, and where: https://burnrate-james32135s-projects.vercel.app/proof.html
Bonus claimed: Best app with Atlassian MCP. No Teamwork Graph claim and no Rovo agent claim.

## The problem

Engineering teams now hand Jira tickets to coding agents. Anthropic puts the average for Claude Code at about $13 per developer per active day (code.claude.com/docs/en/costs). Nothing on the ticket shows which work that paid for, and the team finds out from the monthly invoice, long after the work merged.
A cap at the AI provider or a gateway covers a key, a team or a month. It cannot say which ticket spent the money, stop only that ticket's agent, or ask the person who owns the work.

## What happens on a ticket

1. A person sets the budget in the Burnrate panel on the issue.
2. Before expensive work, the agent can reserve money through Atlassian MCP. Asking for more than is left is refused.
3. Claude Code reports the price of each request over OpenTelemetry, and it lands on the issue once. Money nobody reserved is flagged.
4. Before each model request, a small local gate reads what the ticket has left and shortens the longest allowed answer to what it can pay, the way a petrol pump holds an amount first. If even a short answer does not fit, the request waits for a person, and an approval on the ticket releases that same request. Nobody restarts the agent. The gate waits 300 seconds by default (BURNRATE_GATE_WAIT), then stops, and you continue with --continue. Without the gate, a Claude Code hook denies the next tool call at 100%.
5. Jira refuses to move the issue to Done while it is over budget, while its cost is unaccounted for, or when the bill signed by your LLM gateway or provider is higher than what the agent reported.
6. The agent can ask for more. It has no tool to approve. A person approves all of it, part of it, or the smallest amount that unblocks the work, and the panel prints a receipt.

The sample you can load shows $2.37 spent of $2.00 with +$1.00 requested. Three checks refuse. Approve, and all three pass.

## How we built it

One Forge app for Jira, no servers of our own and no outbound requests. An issue panel, a dashboard page, a workflow validator, an issue property with JQL aliases, two webtriggers, and the rovo:mcp module. Scopes: storage:app, read:jira-work, write:jira-work, report:personal-data (the weekly account-ID report Atlassian asks for), manage:jira-configuration (for the button that puts the gate on a workflow). Every rule lives in one pure file, so the hook, Jira's Done check, the MCP tools and the screens judge an issue's budget the same way. 490 tests, and an attack suite of 59 attempts. Production runs v4.1.0, with one agent secret per project, spend tickets, signed spend records, provider receipts, a Done check that refuses unless the cost of AI work is accounted for, confirmations that need a project admin who is not the agent's own account, a one-click demo, a dashboard gadget, two Automation actions, a status badge on each issue, a workflow condition, an optional Confluence macro and a sixth MCP tool.

## What ran live

On 23 December 2026, development install: an agent's $0.01 against a signed bill of $4.50, and Jira answered 400 with both figures. Counted, it answered 204. The amounts and the person were scripted. The same day, on v4: a secret used on another project was refused, an agent's own account could not confirm its cost as $0, and a record changed behind the app was refused at Done.
On the production install, on earlier versions: Jira refused Done at $2.37 of $2.00 (sample data) and on a ticket with no spend receipt, and JQL found the over-budget issue.
On the development install, 21 and 22 December 2026: the MCP tools over OAuth, and three real Claude Code sessions on tiny budgets. One wound down when told it was at 80%, two were denied at the limit. Two were approved and finished their work, and the ledger equalled Claude Code's own total to 8 decimals. The person who approved in those runs was scripted.
On a local stand-in for Jira, in the video: a real agent on a 14-file refactor with a $0.40 budget, asked for one file per step, reserved, was told to wrap up at 80%, asked for more, was refused Done, was approved with a scripted click, and finished with all 21 tests passing. On a $0.35 budget its next command was denied. These sessions used our backup endpoint, not Atlassian MCP.
Not yet on production: a Claude Code MCP sign-in and an agent's own cost.

## Challenges, and what we learned

Our first stop was late. A hook sees cost only after a request, so on budgets of $0.20 to $0.40 the same refactor ended $0.03 to $0.13 over, and twice the agent finished before the hook could see the cost. We measured that instead of hiding it, and then built the gate, which checks before each request. In seven more runs of that refactor, on a local stand-in for Jira, none ended over. The video was recorded before the gate.
Real runs found flaws no test had. Our hook also blocked the lookup Claude Code needs before it can call a new tool, so a stopped agent could not ask for more. And a stopped agent asked for too little, because its last requests were still being billed; now it is told so.

## Limits

The gate and the hook run on the developer's machine. Start Claude Code without them and only the Done check is left. By default that check leaves tickets alone where nobody planned or reported AI work; a stricter setting covers every ticket. Web search results or a cache entry that expires early can still pass the gate. Spend is measured on that machine and sent with a secret; the provider's signed receipt checks it, but cannot see a private API key, and has not been run on a real provider account yet. The gate has run on a local stand-in for Jira, not yet against a live site. We have not measured savings and claim none.

## What's next

The same whole session on the production install, more agents than Claude Code, and a study of what budgets do to real work.
```

## How it meets the technology requirement

```
Built on Atlassian Forge (app ID bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c, runtime nodejs24.x) for Jira.
Modules in manifest.yml: jira:issuePanel, jira:issueContext, jira:globalPage, jira:dashboardGadget, jira:workflowValidator, jira:workflowCondition, jira:entityProperty, macro (Confluence, optional), webtrigger (two), scheduledTrigger, rovo:mcp, rovo:agent, rovo:skill, action and function. Ledger state is in Forge storage. No external permissions are declared, so the app makes no outbound requests. It answers the agents you connect.
Atlassian MCP: the deployed rovo:mcp module exposes six tools through https://mcp.atlassian.com/forge/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c. An admin turns them on once per install. Verified live over OAuth on the development install on 21 December 2026 (five listed, four called; reconcile-status came later); on 22 December our own script made OAuth calls on an endpoint that points to the production install (the reply does not name the environment); a Claude Code sign-in there is not confirmed.
The Claude Code hook and the secret-protected webtrigger endpoint support the product. The bonus claim rests on rovo:mcp only.
```

## App ID

```
bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c
```

## Installation link

There is one signed link. Never generate a new one: it disables this one. `[OWNER: open it once, signed in to a site without Burnrate, before submitting.]`

```
https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira
```

## Testing instructions for judges

```
Jira only. Installing needs a site admin. Loading the sample and approving needs an admin of the site or the project.

ONE CLICK
0. https://burnrate-james32135s-projects.vercel.app/demo/#demo shows the refusal on sample data. In Jira, after installing: Apps, Burnrate+, "Run the demo" (needs a Jira admin). Expect Jira's own refusal: reported $0.01 vs verified provider usage $4.50. "Count the $4.49", and it moves. "Remove the demo" deletes the ticket and takes the gate off.

IN JIRA, 2 MINUTES, NO TERMINAL
1. Open the installation link, pick your site, install.
2. Open any Jira issue, find the Burnrate panel, click "Load sample".
   Expect: $2.37 of $2.00 spent, marked SAMPLE, an agent asking for +$1.00. Three checks run by themselves and refuse: the agent stop, a $0.50 reservation, Done.
3. Click "Approve +$1.00". Expect: budget $3.00, a receipt with your name, all three checks allowed.
4. Click "Clear sample". The issue is as it was. Nothing is posted on it.

JIRA ITSELF REFUSES DONE (optional)
5. Apps, Burnrate+, Setup, step 5: "Attach the gate to Done". Load the sample again and move the issue to Done: Jira refuses and says why. Approve, and it moves.

YOUR OWN CLAUDE CODE (optional, 5 minutes)
6. Apps, Burnrate+, Setup tab, step 1: pick the project and press "Make a secret". It opens that project only.
7. Step 2: type an issue key, copy the command, run it in a project folder. It asks for the secret and says whether the next tool call would run or be denied.
8. Set a budget of $0.05 in that issue's panel, then: source .claude/burnrate.env && claude. Its cost lands on the issue. Once that passes the budget, its next tool call is denied. A small job on a cheap model can stay under $0.05: lower the budget in the panel to see the stop.

ATLASSIAN MCP (the bonus)
9. Atlassian Administration, Apps, Sites, your site, Connected apps, Burnrate+, Details, "Enable tools". This is off by default for every app.
10. In that project folder: run /mcp in Claude Code, choose burnrate, sign in, pick the site. Ask: "get-budget on the issue, reserve 0.50 USD, then reserve 5 USD." The second one is refused. There is no approve tool.

NO JIRA SITE: https://burnrate-james32135s-projects.vercel.app/demo/ plays the same story in the browser. It is a mirror on sample data, not live Jira.
Judge guide: https://burnrate-james32135s-projects.vercel.app/judges.html
```

## Links

```
https://burnrate-james32135s-projects.vercel.app/demo/
https://burnrate-james32135s-projects.vercel.app
```

`[OWNER: add https://github.com/mohamedwael201193/burnrate only if you make the repository public. While it is private the link is a 404 for judges. The rules do not ask for a public repository.]`

## Demo video

```
[OWNER: public YouTube link, under 5 minutes]
```

## Images

The files are in the owner's `devpost-gallery` folder, 3:2, under 1 MB each. Use `0-thumbnail.jpg` as the project thumbnail and upload the others in this order. Every picture says where it was taken. Captions:

```
1. A real Claude Code agent is denied its next command: its ticket is past its $0.35 budget. Panel on a local stand-in for Jira.
2. Live Jira Cloud, production install, sample data: Jira refuses Done, and one JQL query finds the ticket.
3. A second real session, on $0.40. Only a person can approve more, and the panel prints a receipt. Local stand-in for Jira, scripted click.
4. That second session then finishes the job: 21 of 21 tests pass. Local stand-in for Jira.
5. Six tools through Atlassian MCP. Four were called live over OAuth on the development install; spend-report and reconcile-status were not. None of them approves.
6. Every ticket on one dashboard. Sample data, local stand-in for Jira.
7. How late the hook alone is, measured: 3 to 13 cents over on budgets of 20 to 40 cents. The gate, built after this, checks before the request.
8. The gate: a request that did not fit the budget waited, a scripted approval came, and that same request went on. One recorded run, local stand-in for Jira.
```

## Built with

```
Atlassian Forge, Jira, Atlassian MCP (rovo:mcp), Forge storage, Node.js, React, OpenTelemetry, Claude Code hooks
```

## Start date

```
21 December 2026
```

## New or existing project

```
New project. The first commit is dated 21 December 2026, inside the submission period. Nothing was published before it.
```

## Forge feedback (required question; edit freely, it is your opinion)

```
What worked: workflow validators, issue properties with JQL aliases and rovo:mcp fit together with five scopes and no server. Deploys took a couple of minutes and minor versions reached both sites without new consent.

What cost time:
1. External MCP tools are off by default for each install, and the app cannot read that switch. We cannot tell an admin "this is why the sign-in shows no site". A readable status would fix it.
2. Reading a storage key that does not exist counts as a failed API request in the developer console. We had 223 "errors" that were normal reads.
3. An app can attach its own validator through the workflow API, but the rule key and the extension ARI it needs are not in the Forge validator docs. We worked them out from a workflow edited by hand.
4. MCP tool names carry the environment, for example request-increase_development. Allow-lists on the client side have to know that.
5. There is no supported way to call a resolver in a test with a real user context.
```

## Only the owner can do these

- [ ] Answer the required question about tools used. The draft is in the owner's private notes, not here.
- [ ] Eligibility boxes. Tick each only if it is true for you: of age where you live; your country is not on the exclusion list in Rules §3; not an employee, contractor or relative of the sponsor or Devpost; the work is yours, and third-party parts are used under their licences (`package.json`, and the two fonts under OFL).
- [ ] Team: if anyone else worked on this, invite them on Devpost and make sure they accepted before the deadline. If you worked alone, leave the team as you.
- [ ] Survey questions are about you and your experience, so they are not drafted here.
- [ ] Open the installation link on a site without Burnrate and run the four sample steps.
- [ ] Listen to the video once, then upload it to YouTube as **Public**, not as made for kids. Title, description and chapters are ready in [`VIDEO-SCRIPT.md`](VIDEO-SCRIPT.md#for-the-youtube-page). Add the caption file. Open the link signed out.
- [ ] Check that no bracket is left in any field, then submit. After the deadline the form is locked.
