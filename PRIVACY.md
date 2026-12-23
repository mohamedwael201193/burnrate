# Burnrate+ privacy policy

Applies to the Burnrate+ app for Jira, its landing page and its demo mirror. Last updated 2026-12-23.

Production runs v4.0.0. Items marked "new" came with v2.27.0 or later, up to 23 December 2026.

## In short

Burnrate+ keeps an AI budget per Jira issue. It runs on Atlassian Forge and stores its data in Atlassian's own app storage. It has no server of its own, makes no outbound requests to third parties, and sells nothing. It answers the agents you connect with that issue's budget, spend and requests.

## What the app stores

| Data | Where | Why |
|---|---|---|
| Issue key, budget, spend, token counts, reservations, model names | Forge storage, on your site | The budget itself |
| Session IDs and shortened hashes of request IDs from the agent's telemetry | Forge storage | So the same request is never counted twice |
| Name of a tool the agent was stopped before, for example `Bash` | Forge storage | The stop record in the panel |
| New: a shortened hash of the session ID a ticket is bound to, and of cost held for that session | Forge storage | So cost counts against the right reservation |
| New: hashes of spend tickets and of idempotency keys, and cost held for want of a ticket | Forge storage | To check a ticket, to make a retry safe, and so a person can confirm the cost |
| New: when spend is confirmed, the confirmer's **account ID**, the amount, the time and their note | Forge storage | The receipt for that decision |
| New: the site settings record, with the account ID of who changed it and when (on a new install, who made the first secret) | Forge storage | To apply the site's rules |
| The reason an agent or person typed for a budget request or a rejection | Forge storage, and in a Jira comment on that issue for a request | So a person can decide |
| **Atlassian account ID** of whoever set a budget, reserved, asked, approved, rejected, set a project cap, seeded the sample or made an agent secret (new: or confirmed spend, or changed a site setting) | Forge storage | Receipts, and the rule that nobody approves their own request |
| New: the provider's signed cost and request count for the issue, the time its log was read up to, and the public key that checks it, with the account ID of who set the key | Forge storage | To compare reported cost with billed cost. The private key never reaches the app |
| New: the IDs of projects whose workflow carries the gate | Forge storage | To take the gate off before an uninstall |
| The agent secret of each project | Forge secret storage, encrypted; a hash beside it | To check the agent's requests, and that they stay in that project |
| New: a signing key, made by the app | Forge secret storage, encrypted | To notice a record changed by anything but the app. The signature is made over the whole record, account IDs included, and is not readable back |
| Budget totals and verdict for the issue | The `burnrate` property on the Jira issue | So JQL can search them. No account ID is in it |

New: the dashboard gadget, the badge on an issue and the Confluence macro store nothing more. They show budgets, spend and decisions for issues the reader can see in Jira, with no account ID and no typed reason.

An account ID is the only personal data the app keeps on purpose. It stores no names, email addresses or avatars.

## What the app receives but does not keep

Claude Code's telemetry can carry more than cost, for example a user's email address, depending on how you set it up. Burnrate+ reads the issue key, session ID, request ID, model, cost and token counts from each message and discards the rest. It does not store or log the message.

That includes prompt text. Claude Code leaves it out of telemetry by default; if you switch it on, Burnrate+ discards it with the rest. The hook sends the issue key and the name of the tool, nothing about its input. New: after a reservation it also sends the app the one-time ticket, the session ID and, if you set `BURNRATE_ACTOR`, your account ID.

The optional gate runs on your own machine, between Claude Code and the Anthropic API. It passes each request on with your own sign-in, and asks the same API to count its tokens first. It stores no prompts, answers or sign-ins, and sends Burnrate+ only the issue key, session ID, request ID, model, cost and token counts. When a request does not fit the budget, it also sends an increase request: an amount and a short reason, which are stored like any other budget request.

## Account IDs: reporting and erasure

Once a week, on each site, the app reports the account IDs it holds to Atlassian through the [privacy API](https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/). When Atlassian answers that an account is closed, its ID is replaced by `closed-account` everywhere in the app's storage. The amounts and dates stay. The code is in [`src/privacy.js`](src/privacy.js).

**Status, 23 December 2026:** run by hand on live Forge (the development install, v4), the report was accepted by Atlassian ([record](docs/evidence/V4-LIVE.md)). The weekly schedule has not been seen firing by itself yet. If you need an erasure at once, ask through [SUPPORT.md](SUPPORT.md).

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
| `write:jira-work` | The `burnrate` issue property, the app's comments, and the guided demo's own ticket |
| `report:personal-data` | The weekly account-ID report described above |
| `manage:jira-configuration` | Putting the Done gate on a workflow and taking it off, when a Jira admin presses the button or the app is uninstalled |

## Landing page and demo mirror

Both are static pages on Vercel. They set no cookies and use no analytics. The mirror keeps its sample data in your browser tab and drops it when you close the tab. Vercel, as the host, processes ordinary request data such as IP addresses under its own policy.

## Questions, access and deletion

See [SUPPORT.md](SUPPORT.md). Changes to this policy are commits to this file.
