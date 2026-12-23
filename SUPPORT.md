# Burnrate+ support

**Ask, report a bug, or make a privacy request:** leave a comment on the Burnrate+ project page on Devpost. It is public, so leave out
secrets, webtrigger URLs, account IDs and anything private about your site. For anything private, say only that, and you will be given another way
to send the details.

## Before you write

| What you see | What it means |
|---|---|
| "bad secret" (HTTP 401) | No agent secret was made for that project, it was replaced, or it is from before v4. A site admin makes or copies it in the Burnrate+ dashboard, Setup tab |
| `PROJECT_NOT_ALLOWED` | The secret belongs to another project. Use the one of the issue's own project |
| "is not the file Burnrate Setup expects" | A download does not match the SHA-256 the app carries. Do not run it; reload Setup and copy the line again |
| Every tool call is denied with "could not check the budget" | The hook cannot reach the app. Check `BURNRATE_MCP_URL`, `BURNRATE_SECRET` and `BURNRATE_ISSUE`. It denies on purpose when it cannot check |
| Every tool call is denied with "BURNRATE_MCP_URL is not set" | Claude Code was started without the address of the budget. Start it with `source .claude/burnrate.env && claude` |
| `RESERVATION_REQUIRED` | The agent has to reserve through the Atlassian MCP server before other tools. Enable the app's tools, then sign in with `/mcp`. This rule is in the repository's hook, on by default |
| `TICKET_REQUIRED` or another `TICKET_` code | The session holds no usable spend ticket. Reserve again through the Atlassian MCP server, and check `BURNRATE_ISSUE` and `BURNRATE_ACTOR`. |
| "A person must confirm" on Move to Done | An agent reserved and reported no cost, or cost arrived without a ticket. Open the panel and choose **Confirm spend**. |
| "Burnrate has no spend receipt" on Move to Done | AI work was planned or done here, or the site asks for a receipt on every issue, and nothing proves the cost. A project admin chooses **Confirm spend** and types it, 0 if no agent worked on it. The rule is in the dashboard, **Rules for this site**. |
| "reported … vs verified provider usage …" on Move to Done | The provider billed more than was reported here. Open the panel: **Confirm spend** has the missing amount filled in |
| "provider's log has been read up to" on Move to Done | Strict verification is on, and the last signed receipt is older than the agent's last work. Wait for the next one, or check that the receipt job still runs |
| "does not match its signature" on Move to Done | The stored record was changed by something other than Burnrate. Check the amounts in the panel, then **Confirm spend**. |
| "Not checked yet" on Move to Done | An admin has not added the Burnrate validator to the Done transition, or nobody has used that transition since |
| **Confirm spend** is refused | It needs a project admin, and not the account the agent worked under. On a site with one admin, a Jira site admin can turn on single-user mode: dashboard, **Rules for this site** |
| Approve is refused | The request has no verified person behind it, or it is your own. A project admin, or a Jira admin who can see the project, can approve it |
| The Atlassian sign-in for the MCP tools shows no site to pick | A site admin has to enable the app's tools once: Atlassian Administration, Apps, Sites, your site, Connected apps, Burnrate+, Details, **Enable tools** |

## Useful in a report

The issue key, what you clicked, the exact message, the time, and whether the panel shows a SAMPLE badge.

## Removing the app

A site admin uninstalls it under Connected apps. What happens to the data is in [PRIVACY.md](PRIVACY.md).
