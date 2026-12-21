# DIGEST — Burnrate+ (Codegeist 2026), reader output

- Role: cheap READER pass. Read-only. No code written. One output file.
- Generated 2026-12-21 on the build VM (container clock; EET not confirmed).
- Provenance: Sections 1–4 are compiled from reader notes taken in the first pass. The raw text of those files is not in the current context, so re-check any exact quote before it goes into the product, the README, or the Devpost text.
- This pass re-read: REVERSE-ENGINEERING-TOP100.md lines 801–1200 (now complete: 1–800 and 1201–1574 from the first pass, 801–1200 this pass), and all 8 identity-design zip entries (raw, this pass).
- Excluded by instruction: `/home/hatch/workspace/user/files/env-80ae9980.txt` was NOT opened or printed. Nothing in this file comes from it.
- Not in the reader set and left untouched: `.build/PROGRESS.md`, `.build/claude.log`, `.build/raw/`. `.build/PROMPT.md` was read for format only.

---

## 0. File inventory and denominator

**Denominator: 34 of 34 named items processed** — 26 of 26 text files read (the identity zip counted once; its 8 entries read individually), 7 of 7 images probed, 1 of 1 video sampled. Corpus-level exclusions are listed in §0.2 with counts.

### 0.1 Named set

| # | File (under `/home/hatch/workspace/`) | Bytes | Status |
|---|---|---|---|
| 1 | codegeist-2026/guide-v2/GUIDE.md | 5,322 | READ (43 lines) |
| 2 | codegeist-2026/guide-v2/OFFICIAL-TABS.md | 20,697 | READ (301 lines) |
| 3 | codegeist-2026/guide-v2/COMPETITORS-DEEP.md | 89,816 | READ (584 lines, whole file) |
| 4 | codegeist-2026/guide-v2/REVERSE-ENGINEERING-TOP100.md | 184,246 | READ (1,574 lines; 801–1200 re-read this pass) |
| 5 | codegeist-2026/guide-v2/DOCS.md | 48,628 | READ (349 lines) |
| 6 | codegeist-2026/guide-v2/GITHUB.md | 17,884 | READ (119 lines) |
| 7 | codegeist-2026/guide-v2/YOUTUBE.md | 16,672 | READ (74 lines) |
| 8 | codegeist-2026/guide-v2/PAST-WINNERS-DEEP.md | 18,528 | READ (250 lines) |
| 9 | codegeist-2026/guide-v2/UX-INSPECTION.md | 17,086 | READ (215 lines) |
| 10 | codegeist-2026/idea-phase/OPUS-CONFRONTATION.md | 24,967 | READ (312 lines) |
| 11 | codegeist-2026/idea-phase/NEON-CONFRONTATION.md | 41,268 | READ (215 lines) |
| 12 | codegeist-2026/idea-phase/DELTA-1084.md | 17,375 | READ (139 lines) |
| 13 | codegeist-2026/idea-phase/COMPARISON.md | 1,347 | READ (14 lines) |
| 14 | proactivity/codegeist-burnrate-launch-2026-12-21/BURNRATE-LAUNCH.md | 2,675 | READ (41 lines) |
| 15 | proactivity/codegeist-top1-gate-2026-12-21/TOP1-GATE.md | 4,237 | READ (42 lines) |
| 16 | proactivity/codegeist-evening-clock-2026-12-21/EVENING-CLOCK.md | 3,312 | READ (35 lines) |
| 17 | proactivity/codegeist-burnrate-builder-brief-2026-12-21/BUILDER-BRIEF.md | 4,447 | READ (77 lines) |
| 18 | user/files/patterns.md | 23,051 | READ (499 lines) |
| 19 | user/files/SKILL.md | 29,369 | READ (361 lines) |
| 20 | user/files/identity-design-skill.zip | 38,195 | READ (8 entries, rows 20a–20h) |
| 20a | zip: SKILL.md | 13,653 | READ (extracted to `.build/ref/identity-skill/`) |
| 20b | zip: rules.md | 5,448 | READ |
| 20c | zip: body.md | 13,131 | READ |
| 20d | zip: checklists.md | 12,200 | READ |
| 20e | zip: dashboard.md | 6,334 | READ |
| 20f | zip: motion.md | 3,668 | READ |
| 20g | zip: references.md | 5,662 | READ |
| 20h | zip: patterns.md | 24,283 | READ |
| 21 | taste-skill/README.md | 18,765 | READ |
| 22 | taste-skill/skills/taste-skill/SKILL.md | 20,957 | READ |
| 23 | impeccable-study/README.md | 15,892 | READ |
| 24 | ui-resources/UI-RESOURCES.md | 12,622 | READ (top level only, per brief) |
| 25 | custom-skills/hairline-create/SKILL.md | 7,217 | READ |
| 26 | custom-skills/hairline-adopt/SKILL.md | 1,747 | READ |
| 27 | user/media_library/image/image-1325677e.png | 521,187 | SAMPLED (pixel probe; DoraHacks build-listing UI) |
| 28 | user/media_library/image/image-2af397be.png | 64,333 | SAMPLED (Muse approval dialog) |
| 29 | user/media_library/image/image-ec8ddf01.png | 85,764 | SAMPLED (Stellar Hacks private builds page) |
| 30 | user/media_library/image/image-7b4aa2ad.png | 286,029 | SAMPLED (Gno.land post, dark card grid) |
| 31 | user/media_library/image/Dark_Fractured_Coal_Texture.png | 2,968,435 | SAMPLED (coal texture; ground candidate) |
| 32 | user/media_library/image/image-b6630792.png | 31,311 | SAMPLED (account-switcher menu) |
| 33 | user/media_library/image/image-89b0fa61.png | 815 | SAMPLED (small green LIVE dot) |
| 34 | user/media_library/video/8f/8f483d46d49c65649e0b845e7c93395b2b2ee8a0f62b83d85169118cd2f5e278.mp4 | 3,239,093 | SAMPLED (6 frames; third-party Orderful site scroll; see §5.6) |

