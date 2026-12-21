# Burnrate vs Software top 10: verdict (Opus 5.6)

Written 2026-12-21, late evening EET. Deadline Tue 2026-12-22 22:00 EET. Presentation, video and filing are excluded, so scores are /80 (Technical, Design, Impact, Innovation, 20 each).

Internal note: do not commit this file. It belongs in `idea-phase/`, but writing there was denied.

**Status: PARTIAL. The top-10 ranking is not done.** Read access was denied for TOP10-SHALLOW-SCAN.md, TOP10-SOFTWARE-DEEP.md, ASSISTANT-GAP-ANALYSIS.md and OPUS56-JUDGE.md. Nothing from them is used here. Competitor facts come only from `burnrate/.build/DIGEST.md`, a secondhand digest that itself says to re-check its numbers. The Burnrate findings come from reading the source.

## 1. Verdict

**Burnrate is not first today. Under the tie = fail rule, it fails.**

| Entry | Tech | Design | Impact | Innovation | /80 | Basis |
|---|---|---|---|---|---|---|
| FireDrill | 16 | 20 | 13 | 15 | **64** | DIGEST.md:228, someone else's scoring |
| **Burnrate, now** | 14 | 15 | 12 | 16 | **57** | my judgement, code and screenshots |
| **Burnrate, if every item in section 3 is done and proven** | 17 | 17 | 14 | 17 | **65** | my estimate, not a measurement |

The other Software scores in the digest are /100 totals that include Presentation: The Pit 80, Sore Spot 79, UntilProven 78, Plainsight 76. There is no breakdown, so they cannot be converted to /80. The remaining five of the top 10 are not identified as Software entries in the digest.

65 against 64 is inside scoring noise, and the two scores come from different judges. **An undisputed lead is not supported by the evidence available.**

### Why 57

1. **A judge on a fresh install cannot make it do anything.** Ingest and fallback MCP need `BURNRATE_SECRET`, a Forge variable only the app owner can set (`src/index.js:146`, `static/shared/lib.jsx:134`). The seed script needs it too (`scripts/seed-sample.mjs:153-157`). With no spend, the validator never refuses, because it needs spent > budget (`src/budget.js:81`).
2. **The project cap is display-only.** `validate`, `reserve` and the hook never read it. A project can pass its cap and nothing stops.
3. **The headline is ahead of its proof.** The live hook evidence is a payload fed to the hook, which returned deny (`.build/HOOK-DENY-LIVE.md`). I found no record of a real Claude Code session being stopped.
4. **The `rovo:mcp` call has never run live.** OAuth consent is pending. The MCP bonus rests on it.
5. **The approval rule has a gap and a dead end.** Fallback requests are all recorded as `mcp-agent` (`src/mcp.js:45`), so a developer with Edit Issues can approve their own agent's request, up to $1,000, without project admin. On the Rovo path a solo judge cannot approve their own request, and the message does not say what to do next.
6. **The pushed repo is behind the working tree.** `src/transact.js`, `LICENSE`, `Insights.jsx`, `Queue.jsx` and two test files are untracked. `src/index.js` imports `transact.js`, so committing only tracked files breaks the app.

7. **The deployed build was older than the working tree at 20:33Z.** The live `get_budget` reply (`.build/get-budget-over-live.json`) lacks `projectKey`, `forecast`, `alert80` and `doneGate`, which the current `summary()` returns. Caps, forecast, alerts and the approval queue have no live proof.
8. **The hook has no setup steps.** README, JUDGES and the Setup tab never mention `BURNRATE_MCP_URL`, `BURNRATE_ISSUE` or `.claude/settings.example.json`. A judge cannot turn on the headline feature from the docs.
9. **The docs contradict the evidence index.** README and JUDGES say "verified live" for the Done refusal and the hook. `docs/evidence/README.md:15-24` lists both as pending and says pending rows must not be cited as live proof. The Done refusal is described in prose, with no screenshot or transcript.

### What is already strong

- Per-issue spend from real Claude Code telemetry, with request-id dedupe.
- Two enforcement points, the hook and the Done validator. The Done refusal, human raise and Done pass are recorded as verified live.
- No approve tool for agents. Permission checks fail closed.
- The digest found no direct AI-spend rival in its 29-repo delta (DIGEST.md:239).

## 2. Mechanisms to adapt

Use the idea only: no copied code, text, names or assets. Points are my estimates on the /80 scale and overlap with section 3.

| Rank | Mechanism | Seen in (DIGEST.md) | Points | Effort | Decision |
|---|---|---|---|---|---|
| 1 | Labelled one-click scenario | #34; entries 51, 53, 54, 64, 73 | +2 to +3 | M | Do (item 2) |
| 2 | Refusal a judge can trigger in under 2 minutes | #28, #34, #50 | +1 to +2 | S | Do (item 3) |
| 3 | Second-person sign-off | #54 breakroom | +1 | S | Do (item 5) |
| 4 | Plain known-issues file | #42 pileup | +0.5 | S | Do (item 8) |
| 5 | Tamper-evident event log | #39 keyrook, #60, #71 | +0.5 to +1 | M | Only if items 0-10 are done |
| 6 | Attack drill | #28 Safi | 0 | none | Already in `scripts/rogue-agent-drill.mjs` |

