# Burnrate+ build progress

## 2026-12-21 ~20:45 EET — supervisor (Opus 5.5 Medium) launch
- Brief read. Env keys present: GITHUB_REPO, GITHUB_TOKEN, RENDER_API_KEY, VERCEL_TOKEN, VERCEL_TOKEN_2. **No Atlassian/Forge token** → `forge login` blocked until owner adds FORGE_EMAIL + FORGE_API_TOKEN.
- forge CLI not installed globally; node v24, gh authed (mohamedwael201193). RAM ~0 GB free → max 2 agents in parallel.

### Scaffold review (7 files) — verdict: KEEP core logic, FIX, DISCARD sample + UI
Keep: src/budget.js (ledger/reserve/increase/approve), src/otel.js (OTLP parse), src/index.js (webtrigger/actions/validator wiring), test/budget.test.js, manifest skeleton.
Fix:
1. OTel temporality bug: Claude Code exports metrics with DELTA temporality by default; scaffold's per-session high-water-mark drops every delta smaller than the previous one. Must honour `aggregationTemporality` (1=delta add, 2=cumulative high-water) and key per session+metric type.
2. Webtrigger path: Claude Code appends `/v1/metrics` to OTEL_EXPORTER_OTLP_ENDPOINT → collides with scaffold's userPath=issue-key. Use OTEL_EXPORTER_OTLP_METRICS_ENDPOINT (full URL) + issue via OTEL_RESOURCE_ATTRIBUTES=burnrate.issue=KEY; add shared-secret header check.
3. `rovo:mcp` module existence/shape unverified → verify live; build a webtrigger-hosted Streamable-HTTP MCP endpoint as guaranteed path for Claude Code.
4. Validator return shape / company-managed workflow requirement → verify live docs.
Discard: `seedSample` (brief: NO mock data anywhere); UI Kit panel (can't carry the design spec → Custom UI later).

### Agents launched
- A: Haiku High — corpus + rules + design digest → .build/DIGEST.md
- B: Sonnet Medium — kill-gate prep: live doc verification, scaffold fixes, real Claude Code OTLP capture locally, tests, git/GitHub repo.

## ~21:05 EET — reader done (DIGEST.md, 34/34 named items)
- MCP bonus = `rovo:mcp` Forge module ONLY (webtrigger MCP doesn't count) → builder redirected; endpoint https://mcp.atlassian.com/forge/<appId>, admin toggle + OAuth.
- Kill gate = 4 items: (a) real OTel POST parsed, (b) KVS + issue property written, (c) validator refuses Done (company-managed), (d) claude mcp add + live tool call. (a)-(c) fail → pivot Q-Day; only (d) fail → drop MCP claim.
- Ingest primary = OTel log events `claude_code.api_request` (cost_usd, request_id dedupe); metrics secondary → builder told.
- Design: dark ground #101010 + coal texture, surface #1D1D20, hairline ~#333, accent #F96808 (one glowing primary per view), info #2078DA. Custom UI needed for glow/hairline. Palette = recommendation pending owner eyes.
- Hold order "استني متبداش" in brief predates the launch prompt; launch prompt = release.

## 2026-12-21 ~21:50 EET — builder (Sonnet) core pass
- T1 VERIFIED: see .build/VERIFIED.md (validator form+return, webtrigger userPath/dynamic response, rovo:mcp real+Preview, OTel delta default). Unverified: webtrigger size limits (page 404), REST attach of Forge validator (not documented; forum shows failures), exact `nodejs24.x` manifest string (docs say Node 22/24/26 supported).
- T2 REAL CAPTURE done with claude 2.1.353 on this VM: metrics (delta, aggregationTemporality 1) AND logs (`claude_code.api_request` with cost_usd/request_id). Fixtures test/fixtures/otlp-real-*.json (PII attrs redacted; originals gitignored in .build/raw*).
- T3 DONE: temporality-aware metrics accumulation; logs path with request_id dedupe (primary); one source per session (no double count); shared-secret (BURNRATE_SECRET env var, fail-closed); issue key from jira.issue/burnrate.issue/userPath; reservations consumed FIFO by real spend + release; seedSample removed; webtrigger MCP backup (src/mcp.js) + rovo:mcp with 5 tools incl. release-budget. `npm test`: 13/13 pass.
- T4 BLOCKED on owner: `forge whoami` → NOT_LOGGED_IN; env file has 0 FORGE_* keys. Owner: create API token at https://id.atlassian.com/manage-profile/security/api-tokens (account owning burnrate.atlassian.net), add `FORGE_EMAIL=` and `FORGE_API_TOKEN=` to the env file. Also an admin click (enable external MCP tools) + OAuth consent. Sequence: .build/KILLGATE.md. Note ~/.config/@forge EPERM on this VM → use XDG_CONFIG_HOME=/var/tmp/forgecfg.

## ~21:25 EET — supervisor review of core builder (HEAD d24a1a8, private repo mohamedwael201193/burnrate)
- Independently re-ran: `npm test` 13/13 pass, 0 fail. Secret scan (ghp_/github_pat_/vcp_/rnd_/ATATT/owner email) empty on committed tree. Fixture PII fields = "REDACTED"; raw originals gitignored (.build/raw*). Author = owner noreply. Repo PRIVATE.
- ACCEPTED. Live gate items (a)-(d) still NOT run: blocked on owner FORGE_EMAIL + FORGE_API_TOKEN. Runbook: .build/KILLGATE.md (needs XDG_CONFIG_HOME=/var/tmp/forgecfg).
- Owner manual steps after login: enable external MCP (Apps > Sites > Connected apps), OAuth consent in Claude Code, attach validator to Done transition in workflow editor (REST attach unsupported).

## 2026-12-21 ~21:30 EET: supervisor session 3 (UI, permissions, local evidence)
- Review fixes: `rovo:mcp` actions now check the calling user (Browse for reads, Edit Issues for writes, fail closed, same refusal for any issue); MCP batches run in sequence (two reserves in one batch lost an update before); blank/null budget refused (was saved as $0); property-mirror HTTP errors logged; fallback MCP server named `burnrate-backup`; `app.rovo.keywords` is a list as documented.
- Already on disk, reviewed and kept: Edit Issues check on approve/set budget, dashboard browse filter, monotonic res-N/inc-N ids, `jira:entityProperty` JQL aliases.
- `npm test`: 30/30 pass. `npm run build:ui` passes; no harness code in production dist.
- Local evidence (NOT Forge): 5 real Claude Code haiku sessions in docs/evidence/local-recording.json; 14 screens in .build/screens/ (banner on each, no horizontal overflow, no console errors). Approval in the screens was clicked by the script.
- Manifest checked against the CLI 16.2.0 JSON schema: only `app.id` (written by `forge register`) and `app.rovo` (documented, not in that schema) are reported. This is not `forge lint`.
- STILL BLOCKED on owner: FORGE_EMAIL and FORGE_API_TOKEN are not in the env file. No kill-gate item has run live: webtrigger POST, issue property/JQL, validator refusal, `rovo:mcp` call. Next: .build/KILLGATE.md step 0.

## 2026-12-21 ~22:00 EET: design polish pass (Opus supervisor; Sonnet medium = core motion/figure, Haiku high = landing/screens/docs; run one at a time)
- Count-up `Num` + `useCountUp` (static/shared/motion.jsx): rAF ease-out 900ms, starts from the previous value on refresh, last frame is exactly fmt(value), tabular, instant under reduced motion. Review fix: the default formatter rounds, so the "Issues over budget" count no longer shows fractions mid-animation.
- Strip: fills from 0 on mount (Issues rows staggered 50ms, capped), ember gradient plus a slow sheen on the large meter, "% of budget spent" label, reserved hatch kept. The journey connector fills to the current step.
- BurnCurve (static/shared/BurnCurve.jsx): step-after cumulative spend from `kind==='spend'` events (`deltaUsd`) against the budget line; the part over budget is red, with a dot where it crosses. Pixel-space 1px strokes, draw-in, HTML labels. Fewer than 2 spend events gives an honest message. Dashboard: merged events vs summed budgets. Panel: its own events.
- Embers in the dashboard header (CSS, 7 elements, off under reduced motion), sliding tab indicator, staggered feed rows, ember flash on approve, #2078DA focus-visible rings. Review fix: the primary button's glow loop is now a steady glow (brief: nothing loops distractingly).
- Landing page static/landing/index.html (+coal.webp): self-contained, opens from file://, numbers only from docs/evidence/local-recording.json, labelled "Recorded local session". Status section copies the README table (nothing live). Review fix: mobile sections had no side padding (`.sec` padding overrode `.wrap`), now padding-block.
- scripts/screens.mjs: settle 300 → 2000 ms (shots were catching animations mid-way), plus 2 landing shots (file://, expects "Recorded local session").
- Evidence: npm test 30/30; build:ui + build:shim ok; no "Local harness" in production dist; screens 16/16 PASS (no overflow, no console errors); PNGs reviewed by the supervisor.
- Still NOT live: no kill-gate item has run on Forge (PROGRESS above). Backend/src untouched; manifest.yml not touched by this pass.
