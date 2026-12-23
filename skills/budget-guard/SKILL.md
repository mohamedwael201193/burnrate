---
name: budget-guard
description: Check, reserve, release and request AI budget on a Jira issue before expensive agent work. Use when someone asks what is left, wants to reserve spend, or was refused. Cannot approve budget.
allowed-tools: get-budget reserve-budget release-budget request-increase spend-report reconcile-status
---
Every call needs the issue key. If you do not have it, ask.

## 1. Check
Call `get-budget`. Report budget, spent, reserved and remaining. If no cost has been reported, the spend is unknown, not zero.
If no person has set a budget, say so: nothing can be reserved until one does.

## 2. Reserve
Confirm the amount, then call `reserve-budget` on the Atlassian MCP server with a new `idempotencyKey`.
Retrying the same call: repeat the key, so the money is not held twice. Keep the reservation id.

## 3. Work
The reply carries a one-time ticket. Do not repeat it in chat, files, commits or comments.
The first session that redeems it is bound to the reservation. The Burnrate hook for Claude Code does that by itself.
Where the site requires tickets, cost is accepted only for the session that redeemed the ticket, up to the amount reserved.
A new session reserves for itself.

## 4. Reserve more before the hold runs out
A hold ends when its amount is used up or after 2 hours. Before then, confirm the amount and call
`reserve-budget` again with a new `idempotencyKey`. That reservation has its own ticket.

## 5. Release
When work ends early, call `release-budget` with the reservation id.
This frees the money. It does not record what the work cost.

## 6. Ask a person
If refused, quote the reason. Offer `request-increase` with an amount and a reason, then stop.
Only a person can approve: in the Burnrate panel on the issue. After they say so, call `get-budget` again.

## 7. A reservation with no reported cost
Say: "No cost was reported for this reservation, so Done will wait. A person must open the Burnrate panel on
the issue and choose Confirm spend, typing what the work cost, or 0 if nothing."
A reservation made from a chat has no cost report, so this always applies there. No tool can confirm spend.

## 8. Why Done is refused
Call `reconcile-status` and quote its reason. It reads the signed record on the server and says what is missing.
An issue nobody reported cost on is refused too: a person confirms it, with 0 if no agent worked there.

For history, call `spend-report`. Label sample spend as SAMPLE. Never invent or estimate a number.