Skip the Teamwork Graph, a Rovo agent, signed attestations and a second app. They widen the surface and do not fix the nine problems above.

## 3. Implementation list, in order

None of these should need a new Forge scope. Confirm that with `forge lint` before deploying, because a scope change forces re-consent.

| # | Change | Files | Done when |
|---|---|---|---|
| 0 | Commit the full working tree by explicit path. **Do not use `git add -A`:** `.build/forge-home/` holds Forge CLI config and is not ignored. Deploy that commit. | repo | A fresh clone passes `npm test` and builds; deployed code matches HEAD |
| 1 | Per-install secret. A Jira admin creates or rotates it in Setup; it is stored in Forge secret storage and shown once. `checkSecret` accepts it as well as the variable. | `src/index.js`, `src/ingest.js`, `src/resolvers.js`, `static/shared/lib.jsx` | On a second site, ingest works using only the Setup tab; a non-admin is refused |
| 2 | "Replay recorded session" on an issue. It runs the real captured events through `applyPoints`, sets the recorded budget and adds the pending request. Label it "Recorded replay" everywhere. Project admin only; refuse if the issue already has spend; include a clear action. | `src/resolvers.js`, panel UI, `docs/evidence/local-recording.json` | A fresh install reaches "over budget" with no terminal |
| 3 | "Check Done gate" button. It runs the validator's decision and shows the exact refusal, marked as a check and not a transition. It must not set `gateSeenAt`. | `src/resolvers.js`, `Panel.jsx` | The refusal shows before the validator is attached; "Done gate" still reads not attached |
| 4 | Enforce the project cap in the validator, `reserve` and `get_budget`, so the hook denies too. Sum ledgers under `ledger:<PROJECT>-`. Use a project-level lock for reservations when a cap is set. | `src/budget.js`, `src/resolvers.js`, `src/mcp.js`, `src/index.js`, hook | Tests: an issue within budget in a project over its cap is refused at all three points; two concurrent reservations cannot both pass the cap |
| 5 | Approving an `mcp-agent` request needs project admin. The self-approval message says a project admin can set the budget directly. | `src/resolvers.js`, `src/budget.js` | Tests: an editor is refused, an admin passes |
| 6 | Prove the hook in a real Claude Code session: tool blocked, person approves, next tool runs. | `docs/evidence/` | Transcript and ledger events with matching times |
| 7 | **Owner step:** OAuth consent for `rovo:mcp`, then `get-budget`, one accepted `reserve-budget`, one refused. | `docs/evidence/` | Three recorded replies. If it fails, remove the bonus claim |
| 8 | Fix the documents (list below) and add `KNOWN_ISSUES.md`. | `README.md`, `JUDGES.md`, `App.jsx` | Each claim matches code or evidence |
| 9 | UI fixes. Show no forecast without at least 24 hours of data (it now says "runs out in about 0 days" from about a minute of spend). Leave over-budget issues out of the "80% alert". Fix the Approve, Approve part and Reject buttons on phones. | `src/budget.js`, `Insights.jsx`, `Queue.jsx`, `dash.css` | New screenshots at 390 and 1280 px |
| 10 | Measure impact: the same task with and without the hook, at least 5 pairs, reporting dollars spent past budget. Publish the result whatever it shows. | `docs/evidence/` | Raw data and sample size in the repo |

**If time runs short:** keep 0, 1, 2, 3, 6, 7 and 8. In place of item 4, rename "Project cap" to "Project alert".

**Freeze:** after the last deploy, run the whole judge path on a second site using the existing install link. Do not regenerate the link.

**Also check before filing:**

- BURN-1's last recorded budget is $0.001, verdict over. Restore it, or seed the state JUDGES.md describes.
- The repo was recorded as private (`.build/PROGRESS.md:34`), but JUDGES.md links it. Confirm judges can open it.
- Add a screenshot or transcript of the Done refusal, then the human raise, then the Done pass, to `docs/evidence/`.

### Document errors to fix (item 8)

- Add hook setup steps to README, JUDGES and the Setup tab.
- Make "verified live" match `docs/evidence/README.md`: capture the proof or change the label.

- README "Lost updates" says writes are unprotected. The working tree has a cross-instance lock (`src/transact.js`). State its remaining limits.
- README says setting a budget needs Edit Issues. Raising it above the current value needs project admin (`src/resolvers.js:115`; a new issue can go up to the $5 default).
- README and the manifest comment say `write:jira-work` only writes the issue property. The app also posts comments (`src/index.js:18`).
- JUDGES.md describes BURN-1 at $2.37 of $2.00 with +$1.00 pending. The seed script creates BURN-3 at $5.63 of $5.00 with +$2.00 pending.
- Setup says "No sample data is ever generated" (`App.jsx:164`), but a seed script ships and item 2 adds a replay.
- "64/64" tests: a static count finds about 88 test declarations across six files. Re-run and publish the real number.

## 4. Pass rule

Call Burnrate first only if all of these hold:

1. Items 0 to 8 are done and proven on a second site.
2. The top 10 are scored /80 by the same judge, using the same rubric, from the deep file.
3. Burnrate leads the best of them by at least 3 points.

## 5. Not checked

- The four denied files, and therefore the real top-10 list.
- `npm test` and the rogue-agent drill: both need approval and were not run.
- The live Jira site, the deployed version and the install link.
- Any competitor's repo or demo.
