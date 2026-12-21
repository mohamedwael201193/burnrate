# Dashboard live proof — parent browser checklist

Status: NOT yet captured live. Dashboard screens in `.build/screens/` are local-harness.
Panel budget cut/raise and Done refusal were verified live in Jira 2026-12-21.
This file is the exact capture sequence for the parent agent's browser (user Chrome).

## Sequence (burnrate.atlassian.net, signed in as Mohamed)
1. Open BURN-1, Burnrate panel: screenshot budget/spent/reserved/remaining + verdict.
2. Apps → Burnrate+ dashboard (production/unbadged entry, not Dev): Overview screenshot;
   confirm BURN-1 row numbers match panel exactly (spent/reserved/remaining/verdict).
3. Issues tab screenshot; Activity tab screenshot; Setup tab screenshot (connect info,
   rovo MCP URL present, no secret shown).
4. Approval queue: create request via fallback MCP request_increase (small amount),
   dashboard queue shows it; approve partial from dashboard; panel budget increases by
   granted amount; Jira comment appears on BURN-1. Screenshot each state.
5. Project cap: set cap as admin from dashboard, screenshot cap bar + alert state;
   attempt reserve beyond cap via MCP, expect refusal naming project cap.
6. Light + dark Jira theme screenshots of dashboard Overview.
7. Record: date/time EET, app version shown, commit deployed, any mismatch panel vs dashboard.

## Pass criteria
- Panel and dashboard numbers identical after reload.
- Queue approve/reject/partial work live; self-approval refused live if requester == approver.
- Project cap refusal live. No secret anywhere on screen. No overlap/blank frame.
