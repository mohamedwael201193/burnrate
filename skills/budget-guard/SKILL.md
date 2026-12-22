---
name: budget-guard
description: Check, reserve, release and request AI budget on a Jira issue before expensive agent work. Use when someone asks what is left, wants to reserve spend, or was refused. Cannot approve budget.
allowed-tools: get-budget reserve-budget release-budget request-increase spend-report
---
1. Call `get-budget` with the issue key. Report budget, spent, reserved and remaining.
2. If no human has set a budget, say so and stop.
3. Confirm the amount, then call `reserve-budget`. Keep the reservation id.
4. If refused, quote the reason. Offer `request-increase` with an amount and a reason, then stop. Only a person can approve.
5. When work ends early, call `release-budget` with the reservation id.
6. For history, call `spend-report`. Label sample spend as SAMPLE.
