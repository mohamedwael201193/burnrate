# Burnrate+ demo video

Length 2:49, 1920×1080, narrated, English captions. Status: built on 22 December 2026, **not uploaded yet**. The owner uploads it to YouTube as Public.

## Where each part was filmed

Every filmed scene names its source on screen. In short:

| Source | Scenes | What is real | What is not |
|---|---|---|---|
| Local stand-in for Jira | the agent chain, the dashboard | The Claude Code sessions, their cost, the hook, the ledger, the panel and the Done check are the app's own code and a real agent | Jira is faked. The clicks were made by a script. The agent used our backup endpoint, not Atlassian MCP. The dashboard shows sample data |
| Live Jira Cloud, **production** install | Jira refuses Done, and the JQL search | Requests to Jira's REST API and Jira's own answers, 22 December 2026 | The budget and spend on that issue are sample data. It is drawn from the recorded answers, not a screen recording of Jira |
| Live Atlassian MCP, **development** install | the five tools | Listed over OAuth on 21 December 2026; four called, `spend-report` not | It is drawn from the recorded calls, not a screen recording |

No run has joined all of these in one go. The film does not say it did.

The opening and the scene at 1:29 are the $0.35 run. Everything from 0:23 to 1:29 is the $0.40 run. The $0.40 run was asked for one file per step, which is why it was caught in time; two other runs finished their work before the hook saw the cost. All are in [`evidence/BILLING-SESSION.md`](evidence/BILLING-SESSION.md).

## Scene by scene

| Time | On screen | Narration |
|---|---|---|
| 0:00 | Claude Code: its test command comes back denied, $0.3596 of $0.35 | This coding agent just tried to run its tests, and was refused. Its Jira ticket is out of budget. |
| 0:06 | The problem, with the cost figure and its source | Teams now hand Jira tickets to coding agents. Anthropic puts the average cost at about thirteen dollars per developer, per active day. But nothing on the ticket shows what the work cost, and nobody on the ticket can say stop. Burnrate Plus gives the ticket a budget, and enforces it. |
| 0:23 | The ticket, and a $0.40 budget typed into the panel | Here is one whole ticket, with a real agent and its real cost. The job is a refactor, fourteen files long. A person sets the limit. Forty cents. |
| 0:33 | The setup line and its check | One line connects a project folder, and says whether the next tool call would run. |
| 0:40 | The agent works, file by file. Blue ticks, then yellow | The agent reserves money before it works. Those are the blue ticks. Then it goes file by file, as it was asked to, and the real price of each request turns the ticks yellow. |
| 0:52 | The 80% note, then the request with its reason | At eighty percent, it is told to wrap up. It finishes its step, reports twelve of fourteen files done, and asks for fifteen cents more. It has no tool to approve. |
| 1:02 | The last cost lands. Both checks turn red | Its last requests land, just under three cents over. From here, its next tool call would be denied, and Done is refused. |
| 1:10 | Approve is clicked. The receipt prints | Only a person can approve more. One click moves the limit, and prints a receipt. |
| 1:17 | The same session finishes. Done opens | The same session picks up, and finishes the job. All twenty-one tests pass, it hands back what it did not spend, and Done opens. The ledger matches Claude Code’s own total, to the last digit. |
| 1:29 | The denied command again, from the $0.35 run | And an agent that runs past its limit? That is the one you saw first. Its next command was denied, before it ran. |
| 1:37 | Jira’s own refusal, then the JQL search | This is the live app in Jira Cloud, answering over Jira’s own interface for programs. The data is a sample. The ticket is over budget, so Jira itself refuses to move it to Done. And one search finds every ticket over its limit. |
| 1:52 | The MCP calls and the tool list | The session you saw used our backup endpoint. These calls went through Atlassian’s own MCP server, using the Forge `rovo:mcp` module, signed in as a Jira user. Reserve fifty cents: accepted. Reserve five dollars: refused. There are five tools, and none of them approves. |
| 2:12 | The dashboard | Team leads get every ticket on one dashboard: who is over, who is waiting, and the smallest approval that unblocks the work. |
| 2:20 | What it runs on, and the measured overshoot | It is one Forge app, for Jira, with no servers of its own. And it is honest about its limit. Cost arrives after each request, so a ticket can overshoot. In this film’s runs, by three to thirteen cents. So we built a gate that checks before each request. In seven more runs, none went over. |
| 2:39 | Close | Play it in your browser, or load the sample on your own site in one click. Burnrate Plus. The meter runs. A person decides. |

## Where the numbers come from

| Said or shown | Source |
|---|---|
| Both agent runs, 12 of 14 files, 21 tests, the overshoot in cents | [`evidence/BILLING-SESSION.md`](evidence/BILLING-SESSION.md) |
| Seven more runs through the gate, none over | [`evidence/GATE-SESSION.md`](evidence/GATE-SESSION.md) |
| Up to 3.05× on limits under one cent | [`EVIDENCE.md`](EVIDENCE.md#overshoot-in-the-recorded-session-npm-run-replay) |
| Jira refuses Done, and the JQL result | [`evidence/PRODUCTION-DEPLOY.md`](evidence/PRODUCTION-DEPLOY.md) |
| Reserve $0.50 accepted, $5 refused, five tools | [`evidence/ROVO-OAUTH-LIVE.md`](evidence/ROVO-OAUTH-LIVE.md) |
| About $13 per developer per active day | [Claude Code docs, "Manage costs"](https://code.claude.com/docs/en/costs) |

The narration is a synthetic voice (Kokoro, open licence, run locally). There is no music. No savings figure is claimed, because none was measured. Filmed scenes are sped up where the label says so.

## For the YouTube page

Title:

```
Burnrate+: a budget on the Jira ticket that stops the coding agent
```

Description:

```
Burnrate+ is a Forge app for Jira. It puts a coding agent's real cost on the ticket, denies the agent's next tool call when the budget is gone, and lets only a person approve more.

Play the demo in your browser: https://burnrate-james32135s-projects.vercel.app/demo/
Judge guide: https://burnrate-james32135s-projects.vercel.app/judges.html
Evidence: https://burnrate-james32135s-projects.vercel.app/proof.html

The agent runs are real Claude Code sessions on a local stand-in for Jira. The Done refusal is live Jira Cloud on the production install, with sample data. The MCP calls were recorded live on the development install. The narration is a synthetic voice.

0:00 The agent is out of budget
0:23 One ticket, one agent, 40 cents
0:52 Told to wrap up, asks for more, Done refused
1:10 A person approves, the session finishes
1:37 Live Jira refuses Done
1:52 Through Atlassian MCP
2:12 Dashboard and limits
```
