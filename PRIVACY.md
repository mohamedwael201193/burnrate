# Burnrate+ privacy policy

Applies to the Burnrate+ app for Jira, its landing page and its demo mirror. Last updated 2026-12-22.

## In short

Burnrate+ keeps an AI budget per Jira issue. It runs on Atlassian Forge and stores its data in Atlassian's own app storage. It has no server of its own, makes no outbound requests to third parties, and sells nothing. It answers the agents you connect with that issue's budget, spend and requests.

## What the app stores

| Data | Where | Why |
|---|---|---|
| Issue key, budget, spend, token counts, reservations, model names | Forge storage, on your site | The budget itself |
| Session IDs and shortened hashes of request IDs from the agent's telemetry | Forge storage | So the same request is never counted twice |
| Name of a tool the agent was stopped before, for example `Bash` | Forge storage | The stop record in the panel |
| The reason an agent or person typed for a budget request or a rejection | Forge storage, and in a Jira comment on that issue for a request | So a person can decide |
| **Atlassian account ID** of whoever set a budget, reserved, asked, approved, rejected, seeded the sample or generated the secret | Forge storage | Receipts, and the rule that nobody approves their own request |
| The install secret | Forge secret storage, encrypted; a hash beside it | To check the agent's requests |
| Budget totals and verdict for the issue | The `burnrate` property on the Jira issue | So JQL can search them. No account ID is in it |

An account ID is the only personal data the app keeps on purpose. It stores no names, email addresses or avatars.

## What the app receives but does not keep

Claude Code's telemetry can carry more than cost, for example a user's email address, depending on how you set it up. Burnrate+ reads the issue key, session ID, request ID, model, cost and token counts from each message and discards the rest. It does not store or log the message.

That includes prompt text. Claude Code leaves it out of telemetry by default; if you switch it on, Burnrate+ discards it with the rest. The hook sends the issue key and the name of the tool, nothing about its input.

The optional gate runs on your own machine, between Claude Code and the Anthropic API. It passes each request on with your own sign-in, and asks the same API to count its tokens first. It stores no prompts, answers or sign-ins, and sends Burnrate+ only the issue key, session ID, request ID, model, cost and token counts. When a request does not fit the budget, it also sends an increase request: an amount and a short reason, which are stored like any other budget request.

## Account IDs: reporting and erasure

Once a week, on each site, the app reports the account IDs it holds to Atlassian through the [privacy API](https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/). When Atlassian answers that an account is closed, its ID is replaced by `closed-account` everywhere in the app's storage. The amounts and dates stay. The code is in [`src/privacy.js`](src/privacy.js).

**Status, 22 December 2026:** this shipped today and its first run on a live site has not been confirmed. Atlassian may also ask for one more permission before it accepts the reports. Until this note is removed, ask for an erasure through [SUPPORT.md](SUPPORT.md) instead of relying on the weekly run.

## Where data is, and for how long

- Data stays in Forge storage and follows the data residency of the Jira site it belongs to.
- The app has no permission to send data outside Atlassian, and its manifest declares none.
- A sample can be cleared at any time from the panel or the dashboard. Other data stays until the app is uninstalled. Atlassian then deletes it after its own [retention period](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/).
- Comments the app posted stay on the Jira issue, like any other comment, until someone deletes them.

## Permissions

| Scope | Used for |
|---|---|
| `storage:app` | Everything in the first table |
| `read:jira-work` | Checking, as the person clicking, which issues they may see or edit |
| `write:jira-work` | The `burnrate` issue property and the app's comments |

## Landing page and demo mirror

Both are static pages on Vercel. They set no cookies and use no analytics. The mirror keeps its sample data in your browser tab and drops it when you close the tab. Vercel, as the host, processes ordinary request data such as IP addresses under its own policy.

## Questions, access and deletion

See [SUPPORT.md](SUPPORT.md). Changes to this policy are commits to this file.