### 0.2 Corpus exclusions (everything else in the same trees)

Excluded means: not named in the brief as I recorded it, or outside its scope. The parent should decide on the flagged items.

- **user/files/env-80ae9980.txt** — EXCLUDED: explicit instruction. Never opened or printed.
- **codegeist-2026/idea-phase, other files (5 docs):** ADDENDUM.md (852 B), BRIEF.md (3,706 B), INVENTORY.md (4,174 B), NEON-VERDICT.md (70,767 B), OPUS-VERDICT.md (44,992 B) — EXCLUDED: not named. **FLAG:** the two VERDICT files may hold the final rulings on the idea. Recommend a read before the top-1 gate.
- **codegeist-2026/idea-phase, process artifacts:** logs, prompt files, `delta1084-work/`, `readers/`, `opus-queue.sh` — EXCLUDED: process artifacts. (The idea-phase folder holds 42 files in total.)
- **proactivity, other files:** BUILD-CHOICE.md (2,817 B), CODEGEIST-DECISION.md (3,179 B), CODEGEIST-DECISION-FINAL.md (3,799 B) — EXCLUDED: not named. **FLAG:** these may record the decision that led to Burnrate+. Recommend a read.
- **user/media_library/image/** — 358 files in total; 7 named (rows 27–33); 351 EXCLUDED. The named set is the 7 files modified 2026-12-20/21.
- **user/media_library/video/ef/ef038fde…mp4** (4,684,438 B, mtime 2026-11-24) — EXCLUDED: outside the 2026-12-20/21 window.
- **user/files/, other:** 477 files in total (recursive). 3 named (rows 18, 19, 20); 474 EXCLUDED, including 12 other zips (hackathon_setup_v2 ×3, keyhole_src_for_muse ×2, style_reference_frames, assets, muse_bundle_full, nearcarta_env_bundle, X_RESEARCH, mezo_1_43g4, intro-pack_0_opet).
- **taste-skill/, other:** 1,674 files in total; 2 named (rows 21–22); 1,672 EXCLUDED (CHANGELOG, LICENSE, assets, examples, install.sh, tests, other skills).
- **impeccable-study/, other:** 4,469 files in total; 1 named (row 23); 4,468 EXCLUDED. **FLAG:** the top-level `AGENTS.md`, `CLAUDE.md`, `DESIGN.md` and `PRODUCT.md` are the project's own rule files and were not read. Recommend reading `DESIGN.md` and `PRODUCT.md` (the `.agent/` and `.agents/` trees are skill plumbing).
- **ui-resources/shards/01–08** (8 files) — EXCLUDED: brief limited the scope to top level. **FLAG:** the shards hold the component catalogues (21st.dev, Aceternity, Magic, Spline, SVG animations, galleries). Recommend a read if the glow and motion specs in §5 need checking.
- **custom-skills/hairline-create/, other** — 13 files in total; 1 named (row 25); 12 EXCLUDED (bench.html, build.mjs, concepts.md, examples/riffle.js, examples/terrain.js, kernel.js, look.md, look.mjs, read.mjs, rules.md, source.md, validate.mjs). `rules.md` (10,514 B) is the hairline rule set; it is the first candidate if the parent wants to go deeper.
- **custom-skills/hairline-adopt/** — 1 file, named (row 26).

**Denominator summary:** named 34 of 34 processed. Corpus files excluded: 1 env file (never opened), 5 + 3 idea/proactivity docs flagged, 351 images, 1 video, 474 user/files, 1,672 taste-skill, 4,468 impeccable-study, 8 ui-resources shards, 12 hairline-create.

### 0.3 Known gaps in this digest

1. Sections 1–4 quote from first-pass notes. Re-check any exact number or quote before it is used externally.
2. Image and video values (§5) are colour probes, not visual reviews. The video frames were extracted and described, but the palette is from pixel sampling at approximate coordinates.
3. The REVERSE-ENGINEERING band 26–32 is summarised only through cross-band notes; its per-entry lines were not re-read this pass.

---

## 1. Official rules and judging criteria

### 1.1 Dates and eligibility (Rules §4, OFFICIAL-TABS, DOCS)

- Submission deadline: **Tue 2026-12-22 22:00 EET (12:00 PT)**.
- Judging window: 2027-01-05 13:00 PT to 2027-02-03 17:00 PT. Winners about 2027-02-15.
- Entry must be installable through the installation link in the judges' test environment, run consistently, and function as depicted.
- Demo video: under 5 minutes, public YouTube.
- Existing projects must be rebuilt on Forge after 2026-10-27 with a manifest and at least one module. (Burnrate+ is a new build, so this does not apply.)
- No sponsor financial support.
- Excluded countries (Rules §3): Brazil, Quebec, Russia, Belarus, Crimea, Cuba, Iran, North Korea, Syria, Sudan, Myanmar, and OFAC-listed parties. **Egypt is not on the list.** The payout rail for Egypt is not named in the rules. For Nigeria the rail is Payoneer (forum 46144, not transferable). Confirm the Egypt rail with the owner before relying on prize money.

### 1.2 Stages and criteria (Rules §6)

- **Stage One:** pass/fail on theme and required APIs.
- **Stage Two:** five criteria, 20% each:
  1. Technical Implementation
  2. Design
  3. Potential Impact
  4. Innovation
  5. Presentation
- Ties break by criterion order, then by judge vote. Judges are unnamed.

### 1.3 Prizes and bonuses (Rules §8)

- Grand prizes: 1st $15,000 ×3; 2nd $8,000 ×3; 3rd $5,000 ×3.
- Bonus prizes: four categories at $1,500 each (6 awards each, per notes): Rovo agents, Atlassian MCP, Teamwork Graph, Marketplace.
- Each submission may win one Grand and one Bonus.
- Affidavit due within 10 business days. Payment by mail or bank within 60 days.

### 1.4 Bonus qualification rules (DOCS, forum, Developer Community)

- **MCP bonus:** qualifies through the `rovo:mcp` Forge module. Preview modules qualify (Adam Moore, in the build session). The Atlassian Rovo MCP server and the Forge MCP server are build tooling only. They do not count.
- **Teamwork Graph bonus:** curated queries run `asUser` satisfy the bonus (staff-confirmed, Developer Community, Adam Moore, 2026-12-09).
- **Rovo agents bonus:** `rovo:agent` module (plus `rovo:skill` where used).
- Judges use One Atlassian demo sites with Rovo enabled. The Forge LLM works on them. The install link is site-agnostic. Creating sample data is allowed.
- Gallery unpublished. Participants are behind a login wall.

### 1.5 Submission checklist (update post)

- App ID from the Developer Console.
- Category explanation.
- Explanation of any change to an existing app (not applicable to Burnrate+).
- Teammates accepted.
- Start date.
- Forge feedback.
- **AI tools question (required).** Forum 46113 permits AI coding assistants, provided the AI-tools form question is answered.
- Survey and eligibility.

### 1.6 Open forum issues (7 of 10 topics unanswered)

- Public-repo requirement: unanswered.
- `rovo:mcp` Jira + Confluence bug, forum 46161: unanswered. **Keep Burnrate+ Jira-only.**
- Marketplace vs install link: unanswered.
- Install link and Sharing: see §2.5.

### 1.7 Winners' shape and denominators

- 2024: 143 gallery entries. 2025: 308. 2026: 7,761–11,154 registered snapshots (as recorded).
- Winners' structure: origin story, then golden journey, then evidence UI on screen, then a no-egress line.
- Judge signals (Adam Moore, Developer Community and YouTube):
  - Deep on one persona.
  - Dead: a summarise-ticket feature, or a generic dashboard.
  - In-workflow gates beat chat.
  - The video is defended.
  - Judges test every site on demo sites with Rovo.

---

## 2. Forge technical facts (DOCS.md and build notes)

### 2.1 Modules and manifest

- `rovo:mcp` is the MCP bonus module. At most 1 per app. At most 50 tools. Tool names at most 30 characters. Response cap 1 MB.
- Keep the app Jira-only. The Jira + Confluence `rovo:mcp` bug (forum 46161) is still open.
- External MCP clients are disabled by default. An admin toggles them on. Endpoint format: `https://mcp.atlassian.com/forge/<appId>`.
- `action` modules need an `actionVerb`: GET, CREATE, UPDATE, DELETE or TRIGGER. Automation only calls GET. Action return cap 1 MB.
- `app.rovo` metadata is mandatory from **2027-01-05**. `rovo:skill` needs `app.rovo`.
- Enable the agent: Chat → Browse Agents → Enable.
- Manifest hard cap 200 KB, soft target about 150 KB.
- Scope limit: 50.
- Egress allowlist: `permissions.external.fetch`. `external.configurable` is immutable in production.
- Runs-on-Atlassian needs no external egress. Judges reward the no-egress line.
- Major-version changes (scopes, egress, webtrigger) force re-consent.

### 2.2 Runtime and limits

- Runtime: **conflict.** BUILDER-BRIEF says `nodejs22.x` or `nodejs24.x`. DOCS says `nodejs26.x` is recommended. Resolve at build time with the Forge CLI, and record the choice in the README.
- Webtrigger timeout 55 s. General function timeout 25 s.
- KVS value limit 240 KiB.
- Free allowance per app per month: 200,000 GB-s of functions, 0.1 GB KVS, 1 GB logs. Use the pricing page. Do not use the optimise-costs page (its LLM price is wrong by a factor of 1,000,000) or the blog table (stale).

### 2.3 Forge LLM

- $1/hour quota for non-paid apps. Over quota returns 429. Zero free allowance.
- Rovo credits are paid by the customer org (metered since 2026-12-03).
- Do not put an LLM on the critical path of Burnrate+. The cost path must be deterministic.

### 2.4 Validator (`jira:workflowValidator`)

- Expression form on an entity property gives a zero-cold-start check. NEON proposes it.
- A function validator that reads KVS is flagged by OPUS as an untested risk.
- **Conflict:** NEON prefers the expression form. OPUS prefers the function form. Test both live in the H0–H3 gate (§4.2), then pick.

### 2.5 Install link and distribution

- The install link needs Sharing set to "anyone with link". Sharing within the organisation does not reach judges.
- A licensed app or a Marketplace-submitted app cannot share an install link. Copy the app to an unlicensed app.
- Generate the link once. Never regenerate it after submission.

### 2.6 Demo sites

- `forge site provision` creates a 90-day free demo site with Rovo.
- The Free Cloud Developer Bundle site does not include Rovo. Do not test Rovo features on it.

### 2.7 Teamwork Graph

- Curated queries `asUser` satisfy the TWG bonus.
- `first` at most 25.
- Silent-empty trap: a query that returns nothing gives no error. Check that results are non-empty during the gate.
- Scope count: 70 object types.

### 2.8 UI

- UI Kit (`@forge/react`) is recommended for the issue panel and project page. Fast, no custom CSS. Components include Badge, Lozenge, ProgressBar, SectionMessage, Tabs and Button variants.
- Custom UI is an iframe with a restricted sandbox. Use it only for visuals UI Kit cannot do (glow, texture, custom type, animation).
- `jira:issuePanel` is the main surface. `jira:globalPage` is the dashboard.

### 2.9 Pricing, cost and risk

- Forge has no free LLM allowance (see §2.3). The H0 cost path must not depend on an LLM.

---

## 3. Competitor and winner deltas

### 3.1 Bars (adjusted scores, COMPETITORS-DEEP and DELTA-1084)

- Software podium bar: FireDrill 82 (T16 / D20 / I13 / N15 / P18). No root `manifest.yml`. No `rovo:agent` in README. The Pit 80, Sore Spot 79, UntilProven 78, Plainsight 76.
- Business bar: about 83 (Earned Autonomy 84).
- Specialized bar: about 85 (Nightround 86, Clockwork 85, Vicis 83).
- Expected Burnrate+ score: 90–94 (see §4.5 for the conflict). Floor: 77–83.

### 3.2 Delta (29 new repos since the earlier pass)

- varunikarai/margin — 80, Specialized. No video yet. **Watch:** a video before the deadline makes it a podium threat.
- faith-ogun/ClusterWatch — 79. The only real `graph:connector` rival for the TWG bonus.
- MoMoOps — 76.
- Clockproof — 76.
- **AI-spend lane:** Burnrate+ is 0 of 29 in the delta. No direct rival.

### 3.3 Empty lanes

- Carbon / ESG: 0 of 1,441 (as recorded).
- FinOps: 9.
- PQC (post-quantum cryptography): 2.
- The AI-spend lane is open.

### 3.4 Gap analysis (reverse-engineering, top 25 and top 50)

- `jira:workflowValidator` is real in 9 of the top 25, and in 10 of the top 50. Refusal on Done is a real differentiator, but not unique.
- Declared-not-manifest claims (MCP or TWG claimed in README or docs, absent from the manifest) are common. Judges who clone the repo punish this.
- Seeded one-click judge data plus a no-Jira replay correlates with score.
- Demo-fallback masking (entries 61 and 67) is a trust killer. Never fall back silently to canned data.
- Labelled seed loaders (51, 53, 54, 64, 73) are good practice.
- Best hard refusals: Nightround, Clockwork, Ghostline Done-gate, Specdrift validator.
- Under-scored templates: Floodgate (#18), Payment Gate (#22).
- Cheapest score gain: add MCP and TWG to a finished core.

### 3.5 Reverse-engineering band 33–50 (lines 801–1000 read this pass)

RE = my harsh code-read score. Adj = prior adjusted score from `top100.json`.

- **#33 Cleared** — adj 72, raw total 59.2. Biggest adjustment anomaly in the band. All three bonus modules declared, almost no depth. Code supports ~55–60.
- **#34 janitestkr-collab/codegeist-interview-kit** — adj 71. Real gate state, demo seeder as the judge path (HIRE-1/2/3 scenarios). Good honesty disclosure. Weakness: LOC inflated by bundled frontend.
- **#35 VladimirRadev/changeproof** — adj 71. Release evidence from Jira history. 50 test files. Weakness: no validator (audit verdict, not block). No real `rovo:mcp` module.
- **#36 NexusTwin** — adj 70.9. Inflated on depth, fair on design. Simulation on seed. Agent only, no MCP or TWG module.
- **#37 thopatevijay/trodden** — adj 70.8. Underrated: 165 test files, 11 ADRs, all three bonuses real and justified. Weakness: slow judge path, abstract impact story.
- **#38 recalldrill** — adj 70.6. Triple bonus declared with skills. 1 test file for a deterministic engine. Seeded plant shows canned genealogy.
- **#39 Keyrook-com/keyrook-shipgate** — adj 70.5. Underrated. All bonuses real, secret firewall, tamper-evident audit. Crowded ship-gate lane. Needs scanner precision proof.
- **#40 billmal071/incident-memory** — adj 70.5. Good retrieval, fictional seed corpus, eval harness. Weakness: cold start on an empty judge site.
- **#41 Weoxx62/TraceGate** — adj 70.1. Validator and commit gate real. TWG only in the Devpost doc (declared-vs-real gap). 3 test files.
- **#42 Abulkosim/pileup** — adj 70. Underrated on engineering. Bonus-blind by design. Honest KNOWN_ISSUES.md (16 items). README only 4.1k.
- **#43 SujitSaiY2007/Specmoor** — adj 69.7. Hard Done refusal plus a sweep. 16 test files. TWG future-work only.
- **#44 Deep455-16/Archon-Deciso** — adj 69.6. Two apps. Merge check is advisory only, never blocks. Its own audit reports two P0 blockers (not judge-ready).
- **#45 recallradar** — adj 69.3. Underrated; census stale (clone has 40 test files, not 0). TWG read via `requestTeamworkGraph` asUser.
- **#46 PRIEST099/the-advocate** — adj 69.1. Most underrated in the band. Validator gate on decline transition, `rovo:mcp` real, 99 test files.
- **#47 samadon1/racktwin** — adj 68.9. Hold refusal on deploy. Facility state simulated, not real telemetry. 8 test files.
- **#48 himanshu748/standby** — adj 68.8. Stateless (stores nothing). TWG core data source. No refusal.
- **#49 vero-code/heliotrope** — adj 68.5. Inflated: 708 LOC, 0 tests, regulated-lane claims.
- **#50 alexowoade/partgate** — adj 68.5. Underrated: full bonus stack, hard close-block refusal, guided admin demo. Marketplace submitted (disclosed).

Cross-band conclusions (lines 963–969):
1. Bonus truth beats bonus claims. #33, #41 and #44 show judges who clone will punish declared-vs-real gaps.
2. The band's winning demo is a hard validator plus a seeded refusal in under 2 minutes (#28, #50, #34).
3. Underrated cluster: #46, #37, #28, #42, #45, #50. Inflated cluster: #33, #29, #49, #36.
4. To beat the band outright: an empty lane (ESG per guide-v2), a workflowValidator refusal, a powerless-by-design `rovo:agent`, `rovo:mcp`, `graph:connector` publish, a one-click seeded judge scenario, at least 30 test files, and an honest known-issues doc. No single repo in the band has all of them.
5. Unverified across the whole band: live install and Rovo or MCP behaviour (0 of 25 verified), test pass rates (0 of 25 executed), video quality (0 of 25 watched), marketplace status (from repo docs only).

### 3.6 Reverse-engineering band 51–75 (lines 972–1200 read)

Band read: "real engine, saturated lane". 18 of 25 have a genuine deterministic core with a refusal.

**Conflict in the source:** the band note says "only 6/25 have a real TWG path". The table shows 5 entries with real TWG (55, 59, 62, 68, 75) and 3 with thin TWG (69, 71, 72). Treat it as 5 real plus 3 thin, 8 of 25 with any TWG path.

| Rank | Repo | Adj | RE | Verdict | Rovo / MCP / TWG |
|---|---|---|---|---|---|
| 51 | ektasikka1989-cmyk/second-look-for-jira | 68.1 | 72 | Turned-down ideas rechecked; approval-gated writes | real / real / absent |
| 52 | u19725505-star/retailflow-forge | 68.0 | 52 | Six synthetic orders, 1k LOC, 0 tests | real-thin / absent / absent |
| 53 | kapilshipturtle/recallready | 68.0 | 68 | Recall cases on Assets + FDA radar; stale | real / real / absent |
| 54 | calebjcarson/breakroom | 68.0 | 66 | Small honest reconciliation gate; second-person sign-off | real / real / absent |
| 55 | JWHaan/Ripple | 67.7 | 78 | Two Forge apps, capsule merge-gate, signed attestations | real / real / real |
| 56 | cognenza/fair-reply | 67.6 | 71 | Spanish complaint clock; validator blocks close | real / real / absent |
| 57 | JonathanSolvesProblems/twinform | 67.5 | 73 | ServiceNow → JSM rebuild; parity proof; publish refusal | real / real / absent |
| 58 | dileepab/linepulse | 67.5 | 70 | Sewing-line balancer, benchmarked; simulation not plant data | real / real / absent |
| 59 | WarHawkADI/shipworthy | 67.1 | 74 | One engine behind UI, Rovo, MCP; TWG dev signals | real / real / real |
| 60 | Rizwankhalid675/gatekeeper | 67.1 | 72 | Model proposes; 12-rule gate and receipt chain decide | real / real / absent |
| 61 | GGGODLIN/atlassian-clause-clock | 66.9 | 62 | SLA engine + PBT; **seeded fallback masks live path** | real / real / declared |
| 62 | demonjd2026-afk/precedent | 66.8 | 72 | Decision capture grounded in quotes; graph connector | real / real / real |
| 63 | AI-Arch-DK/lessonlock-for-jira | 66.6 | 71 | Incident lessons as expiring approvals; Jira + Bitbucket validators | real / real / absent |
| 64 | DmitriyTopka/golden-set | 66.3 | 70 | Support answers that break on article edit; proof-first | real / real / absent |
| 65 | simandebvu/readycheck | 66.1 | 68 | Criteria → real-browser checks; sprawling | real / real / declared |
| 66 | tballochi/go-no-go-rovo-agent | 66.1 | 64 | Clean deterministic release gate in Rovo only | real / absent / absent |
| 67 | GPOLNFT/contextgate | 66.1 | 58 | **Demo-data fallback in resolvers** (`FINTECH_DEMO_ISSUES[...] || ...PAY-1042`) | absent / real / fallback |
| 68 | Itz-Agasta/lucius | 66.0 | 69 | Parts expediter; README 371 chars | real / real / real |
| 69 | mohamad824/backupblindspot | 66.0 | 70 | Fail-closed signed evidence; core API inaccessible | real / real / real-thin |
| 70 | Protocol-X-01/OmniGuard | 65.9 | 55 | Real Rust analyser; Forge is a fixture shell | absent / absent / absent |
| 71 | rivaldigunawanyusuf/capalattice | 65.7 | 68 | CAPA gate on Forge SQL + hash ledger | real / real / real-thin |
| 72 | agarwalpranay02/holdout | 65.7 | 66 | ML leakage checks with quoted evidence | real / real / real-thin |
| 73 | kketchup777-cpu/kept | 65.7 | 67 | Customer dates bound to Fix Versions | real / absent / absent |
| 74 | himanshu748/said-and-done | 65.6 | 63 | Promises → ledger; read-only agent | real / real / absent |
| 75 | vj-io/tracewright | 65.3 | 72 | Requirement change → unproven cone; SQL + connector | real / real / real |

Separators in this band: a refusal a judge can trigger in under 2 minutes, a seed that loads in one click, and honesty about demo versus live. Failures cluster on demo-fallback masking (61, 67), presentation collapse (68), and fixture-only cores (52, 70).

Shape of the top of the band: 55 (Ripple) is the code leader in this set, with 924 counted test cases and a capsule merge-gate. Its weakness is complexity (two apps, pairing). Entry 59 (shipworthy) is the cleanest all-real engine behind three surfaces, with no video and no validator.

### 3.7 Reference entries from the earlier pass (cross-band notes)

- #28 Safi: attack drills, hard refusal. Underrated.
- #29 AegisGrid: inflated on design over depth.
- #31, #39, #50: manifest-complete and gated.
- #45 RecallRadar: Nightround-lane depth needed (validator gate on return-to-service).
- #46 the-advocate: the nearest in shape to a validator-gated decline flow; depth comparable to #26–28.

---

## 4. Top-1 gate and evening clock

### 4.1 The gate (TOP1-GATE)

- Pass rule: harsh total of at least **88**, top-1 by at least **3** points, and no judge below first place.
- Three blind judges: compliance, honesty, and adversarial (the adversarial judge tries to reject).
- Per-criterion targets: Technical Implementation ≥17, Design ≥18, Potential Impact ≥16, Innovation ≥19, Presentation ≥18. (These sum to 88.)
- Judge rule from the AGENTS.md process: nothing ships until all three sign off and every finding is fixed by the parent.

### 4.2 H0–H3 kill gate (BURNRATE-LAUNCH, OPUS §5–6)

Run this first, in roughly the first 3 hours, before polishing anything.

- **(a)** A real OTel HTTP/JSON POST reaches the Forge webtrigger and parses. Set `COMPRESSION=none`.
- **(b)** The webtrigger writes KVS and sets the issue property.
- **(c)** `jira:workflowValidator` refuses Done on a company-managed project while over budget.
- **(d)** `claude mcp add` with OAuth, then one live MCP tool call. Jira-only, admin toggle on.

Decision rules:
- If (a), (b) and (c) fail, kill the Burnrate+ build and pivot to the Q-Day Gate.
- If only (d) fails, drop the MCP claim and keep the rest.
- PROMPT.md lists the gate as three items (OTel POST, validator refusal, live MCP call). BURNRATE-LAUNCH lists four (above). Use the four.

If the Forge CLI login needs an Atlassian API token and it is blocked: build everything locally, get the tests to pass, and report the exact user step. Then continue other work.

### 4.3 Clock (EVENING-CLOCK)

- Start: Mon 18:00 EET or later. The builder brief says do not start yet (see §4.6).
- Estimated build: about 14.4 hours needed, about 15.5 hours wanted.
- Milestones:
  - Core ingest, budget tools, reconciliation and panel by **04:00 Tue**.
  - Merge beats by **07:00**.
  - Polish, seed, and judge path by **09:30**.
- Video: 3 hours. README and Devpost: 1.5 hours. Fresh-site install rehearsal: 1 hour.
- Filing target: **Tue 20:00 EET** (brief). NEON says 20:30. Use 20:00.
- Latest sensible start: about 21:30 Mon (shrink scope if you start then). After 00:00 Tue, do not start.

### 4.4 Cut list and never-cut list

Cut first: leases, rebalance, Codex and Gemini support, scheduled digest, leaderboard, Playwright matrix.

Never cut: real data, rejection path, rebalance → green, MCP reserve refusal, JQL.

### 4.5 Builder roster

- Opus 5.5 Medium: supervisor and reviewer. Writes no code.
- Haiku 5.5 High: easy, fast tasks.
- Sonnet 5.5 Medium: complex tasks.
- Owner-only steps: Atlassian login, final design judgment, submission.

### 4.6 Product definition (BURNRATE-LAUNCH, BUILDER-BRIEF)

- Every Jira issue gets an AI spend budget.
- Claude Code reserves budget through the MCP tool `reserve_budget`.
- Real Claude Code OpenTelemetry (`claude_code.api_request`, `cost_usd`, `request_id`, resource attribute `jira.issue`) lands on the ticket through a Forge webtrigger.
- A `jira:workflowValidator` refuses Done while the issue is over budget.
- The gate turns green after a human-approved budget increase.

Scaffold: in `burnrate/` itself, not in `.build/` — seven files were scaffolded (manifest.yml, package.json, src/index.js, src/budget.js, src/otel.js, src/frontend/index.jsx, test/budget.test.js). The start was cancelled at 20:01 and nothing was built. OPUS reviews the scaffold for keep or discard. This reader did not read the scaffold (it is not in the reader set).

### 4.7 Conflicts between sources (resolve before building)

1. **Runtime:** BUILDER-BRIEF `nodejs22.x` or `nodejs24.x`, versus DOCS `nodejs26.x` recommended. Check the CLI.
2. **Expected score:** OPUS says 90. NEON and BURNRATE-LAUNCH say 93–94. BUILDER-BRIEF says 90–93 with floor 77–82. Use the brief's 90–93 as the planning number.
3. **Filing time:** BUILDER-BRIEF says 20:00. NEON says 20:30. Use 20:00.
4. **Validator form:** NEON proposes the expression form on an entity property. OPUS proposes a function that reads KVS and flags it as untested. Test both live in the gate.
5. **`rovo.open()` bridge call:** NEON's design uses it. OPUS says it is unverified. Do not depend on it until it is tested.
6. **Judged-site install:** site-agnostic, per DOCS. Test on a fresh site.
7. **Owner hold:** BUILDER-BRIEF (20:26 EET) carries the owner's order "استني متبداش" (wait, do not start). The build has not started. **See §6 item 1.**
8. **TWG count:** the band note says 6 of 25; the table shows 5 real plus 3 thin (see §3.6).
9. **Design ground:** the identity skill (SKILL.md, rules.md, body.md, checklists.md) mandates a light, warm, paper ground. The Burnrate+ brief says dark or coal, with **no cream-on-white**. These conflict. §5 resolves toward dark, keeping the identity skill's structural rules.
10. **Hairline rule:** hairline figures take no glows. The brief asks for glowing buttons. Apply the glow to buttons only, never to figures.
11. **Gate count:** PROMPT.md says three gate items; BURNRATE-LAUNCH says four (§4.2).

---

## 5. Design specification

Status: recommendation from the references. The owner has not confirmed the palette. The owner's own images and brief are the only sources of sampled colours.

### 5.1 Palette (sampled, with a proposed Burnrate+ set)

Sampled colours (average or region probes, approximate coordinates):

| Source | Sample | Notes |
|---|---|---|
| DoraHacks build listing (image-1325677e) | background #1D1D20 | dark UI, orange accent |
| Muse approval dialog (image-2af397be) | body #37383A; blue button #2078DA | "Allow once" is blue |
| Stellar Hacks private builds (image-ec8ddf01) | page background #101010; Submit button #F96808 | orange primary action |
| Coal texture (Dark_Fractured_Coal_Texture.png) | average #101011; centre #0E0E0F | near-black rock, ground candidate |
| LIVE dot (image-89b0fa61) | average #323533 (includes background) | a small green status dot |
| Orderful video (third-party) | CTA #E63F22; nav gradient #FE410F; dark panel #212121; light section ≈ #FCFFFC | not Burnrate+; see §5.6 |

Proposed Burnrate+ palette (recommendation; confirm with the owner):

- Ground: `#101010`, with the coal texture behind it in Custom UI only.
- Surface (cards, panels): `#1D1D20`.
- Raised (dialogs, sheets): `#37383A`.
- Hairline: 1 px, about `#2C2C2C` to `#3A3A3D`. Do not use a warm tint.
- Primary accent (the one action per view): `#F96808`, with hover or press `#E63F22`.
- Secondary (focus ring, links, the one info state): `#2078DA`. Use sparingly.
- Status (meaning only): ok green (live dot family), warn amber, bad red. Keep text contrast at 4.5:1 minimum.
- Accent covers under 10% of any screen (identity skill: 5–10%).
- Text: near-white on dark, at 4.5:1 minimum; body 16 px, metadata 12 px minimum.

**No cream-on-white anywhere.** This is in the brief and is the main visual risk: the Orderful video's light section (#FCFFFC) is the thing to avoid mirroring.

### 5.2 Typography

- Maximum 2 weights per screen.
- Tabular numerals (`font-variant-numeric: tabular-nums`) for every counter, budget number and cost.
- Monospace for hashes, request IDs and commands.
- Body at least 16 px. Metadata at least 12 px. Nothing smaller.
- Display text at least 3:1 contrast; body text at least 4.5:1.
- Headline: at most 2 lines. Sub line: one. At most 2 verb + object CTAs.
- UI Kit fonts are platform-set (no custom CSS). Custom type needs Custom UI.

### 5.3 Hairline borders

- Use 1 px strokes, no fills, no glow on figures.
- Hairline figure rules (from hairline-create and the lucasmarkes figure guide): single stroke, one highlight at a time, correct paint order, nothing leaves the frame, no words inside the figure, rest pose is already a composition.
- In UI Kit, approximate hairlines with 1 px borders in the palette's hairline colour.
- Taste-skill pattern: a "hairline telemetry strip" for the budget bar, and a "hairline spec matrix" for the per-issue budget table.

### 5.4 Glowing buttons

- Not possible in UI Kit (no custom CSS). Only Custom UI can do glow.
- Reference components (licence in brackets):
  - Magic UI Shimmer Button or Border Beam (MIT).
  - MicroKit cursor-edge-glow button (MIT).
  - Aceternity Spotlight or Aurora (free commercial licence; needs Tailwind keyframes).
  - React Bits (MIT plus Commons Clause): re-implement the effect, never vendor the source.
- Recommended build: Custom UI globalPage for the dashboard with glow on the single primary button per view. UI Kit issue panel with a flat accent border instead.
- One glow per view at most. Respect reduced motion.

### 5.5 Coal texture

- Source: `user/media_library/image/Dark_Fractured_Coal_Texture.png`, 2,968,435 B, about 1254×1254.
- Use as the Custom UI background only. UI Kit cannot set background images.
- Convert to WebP at 180 KB or less and self-host. Never hotlink.
- The owner supplied it. Confirm licence status before publishing the repo.

### 5.6 Video reference (flag)

- The sampled video (row 34) is a third-party Orderful (EDI vendor) marketing-site scroll: hero, CTA, dark stats band, orange footer gradient.
- Its owner intent is unknown. Treat it as a spec only if the owner confirms.
- Useful points: dark stats band, orange footer gradient, CTA red-orange. Avoid its light section.

### 5.7 Motion and interaction

- Motion must explain the product. It is never decoration on decoration.
- Vocabulary (identity skill): headline rise, scroll reveal (with a fallback so content never stays invisible), SVG path-draw for checks, count-ups for KPIs, rubber stamp for verdicts, stepper progress, live dot pulse.
- Proposed signature interaction (my recommendation, not from the sources): the budget bar fills, then a verdict stamp lands ("Within budget" or "Over budget"). The receipt print from the identity skill is a reasonable alternative for the spend record.
- Libraries: framer-motion 11 default. Never ship both `motion` and `framer-motion`.
- Timing: micro 150–250 ms, entrances 400–800 ms, signature 1.2–1.8 s. Nothing loops except the live dot.
- Reduced motion: every animation has a final-state fallback.

### 5.8 Forbidden items

- Cream or off-white text on white. (Brief.)
- Purple-to-blue gradients. (Hallmark, taste-skill.)
- Violet or lavender. (Taste-skill.)
- Glassmorphism grids.
- Emoji as icons. (Rules.)
- Hype copy: seamless, next-gen, revolutionary, supercharge, and similar.
- Tracked all-caps eyebrow on every heading.
- Cards inside cards.
- Caption under images. (Taste-skill.)
- Fake logo tickers.
- Generic dashboards and summarise-ticket features (judge signal, §1.7).
- Invented metrics, invented users, invented quotes.
- Stock images, borrowed illustration files, and any Notion pack file in the repo.
- Hotlinked images.
- Demo-fallback masking (show a seed label, never a silent canned answer).
- Wording "Simulation" in the hero (brief: use "Demo").

### 5.9 House rules (BUILDER-BRIEF), mapped to Forge

| Rule | Forge feasibility |
|---|---|
| Landing is display-only (no flow) | Custom UI globalPage landing: feasible |
| Flow lives in dashboard tabs | UI Kit Tabs in the global page: feasible |
| No loading state on tab navigation | Pre-fetch all tab data on the first invoke; tabs then switch from memory. Needs one initial load with a skeleton. |
| No crowding or overlap | Layout rule; check at 390, 820 and 1440 |
| Hero says "Demo", not "Simulation" | Copy rule |
| Custom UI for visuals where needed | Use only for glow, texture, custom type, animation |
| Never a silent fallback | Seed label on every seeded value; live status visible |

### 5.10 Identity skill rules that transfer (structure, not light palette)

- Journey first: a visible stepper (done, now, remaining) on the overview; one primary action per view.
- Judge path: at most 3 stops, with a summary at the top of the judge page.
- Hero: at most 2 lines, one sub line, at most 2 CTAs, all on the first screen at 1280×800 and 390×844.
- No text under 12 px. No text cut with ellipsis after a few words; clamp to 2 lines.
- Loading and empty states: show the last real value with its time. Never show 0 or an endless spinner.
- Contrast 4.5:1; focus-visible on every control.
- QA at 390, 820 and 1440. Check deep links and refresh on every route.

### 5.11 Tooling gates

- `npx impeccable detect`: a rules detector with 62 rules (Apache 2.0). Run it on the final UI before filing.
- taste-skill checker: one section per screen, equal left and right edges, no caption under images.
- Hallmark sloplint sweep: an anti-slop floor.
- Lint, typecheck, unit tests, build, and a live screenshot sweep before filing.

---

## 6. Top 15 ranked must-dos for the builder

1. **Do not start the build until the owner releases the hold.** BUILDER-BRIEF records the owner's order "استني متبداش" (20:26 EET). Confirm before any build step.
2. **Run the H0–H3 kill gate first, in order (a, b, c, d).** Kill the Burnrate+ build and pivot to Q-Day if (a), (b) or (c) fail. Only (d) failing drops the MCP claim (§4.2).
3. **The validator is the product's teeth.** `jira:workflowValidator` on Done, company-managed project. Test the expression form and the function form live, then pick one (§2.4).
4. **The cost path is real, with no mocks.** Real OTel POST, parse, `cost_usd`, `request_id`, `jira.issue` attribute. `COMPRESSION=none`. Stay within the 55 s webtrigger limit. Keep the LLM out of this path (§2.3).
5. **MCP via the `rovo:mcp` module, Jira-only.** Tools ≤50, names ≤30 characters, responses ≤1 MB. Test `reserve_budget` refusal. Admin toggle for external clients. Endpoint format from §2.1.
6. **Rebalance → green must go through the validator.** The green state comes only after a human-approved increase. Never auto-approve. (Never-cut item.)
7. **Seed and judge path with labels.** One-click seed loader. Every seeded value carries a seed label. No silent fallback to canned data (entries 61 and 67 are the cautionary cases).
8. **Install link: Sharing on, generated once, never regenerated.** Not licensed and not Marketplace. Verify on a fresh site with Rovo (§2.5, §2.6).
9. **Provision a 90-day demo site with Rovo** with `forge site provision`. The Free Cloud Developer Bundle has no Rovo.
10. **Only claim what the manifest declares and the code runs.** TWG bonus only with a real curated query `asUser` that returns non-empty results (§2.7). Otherwise drop the claim. Declared-vs-real gaps are what judges punish.
11. **Manifest hygiene.** Under 150 KB soft and 200 KB hard. Under 50 scopes. Add `app.rovo` metadata now (mandatory from 2027-01-05). Choose the runtime at build time (§2.2 conflict). Plan for re-consent on major changes.
12. **Video under 5 minutes, public YouTube.** One golden journey, strongest moment first, captioned, with the no-egress line. Every claim in the video must be true on the judge's site.
13. **Submission: complete the checklist (§1.5).** App ID, category, teammates, start date, required AI-tools answer (forum 46113), eligibility. Filing target 20:00 EET Tue; deadline 22:00 EET Tue.
14. **Design: dark coal ground, one orange accent, 1 px hairlines.** Glow and coal texture only in Custom UI. UI Kit for the issue panel. Contrast 4.5:1. No cream-on-white. Body ≥16 px, metadata ≥12 px. No emoji icons. Run `npx impeccable detect` before filing (§5).
15. **Security and process.** Never print or commit the env file (`env-80ae9980.txt`) or any value from it. The seed never goes into a task, log, or file. Never fabricate identity documents or company details. Vercel and Render only if genuinely needed; no auto-deploy. Write progress to `.build/PROGRESS.md` often. Take screenshots for every UI change. Commit under the owner's name in the repo `burnrate` (PROMPT.md wording, confirm meaning).

---

## 7. Open items for the parent

- Read the flagged files in §0.2 before the top-1 gate: NEON-VERDICT.md, OPUS-VERDICT.md, BUILD-CHOICE.md, CODEGEIST-DECISION.md, CODEGEIST-DECISION-FINAL.md, and the top-level impeccable-study `DESIGN.md` and `PRODUCT.md`.
- Confirm the Egypt prize-payout rail with the owner (§1.1).
- Confirm the video's owner intent (§5.6).
- Confirm the palette with the owner (§5.1). The palette is a recommendation.
- Resolve the runtime and validator-form conflicts with a live test (§2.2, §2.4).
- Confirm the owner's hold status before any build step (§6 item 1).
