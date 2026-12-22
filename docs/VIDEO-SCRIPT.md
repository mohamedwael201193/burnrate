# Burnrate+ demo video — script

Output: `burnrate-demo.mp4` (1920×1080, 2:52, under the 5-minute limit).
Captions are burned into every scene; there is no voice track (silent audio
track only), so the video reads correctly muted. Built with ffmpeg from the
existing screens in `docs/screens/` plus the landing hero crop. The landing
screenshot is cropped to the hero only. NOTE: this cut predates the live hook
deny (2026-12-21T20:33:20Z) and the design-redo screens (regenerated
2026-12-21); its on-screen "hook pending" wording is stale and scenes 1 and 9
must be recut before upload — do not present this cut as current status. Dashboard and panel screens are the local recording and keep their
on-screen "Local harness, recorded Claude Code spend. Not a live Forge site."
banner; captions say so too.

## Honesty rules applied

- The $2.00 / $2.37 / +$1.00 numbers are a **sample scenario** and are labelled
  "sample" on every scene that uses them. They are not real spend.
- Recorded local amounts are fractions of a cent from short Claude Code test
  sessions, and are described that way.
- Verified live 2026-12-21: Forge deploy + install on
  burnrate.atlassian.net, OpenTelemetry ingest (real spend landed), issue
  property mirrored, Done refusal in Jira followed by a human budget raise and
  Done passing, external MCP tools enabled in Atlassian Admin (development install only), install link
  obtained (click-through: already-installed), backend tests 187/187 (local), the
  `PreToolUse` hook deny at 2026-12-21T20:33:20Z (BURN-1 budget $0.001, spent
  $0.00449301, `permissionDecision: deny`; `docs/evidence/HOOK-DENY-LIVE.md`), and
  the `rovo:mcp` OAuth call verified live 2026-12-21T22:28Z
  (`docs/evidence/ROVO-OAUTH-LIVE.md`).
- Still pending, stated as pending and never claimed: the YouTube upload of
  this video (production v2.20.0 was deployed 2026-12-22). This video cut predates
  the hook and OAuth proofs, so its on-screen pending wording must be recut
  (scenes 1 and 9) before upload.
- No savings or impact figure is claimed; none has been measured.

## Recut plan (not recorded yet)

Open on the refusal, not on the landing page. Every shot names where it was
filmed. Drop a shot rather than describe something the footage does not show.

| Time | Shot | Say or caption | Needs first |
|---|---|---|---|
| 0:00–0:12 | Claude Code: the tool call comes back denied | "This agent just ran out of budget. It cannot give itself more." | — |
| 0:12–0:30 | The same Jira issue: meter past the post, request waiting | "The budget lives on the ticket. SAMPLE data." | Load sample on the live site |
| 0:30–1:05 | Claude Code calling get-budget, then a refused reserve-budget, through `rovo:mcp` | "Through Atlassian's MCP, signed in as a Jira user. The refusal says what to do next." | **Enable tools** on the production install, then the `/mcp` sign-in. Expect tool names ending `_production` |
| 1:05–1:35 | Jira refuses Done, a person approves in the panel, Done passes | "Only a person can approve. There is no tool for it." | One click on **Approve +$1.00** by a Jira admin (BURN-1 is over budget now) |
| 1:35–2:05 | The whole recorded session: stopped, approved, resumed | "Local harness, real Claude Code cost." | — |
| 2:05–2:30 | Terminal: `npm run replay` | "It stopped at 3.05 times a tiny budget. We publish how late it is." | — |
| 2:30–2:50 | README, "Try to break it" | "Remove the hook and you are past the stop. Here is what still holds." | — |
| 2:50–3:00 | Close card | "The meter runs. A person decides." | — |

## Scenes in the old cut

| Time | On screen | Burned-in caption |
|---|---|---|
| 0:00–0:14 | STOP card, sample pills $2.00 / $2.37 / +$1.00 | Sample: $2.00 budget, $2.37 spent, agent asks for +$1.00. A person must approve more before work resumes. STALE in this cut: hook deny verified live 2026-12-21T20:33:20Z — recut caption before upload. |
| 0:14–0:30 | Landing hero (cropped) | Claude Code reports real cost over OpenTelemetry. Burnrate+ puts that cost on the ticket, not in a monthly invoice surprise. |
| 0:30–0:48 | Sample budget bar and three steps | Sample numbers only: the agent cannot approve itself. It requests +$1.00; a human approves in the panel; budget becomes $3.00. |
| 0:48–1:08 | Panel over budget (local recording) | This screen is the local harness, labelled on screen: recorded Claude Code spend, fractions of a cent from short test sessions. OTel ingest verified live 2026-12-21. |
| 1:08–1:26 | Dashboard Setup tab (local recording) | Tools: get-budget, reserve-budget, release-budget, request-increase, spend-report. There is no approve tool for the agent. |
| 1:26–1:44 | Panel "Done is blocked" (local recording) | Verified live in Jira 2026-12-21: Done was refused over budget, a human raised the budget, then Done passed. |
| 1:44–2:00 | Panel after approval (local recording) | Local recording: approval clicked in the harness. In Jira, approve and set-budget require Edit Issues and record the approver. |
| 2:00–2:16 | Dashboard Overview (local recording) | Local-recording dashboard: portfolio budget, real OpenTelemetry spend, reservations, and issues over budget in one view. |
| 2:16–2:38 | Honest status table | STALE in this cut — recut: hook deny + Done refusal/raise/pass + `rovo:mcp` OAuth verified live, backend 187/187; no savings figure claimed. |
| 2:38–2:52 | Close card | Burnrate+: real agent cost on the Jira issue, Done refused over budget, and no agent tool that can approve more. Sample scenario restated. |

## Rebuild notes

Slides were composed at 1920×1080 from `docs/screens/*.png` (landing hero
crop, panel-over, panel-approved, dashboard overview and setup) with headline
and caption text, then concatenated with ffmpeg (`libx264`, CRF 20, 30 fps,
0.4 s fades, silent AAC track, faststart). The hook block is now verified live
(2026-12-21T20:33:20Z) and design-redo screens are regenerated, so rebuild
from the new `docs/screens/` and update scenes 1 and 9 before upload; the `rovo:mcp` OAuth call has since landed (2026-12-21T22:28Z), so the
status scene must show it verified. Do not reuse this cut as-is.
