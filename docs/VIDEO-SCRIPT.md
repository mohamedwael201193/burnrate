# Burnrate+ demo video — script

Output: `burnrate-demo.mp4` (1920×1080, 2:52, under the 5-minute limit).
Captions are burned into every scene; there is no voice track (silent audio
track only), so the video reads correctly muted. Built with ffmpeg from the
existing screens in `.build/screens/` plus the landing hero crop. The landing
screenshot is cropped to the hero only, because its lower Status section is
stale. Dashboard and panel screens are the local recording and keep their
on-screen "Local harness, recorded Claude Code spend. Not a live Forge site."
banner; captions say so too.

## Honesty rules applied

- The $2.00 / $2.37 / +$1.00 numbers are a **sample scenario** and are labelled
  "sample" on every scene that uses them. They are not real spend.
- Recorded local amounts are fractions of a cent from short Claude Code test
  sessions, and are described that way.
- Verified live 2026-12-21 (stated as such): Forge deploy + install on
  burnrate.atlassian.net, OpenTelemetry ingest (real spend landed), issue
  property mirrored, Done refusal in Jira followed by a human budget raise and
  Done passing, and external MCP tools enabled in Atlassian Admin.
- Pending, stated as pending and never claimed: the `PreToolUse` hook block
  live test, and a `rovo:mcp` OAuth call from Claude Code. Enabling external
  MCP tools is not presented as a completed `rovo:mcp` call.
  `.build/LIVE-PROOF.md` (checked again after it appeared during production)
  confirms both: hook deny not run, and the official `rovo:mcp` endpoint live
  but waiting on interactive OAuth consent. It also records the fallback MCP
  endpoint answering live with exactly five tools and no approve tool.
- No savings or impact figure is claimed; none has been measured.

## Scenes

| Time | On screen | Burned-in caption |
|---|---|---|
| 0:00–0:14 | STOP card, sample pills $2.00 / $2.37 / +$1.00 | Sample: $2.00 budget, $2.37 spent, agent asks for +$1.00. A person must approve more before work resumes. Hook live test pending, stated on screen. |
| 0:14–0:30 | Landing hero (cropped) | Claude Code reports real cost over OpenTelemetry. Burnrate+ puts that cost on the ticket, not in a monthly invoice surprise. |
| 0:30–0:48 | Sample budget bar and three steps | Sample numbers only: the agent cannot approve itself. It requests +$1.00; a human approves in the panel; budget becomes $3.00. |
| 0:48–1:08 | Panel over budget (local recording) | This screen is the local harness, labelled on screen: recorded Claude Code spend, fractions of a cent from short test sessions. OTel ingest verified live 2026-12-21. |
| 1:08–1:26 | Dashboard Setup tab (local recording) | Tools: get-budget, reserve-budget, release-budget, request-increase, spend-report. There is no approve tool for the agent. |
| 1:26–1:44 | Panel "Done is blocked" (local recording) | Verified live in Jira 2026-12-21: Done was refused over budget, a human raised the budget, then Done passed. |
| 1:44–2:00 | Panel after approval (local recording) | Local recording: approval clicked in the harness. In Jira, approve and set-budget require Edit Issues and record the approver. |
| 2:00–2:16 | Dashboard Overview (local recording) | Local-recording dashboard: portfolio budget, real OpenTelemetry spend, reservations, and issues over budget in one view. |
| 2:16–2:38 | Honest status table | Verified live vs pending — hook block live test and `rovo:mcp` OAuth call pending; no savings figure claimed. |
| 2:38–2:52 | Close card | Burnrate+: real agent cost on the Jira issue, Done refused over budget, and no agent tool that can approve more. Sample scenario restated. |

## Rebuild notes

Slides were composed at 1920×1080 from `.build/screens/*.png` (landing hero
crop, panel-over, panel-approved, dashboard overview and setup) with headline
and caption text, then concatenated with ffmpeg (`libx264`, CRF 20, 30 fps,
0.4 s fades, silent AAC track, faststart). If the hook block or the
`rovo:mcp` OAuth call is verified live later, update scenes 1 and 9 and this
file together — do not reuse this cut with stronger claims.
