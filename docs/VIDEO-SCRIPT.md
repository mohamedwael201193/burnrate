# Burnrate+ demo video

Length 2:19, 1920×1080, narrated, English captions. Status: built on 22 December 2026, **not uploaded yet**. The owner uploads it to YouTube as Public.

## Where each part was filmed

Every scene names its source on screen. In short:

| Source | Scenes | What is real | What is not |
|---|---|---|---|
| Local stand-in for Jira | the agent chain, the dashboard | The Claude Code session, its cost, the hook, the ledger and the panel are the app's own code and a real agent | Jira is faked. The clicks were made by a script. The dashboard shows sample data |
| Live Jira Cloud, **production** install | Jira refuses Done, and the JQL search | Requests to Jira's REST API and Jira's own answers, 22 December 2026 | The budget and spend on that issue are sample data. It is drawn from the recorded answers, not a screen recording of Jira |
| Live Atlassian MCP, **development** install | the five tools | Calls made over OAuth on 21 December 2026 | It is drawn from the recorded calls, not a screen recording |

No run has joined all of these in one go. The film does not say it did.

## Scene by scene

| Time | On screen | Narration |
|---|---|---|
| 0:00 | Claude Code: the next edit comes back denied | This coding agent just tried to edit a file, and was refused. Its Jira ticket is out of budget. |
| 0:06 | The problem, with the cost figure and its source | Teams now hand Jira tickets to coding agents. Anthropic puts the average cost at about thirteen dollars per developer, per active day. But nothing on the ticket shows what the work cost, and nobody on the ticket can say stop. Burnrate Plus gives the ticket a budget, and enforces it. |
| 0:24 | The task, and a budget typed into the panel | Here is the whole chain, with a real agent and its real cost. A person sets the limit on the issue. A third of a cent, so it runs out on camera. |
| 0:33 | The setup command and its check | One command connects a project folder, and says whether the next tool call would run. |
| 0:39 | The agent works. Blue ticks, then yellow | The agent reserves money before it works. Those are the blue ticks. Then it fixes the first bug, and the real price of each request turns the ticks yellow. |
| 0:51 | The denial, and the request | At the limit, its next edit is denied before it runs. The agent can ask for more, and say why. It has no tool to approve. |
| 1:01 | Approve is clicked. The receipt prints | Only a person can. One click moves the limit, and prints a receipt. |
| 1:07 | The same session finishes | The same session picks up, and finishes the job. Three of three tests pass, and the ledger matches Claude Code's own total, to eight decimals. |
| 1:18 | Jira's own refusal, then the JQL search | And this is live Jira, on the production install, with sample data. The ticket is over budget, so Jira itself refuses to move it to Done. The budget is searchable too: one query finds every ticket over its limit. |
| 1:32 | The MCP calls and the tool list | Agents reach the budget through Atlassian's own MCP server, using the Forge `rovo:mcp` module, signed in as a Jira user. Reserve fifty cents: accepted. Reserve five dollars: refused. There are five tools, and none of them approves. |
| 1:50 | The dashboard | Team leads get every ticket on one dashboard: who is over, who is waiting, and the smallest approval that unblocks the work. |
| 1:58 | What it runs on, and the measured overshoot | It is one Forge app, for Jira, with no servers of its own. And it is honest about its limit. Cost arrives after each request, so a ticket can overshoot. We measured that, and we publish it. |
| 2:10 | Close | Play it in your browser, or load the sample on your own site in one click. Burnrate Plus. The meter runs. A person decides. |

## Where the numbers come from

| Said or shown | Source |
|---|---|
| The agent session: $0.0035 budget, denied at $0.0036, +$0.01 approved, $0.0088 at the end | [`evidence/CODING-SESSION.md`](evidence/CODING-SESSION.md) |
| Jira refuses Done, and the JQL result | [`evidence/PRODUCTION-DEPLOY.md`](evidence/PRODUCTION-DEPLOY.md) |
| Reserve $0.50 accepted, $5 refused, five tools | [`evidence/ROVO-OAUTH-LIVE.md`](evidence/ROVO-OAUTH-LIVE.md) |
| About $13 per developer per active day | [Claude Code docs, "Manage costs"](https://code.claude.com/docs/en/costs) |
| How far a ticket can overshoot | [`JUDGES.md`](../JUDGES.md) |

The narration is a synthetic voice (Kokoro, open licence, run locally). There is no music. No savings figure is claimed, because none was measured. The filmed session is sped up where the label says so.

## For the YouTube page

Title:

```
Burnrate+: a budget on the Jira ticket that stops the coding agent
```

Description:

```
Burnrate+ is a Forge app for Jira. It puts a coding agent's real cost on the ticket, denies the agent's next tool call when the budget is gone, and lets only a person approve more.

Play the demo in your browser: https://burnrate-mirror.vercel.app
Judge guide: https://burnrate-james32135s-projects.vercel.app/judges.html
Evidence: https://burnrate-james32135s-projects.vercel.app/proof.html

The agent chain is a real Claude Code session on a local stand-in for Jira. The Done refusal is live Jira Cloud on the production install, with sample data. The MCP calls were recorded live on the development install. The narration is a synthetic voice.

0:00 The agent is out of budget
0:24 One agent, one small budget
0:51 Denied, asked, approved, finished
1:18 Live Jira refuses Done
1:32 Through Atlassian MCP
1:50 Dashboard and limits
```
