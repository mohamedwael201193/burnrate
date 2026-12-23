# Judge path with no terminal

Everything here is done in the browser, on a Jira site with Burnrate+ installed. No secret, no command line.

**Which version you have.** The install link gives production v4.2.0, which is what this page describes.

**The shortest way.** Jira's top bar, **Apps**, **Burnrate+**, then **Run the demo**: three clicks. The app makes a SAMPLE ticket, attaches the Done gate and asks Jira to close it. You read Jira's own refusal: the agent reported $0.01, the provider billed $4.50. Press **Count the $4.49 and move it again**, and Jira lets it through. **Remove the demo** deletes the ticket and takes the gate off. It needs a Jira admin, because it changes a workflow. We ran these steps on live Jira by script; nobody has clicked them there yet ([capture](evidence/PROVIDER-LIVE.md)).

**Who you need to be.** A project admin, or a Jira admin who can see the project.

**How clicks are counted.** Clicks on Burnrate buttons are counted from the UI source (`static/issue-panel/src/Panel.jsx`, `static/shared/`). Clicks marked *(Jira)* are Jira's own screens: they are estimates, not read from our code, and they can differ with your Jira layout.

## A. Refusal, ask, approve, Done

Start on your Jira site, just after installing.

| # | Do | Clicks | Total | You see |
|---|---|---|---|---|
| 1 | Open any work item *(Jira)* | 1 | 1 | The work item |
| 2 | Open the **Burnrate** panel on it from the Apps button *(Jira)* | 2 | 3 | **No budget set**, and a card **See it stop an agent first** |
| 3 | Click **Load sample** | 1 | 4 | $2.37 of $2.00, badged SAMPLE. Three checks run by themselves: agent stop **denied**, reservation **refused**, Done gate **refused** |
| 4 | Read the ask, under **The agent asks, you decide** | 0 | 4 | A sample agent asking for +$1.00, with its reason |
| 5 | Click **Approve +$1.00** | 1 | 5 | Budget $3.00, a receipt, and all three checks now allowed |
| 6 | Move the work item to Done: status, then Done *(Jira)* | 2 | 7 | Jira lets it through |
| 7 | Click **Clear sample** | 1 | 8 | The panel is as it was before |

No work item yet? **Create**, type a title, **Create**, then open it *(Jira)*: two clicks more than step 1, so the first refusal is at click 6.

**Approve cheapest +$0.38** is the smallest amount that opens Done, and **Approve part** takes any amount up to the ask.

The **Check the Done gate** answer is a dry run of the real rule. Step 6 is only Jira's own refusal if part B was done first.

## B. Make Jira itself refuse Done (optional, once per workflow)

Apps, Burnrate+, **Setup**, step 5: pick the project and press **Attach the gate to Done**. It needs a Jira admin. Do it before step 5 of part A. Then moving the sample work item to Done is refused with "Burnrate: … has spent $2.37 of its $2.00 AI budget", and passes after step 5.

## C. Your own budget, asked for in Rovo chat

The Rovo agent has **not** been run live. The actions behind it and the panel are tested locally. How the agent words its answers, and whether it keeps to its instructions, is untested. It needs Rovo turned on for your site. Use a work item with no sample on it. Totals start again at zero, from the open panel.

| # | Do | Clicks | Total | You see |
|---|---|---|---|---|
| 1 | Under **Set the limit**, click **$1.00**, then **Set budget** | 2 | 2 | Limit $1.00 |
| 2 | Open Rovo chat and pick **Burnrate budget desk** *(Jira)* | 2 | 4 | Three conversation starters |
| 3 | Send "Reserve $5.00 of AI budget on KEY-1" (your key), and confirm if asked | 2 | 6 | Refused: only $1.00 is unreserved. The agent offers to ask a person |
| 4 | Send "Ask a person for $1.00 more on KEY-1", and confirm | 2 | 8 | A request is filed. The agent says to approve it in the panel |
| 5 | Back on the work item, click **Approve +$1.00** (reload if the card has not appeared yet) | 1 | 9 | Budget $2.00. Self-approved is written on the receipt if you asked and approved |
| 6 | Ask the agent "What is left of the AI budget on KEY-1?" | 1 | 10 | $2.00 budget, nothing spent reported: unknown, not zero |
| 7 | In the panel's **Confirm spend** card, type 0 and click **Confirm spend** | 2 | 12 | Nothing was reported here, so with the validator attached Done waits for a project admin to say so. If you asked through the agent under your own account, first turn on **single-user mode** in Setup, **Rules for this site** (Jira admin) |
| 8 | Move the work item to Done *(Jira)* | 2 | 14 | Jira lets it through |

**If a chat reservation was accepted** (for example "Reserve $0.50"), no cost is ever reported for it. Do step 7 after it, with what the chat cost if you know. Releasing the hold frees the money but does not remove this wait.

You must be a project admin to approve your own request. Otherwise a second person with Edit issues approves.

## What has been checked

`T:` names a test in `test/`; run them with `npm test`. "Live" means seen on real Forge, with the file that shows it. A capture of the server function is not a click on the button, and is marked no.

| Step | Code-verified by | Live-verified |
|---|---|---|
| Install | none (Atlassian's install screen) | yes, an earlier version (v2.11.0): [evidence index](evidence/README.md) |
| Open the panel | none (Jira's own screen) | yes, development: [capture](evidence/HOOK-DENY-LIVE.md) |
| A3 Load sample, three refusals | `T: sample: one click to three refusals, approve opens both gates, a chat reservation holds Done until confirmed` | no click. The server functions ran on development with a scripted person: [capture](evidence/FOUNDATION-LIVE.md) |
| A4 and A5 the ask, Approve | `T: judge arc in the panel: load, both refuse, approve, both pass, clear restores the issue` | no click in Jira. Server function on development, scripted person: [capture](evidence/FOUNDATION-LIVE.md) |
| A6 and B Jira refuses, then allows Done | `T: try checks are read-only: no gate stamp, no save, no comment, Browse is enough` | yes: refusal in production on sample data ([capture](evidence/PRODUCTION-DEPLOY.md)); refuse, approve, pass on development ([capture](evidence/FOUNDATION-LIVE.md)). Moved over the REST API, not clicked |
| A7 Clear sample | `T: clear restores the budget after a PARTIAL sample approval, and reseeding works` | no click. Server function on development: [capture](evidence/FOUNDATION-LIVE.md) |
| C1 Set budget | `T: own budget: check, reserve, refused over budget, ask, only a person approves, check again, Done waits for confirm` | yes, development: [capture](evidence/HOOK-DENY-LIVE.md) |
| C2 to C4, C6 Rovo agent | `T: manifest: every agent action, its function, its export, its inputs and the skill exist` | **no**. The same budget tools, without the agent, ran on development over Atlassian MCP: [capture](evidence/ROVO-OAUTH-LIVE.md) |
| C5 Approve a chat request | `T: own budget: check, reserve, refused over budget, ask, only a person approves, check again, Done waits for confirm` | no |
| Confirm spend | `T: own budget: check, reserve, refused over budget, ask, only a person approves, check again, Done waits for confirm` | server function on development, scripted person: [capture](evidence/V4-LIVE.md) |
