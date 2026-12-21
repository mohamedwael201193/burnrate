# Burnrate UI audit — snapshot 2026-12-21 ~23:05 EET

Scope: `static/dashboard`, `static/issue-panel`, `static/landing`, `static/shared`
(+ the resolver contract in `src/resolvers.js` / `src/budget.js` they depend on).
No code was changed for this audit. Screenshots eyeballed: `.build/screens/`
overview desktop+mobile (full), issues/panel/landing desktop (top crop).

**Tree state at snapshot:** `main` at `2e02cab`, **ahead of `origin/main` by 2**
(`e466b90` light theme + queue/cap, `2e02cab` unreserved flag). The tree moved
*during* this audit: at start 7 files were uncommitted-modified, ~2 minutes later
they were committed as `2e02cab`, new untracked `docs/design/` (4 SVGs) +
`static/identity/index.html` appeared, and by the time this file was written
`main` had been pushed (no longer ahead) with identity screens added under
`.build/screens/`. **Re-run `git status` immediately before editing anything;
this file describes a moving target.** See §6.

## 1. File map

### Dashboard — `jira:globalPage`, resource `dashboard-ui` → `static/dashboard/dist`
| File | Lines | Role |
|---|---|---|
| `static/dashboard/index.html` | 3 | shell, `#root`, module script |
| `static/dashboard/vite.config.js` | 4 | delegates to `shared/vite.base.js` |
| `static/dashboard/src/main.jsx` | 10 | imports theme.css + dash.css, `enableTheme(view)`, renders `App` |
| `static/dashboard/src/App.jsx` | 185 | shell/rail/tabs (Overview, Issues, Activity, Setup), `getDashboard` load + 30s poll, `journey()` derivation, Setup tab, skeleton, error state |
| `static/dashboard/src/Overview.jsx` | 181 | statement hero, Alert80, burn board (top 8, shared fuse scale), burn curve + Waiting column, Insights, Journey |
| `static/dashboard/src/Issues.jsx` | 145 | master/detail (inline detail ≤1079px), per-issue curve/events/queue |
| `static/dashboard/src/Activity.jsx` | 107 | event tape, kind filters, consecutive-spend grouping |
| `static/dashboard/src/Queue.jsx` | 101 | `pendingRequests()` shape-sniffing + approve / approve-part / reject controls |
| `static/dashboard/src/Insights.jsx` | 304 | defensive normalizers (caps/alert80/forecast, many aliases), Alert80, project-cap form, forecast, CSV button |
| `static/dashboard/src/data.jsx` | 46 | `sum`, `byUse`, `openIssue`/`KeyLink` (router.open `/browse/KEY`), `waiting()` |
| `static/dashboard/src/dash.css` | 335 | all dashboard layout; breakpoints 1079 / 899 / 719 |
| `static/dashboard/src/coal.webp` | — | coal texture, CSS background of `body` |

### Issue panel — `jira:issuePanel`, resource `panel-ui` → `static/issue-panel/dist`
| File | Lines | Role |
|---|---|---|
| `static/issue-panel/index.html`, `vite.config.js` | 3+4 | same shell pattern |
| `static/issue-panel/src/main.jsx` | 10 | renders **`Panel.jsx`** (not App.jsx) |
| `static/issue-panel/src/Panel.jsx` | 283 | **the live panel**: verdict figure, lg Fuse, gate alert, pending requests + Approve, Slip, balance/open reservations, curve, set-budget, recent (5 + show all), Connect `<details>`; 20s poll |
| `static/issue-panel/src/App.jsx` | 131 | **DEAD CODE — trap.** Pre-redo panel, imported by nothing, imports `Meter` which `shared/lib.jsx` no longer exports. Re-pointing `main.jsx` at it breaks the build. Edit `Panel.jsx` only; delete App.jsx only with supervisor OK |
| `static/issue-panel/src/panel.css` | 52 | card, figure, alerts, balance, events |

### Landing — not in the Forge bundle
| File | Lines | Role |
|---|---|---|
| `static/landing/index.html` | 810 | single file + `coal.webp`, works from `file://`, display-only. Sections: hero (iso fuse/gate SVG), Sample scenario board, five-steps story, How it works, Connect snippet, Status. Dark-only, tokens copied inline (not theme.css) |
| `static/landing/coal.webp` | — | hero texture |
| `static/replay/index.html`, `static/identity/index.html` | 375 / new | **out of scope, parallel agents'** — replay was in `2e02cab`; identity appeared untracked during this audit. Do not touch |

### Shared — bundled into both Forge UIs
| File | Lines | Role |
|---|---|---|
| `static/shared/theme.css` | 308 | tokens (light-dark pairs + `html[data-color-mode]` pinning), buttons, chips, fuse/curve/slip/connect styles, reduced-motion |
| `static/shared/lib.jsx` | 171 | barrel + `usd/when/clock/day`, `LABEL/KIND`, `EventMeta`, `Chip`, `ConnectBlocks`/`connectText`, `enableTheme`, `ShimBanner`, `IS_SHIM`. **Imports `fmtUsd` from `../../src/budget.js`** — backend module is in the UI bundle; renaming budget exports breaks UI build |
| `static/shared/Fuse.jsx` | 246 | the fuse/gate SVG: `usedPct`, `pctText`, `scaleFor/sharedScale/gateLeft`, `Fuse`, `FuseLegend` |
| `static/shared/BurnCurve.jsx` | 201 | cumulative spend curve, `spendSeries`, hover crosshair |
| `static/shared/Glyphs.jsx` | 75 | hairline icon set + `Logo` + `KIND_GLYPH` |
| `static/shared/Slip.jsx` | 33 | receipt slip after panel approve |
| `static/shared/motion.jsx` | 91 | `Num` count-up, `useCountUp/useMounted/useSettled/useMedia` |
| `static/shared/shim-bridge.js` | 10 | DEV ONLY `@forge/bridge` replacement → harness `/invoke/<name>` |
| `static/shared/vite.base.js` | 14 | `--mode shim` aliases bridge + `__SHIM__=true`, outDir `dist-shim`; prod `dist`, `base:'./'` |

Build config: root `package.json` (`build:ui`, `harness`, `test`),
`static/package.json` (`build:panel`, `build:dashboard`, `build`, `build:shim`;
react 18, vite 6, `@forge/bridge` 7.5 — no other UI deps, no CDN).
`manifest.yml`: both UIs share resolver function `panelResolver`
(`src/index.js` defines every `resolverFns` entry on one Resolver).

## 2. Data / resolver contracts that must not break

All UI data comes from `invoke(name, payload)` (`@forge/bridge` in prod,
shim-bridge in harness). Money = USD numbers, timestamps ISO-8601.
Defined in `src/resolvers.js` (`resolverFns`, line 282), wired in `src/index.js:169`.

### Calls the UI actually makes
| Resolver | Caller | Payload | Returns (fields UI reads) |
|---|---|---|---|
| `getDashboard` | dashboard App (load + 30s poll) | — | `{ok, ledgers[], events[], queue[], projectCaps{}, projects[], csv, connect}`; `{ok:false, error}` → error banner, last data kept |
| `approveForIssue` | Queue.jsx | `{issueKey, id, amountUsd}` (amount = full or partial grant) | `{ok, grantedUsd, partial, approved{amountUsd}, budgetUsd, spentUsd, verdict…}` or `{ok:false, reason}` shown verbatim |
| `rejectForIssue` | Queue.jsx | `{issueKey, id}` | `{ok, rejected{amountUsd}, budgetUsd, spentUsd}` or `{ok:false, reason}` |
| `setProjectCap` | Insights CapRow | `{projectKey, capUsd, issueKey}` (issueKey = a visible issue in that project, for admin check fallback) | `{ok, projectKey, capUsd}` or `{ok:false, reason}` (admin-only server-side) |
| `getLedger` | panel (load + 20s poll) | — (issue from Forge context, never sent) | summary fields + `events` (last 20, oldest→newest; UI reverses) + `increaseRequests` (last 20) |
| `approve` | panel Request | `{id}` only — **panel has no reject and no partial** | `{ok, approved{id,who,amountUsd}, verdict, doneGate, budgetUsd, spentUsd, remainingUsd, updatedAt…}` → Slip rows + verdict-move message; `{ok:false, reason}` |
| `setBudget` | panel | `{budgetUsd}` | summary or `{ok:false, reason}` (raising needs project admin server-side) |
| `getConnectInfo` | panel + inside getDashboard as `connect` | — | `{ingestUrl, mcpUrl, rovoMcpUrl}` — any may be `null` → UI prints visible `<placeholder>` text; **never the secret** |

Defined but **not called by current UI** (do not delete; other agents/judges may
use them): `reject`, `releaseReservation`, `getCsvExport` (CSV button instead
downloads `d.csv` from getDashboard, falling back to client-built rows).

### Shapes inside those returns
- **Ledger row** = `summary()` (`src/budget.js:125`): `issueKey, projectKey,
  budgetUsd, spentUsd, unreservedUsd, unreservedSpend, reservedUsd, remainingUsd,
  tokens, verdict ('within'|'at-risk'|'over'), pctUsed, committedPct, alert80,
  forecast, overBudgetAt, sessions, openReservations[{id,remainingUsd}],
  doneGate ('attached'|'not-attached'), gateSeenAt, pendingIncreases, updatedAt`.
  Dashboard rows add `forecast` (again), `projectCapUsd, title, status`.
  UI logic keys off `verdict`, `doneGate`, `pendingIncreases`, `alert80`,
  `committedPct` — renaming any silently blanks sections (Insights normalizers
  already alias-guess; Overview/Issues/Panel do not).
- **Events**: `{issueKey (dashboard only), at, kind, deltaUsd?, amountUsd?,
  deltaTokens?, unreservedUsd?, model?, who?, id?, requestId?, count?}`.
  Kinds: `spend, reserve, release, expire, increase-request, approve, reject,
  budget`. Dashboard: merged, newest first, cap 200. `spendSeries`, Activity
  grouping, `waiting()` fallback and `journey()` all derive from kinds — a new
  kind needs `KIND` + `KIND_GLYPH` entries or it renders raw/glyph-less.
- **Queue**: `[{issueKey, projectKey, id, amountUsd, reason, who, at}]`,
  pending only, oldest first. `pendingRequests()` prefers `d.queue`, then
  per-ledger `increaseRequests`, then `d.increaseRequests`, else event fallback.
  Request `id` is sent back on approve/reject, never displayed.
- **Projects**: `projectTotals()` rows `{projectKey, capUsd|null, issues,
  budgetUsd, spentUsd, reservedUsd, remainingUsd, pctOfCap, alert80, overCap,
  pendingIncreases, forecast}`. `projectCaps` is a `{KEY: capUsd}` map,
  visible projects only.
- **Forecast**: `{burnRateUsdPerDay, daysToExhaustion, projectedExhaustionAt,
  basedOnEvents, windowDays}` — any field may be `null`; UI must skip, not zero.
- **Honesty invariants**: ledgers only for issues the caller can browse
  (bulkfetch filter; failure = whole call fails, never unfiltered); `Live`
  wording only when `!IS_SHIM`; ShimBanner text exact (below); landing numbers
  labelled sample; no invented amounts (queue amount only from a real request row).
- **Polling/state**: dashboard keeps selected issue + last data across 30s
  refresh and errors; panel keeps typed budget (`edited` ref) across 20s poll,
  Slip survives the reload after approve. A redo that remounts on poll loses these.

### Screenshot-harness contract (breaking these breaks `scripts/screens.mjs`)
- Tab accessible names exactly `Overview / Issues / Activity / Setup`
  (`getByRole('tab', {name, exact:true})`), role=tablist/tab/tabpanel.
- Shim banner exact text: `Local harness, recorded Claude Code spend. Not a live Forge site.`
- Panel approve button matching `/^Approve \+/`, visible in first viewport at
  420×800 and 390×844; after click, exact text `Within budget` appears.
- Landing: text `Sample scenario`; first-screen controls `See the demo`,
  `Read the code`.
- Every shot: no horizontal overflow, no console/page errors, **no visible text
  under 12px**, settle 2000ms (animations must finish ≤ ~1.4s or shots catch
  mid-state).

## 3. Current visual failures vs the historic standard

Standard = `.build/DESIGN-SPEC.md` (fuse/gate, one focal object, no number
twice on Overview, one glowing primary per view, space+hairlines not boxes,
12/14/16/20/28/44 scale, min 12px) + `.build/DIGEST.md` §5 (clear colours,
**no cream-on-white**, coal/ember identity `#101010/#F96808`, hairline figures,
no crowding/overlap, journey-first, 10-second grasp) + house rules (landing
display-only, flow in dashboard tabs, no spinner between tabs, red = failure).

The user calling the dashboard garbage is consistent with the screens. Why:

1. **Identity was traded away in `e466b90` (light theme).** Dashboard/panel now
   render Atlassian navy `#172B4D` on white `#FFFFFF` (theme.css light tokens) —
   a generic Jira clone, neither the coal/ember product the landing sells
   (near-black hero, glowing gate) nor a deliberate light identity. Landing and
   dashboard look like two different products. The coal texture under the light
   shade reads as a dirty grey smudge across the top, not texture.
2. **The one focal object doesn't read.** At row/sm size the Fuse is a thin grey
   dashed/hatched line — burnt cord, unburnt twist and reserved hatch are
   indistinguishable (reserved hatch looks like a ladder/zipper), the gate is a
   tiny comb, the ember a small dot. In the panel the legend that explains it
   isn't visible in the first screen. A judge cannot tell spent from remaining
   without reading the % — the figure fails its only job.
3. **Shared scale wastes the board.** One over-budget issue stretches the scale
   (~147%), so every within-budget fuse ends mid-row and ~40% of each row is
   empty line past the gate. Rows are 92px tall to carry a 1.5px line.
4. **Overview repeats everything — spec explicitly forbade this.** Seven stacked
   sections (statement → 80% alert box → burn board → curve+waiting →
   project cap/forecast → journey). BURN-1's 139% appears in alert and board;
   $0.0088 in totals and cap; the approve decision is offered twice (hero
   "Review request" + Waiting "Approve +$0.05"). Added after the spec:
   Alert80, Insights (cap+forecast), CSV — each landed as another section
   instead of replacing something.
5. **Two glowing primaries + a competing secondary** (hero Review, Waiting
   Approve, Export CSV) violate one-glow-per-view; Export CSV in the hero row
   is admin plumbing at judge eye-level, as is the project-cap **form** on
   Overview (a settings control with placeholder "Cap" on the first screen).
6. **Forecast destroys credibility.** From a ~52-second recording it prints
   "burning $0.0602 a day · no headroom left", "runs out in about 0 days"
   (budget.js floors the window at 1 hour, then extrapolates to a day).
   Judges will read this as invented metrics — the exact forbidden item.
7. **Alert80 is a bordered warning box** (the identical-boxes failure the spec
   was written to kill), restating the board row under it.
8. **Hierarchy is flat below the hero.** Every section head is the same 20px
   navy; rail is 208px wide and ~60% empty with the status stranded at the
   bottom; journey glyphs are meaningless (budget/reserve icons near-identical,
   "Done gate: Not yet" contradicts the gate story) and the journey restates
   what the board already said.
9. **Curve is weak**: y-axis `$0.00/$0.005`, end dot floats with no value label
   on Overview, "The total budget is above this range" — a chart that admits
   it shows nothing about the budget. (Panel curve is better: budget line +
   crossing label.)
10. **Mobile is an endless scroll** (overview ≈2790 CSS px tall): first screen
    is statement + two full-width buttons, board below the fold, approve far
    down, journey becomes a tall vertical list. Nothing is graspable in 10s.
11. **Issues detail duplicates Overview** (same fuse, same request, same
    numbers) instead of adding depth; list fuses at sm size are decoration.
12. What still works and should be kept: statement-first hero wording, tab
    model with instant switching (one fetch feeds all tabs), panel order
    (verdict → fuse → gate → Approve above the fold), Slip after approve,
    honest shim/sample labelling, min-12px + overflow assertions in screens.

## 4. Screenshot harness how-to

Prereqs: `npm --prefix static ci` once; playwright-core + Chromium under
`$PW_DIR` (default `/var/tmp/pw`, browsers in `$PW_DIR/browsers`) — verify it
exists before running; `scripts/screens.mjs` does **not** build anything.

```bash
cd ~/workspace/codegeist-2026/burnrate
npm --prefix static run build:shim   # REQUIRED first: harness serves dist-shim; without it every UI route 404s
node scripts/screens.mjs             # 16 shots → .build/screens/
```

- Starts `scripts/local-harness.mjs` itself on `127.0.0.1:4748` with a **fresh
  temp data dir** seeded from `docs/evidence/local-recording.json` (real
  recorded numbers). The repo's `.build/local` is never touched; the Approve
  flow runs last and mutates only the temp store.
- 14 harness shots: dashboard 4 tabs + panel over/within/approved, desktop
  1280×800 (panel 420×800) and mobile 390×844 @dpr2. 2 landing shots from
  `file://` (scroll-reveal pass first). Output:
  `.build/screens/local-recording-<name>-<desktop|mobile>.png`,
  `.build/screens/landing-<desktop|mobile>.png` (full-page PNGs).
- Assertions per shot (exit 1 on any FAIL): banner/sample text present, no
  horizontal overflow, no console/page errors, no text <12px, first-screen
  controls in viewport. **PASS ≠ looks good** — eyeball every PNG; the current
  set passes assertions and still reads as §3.
- Screens are light-theme because Playwright defaults to light
  `prefers-color-scheme` and the shim's `view.theme.enable()` is a no-op (no
  `data-color-mode` stamp). Dark Jira appearance is **not** covered by this
  harness — check it separately before claiming both themes.

Manual harness (interactive):
```bash
npm --prefix static run build:shim
node scripts/local-harness.mjs [--port 4747] [--reset]   # or: npm run harness
# http://127.0.0.1:4747/dashboard/   http://127.0.0.1:4747/panel/?issue=BURN-1
```
Real `src/ingest.js`/`mcp.js`/`resolvers.js` on a file store
(`.build/local/{store,issues}.json`, `requests.jsonl`; env `HARNESS_DIR`,
`HARNESS_SECRET`). Faked edges only: issue visibility/titles/status, EDIT_ISSUES,
webtrigger URLs; `rovoMcpUrl` is null. Endpoints: `/ingest`, `/mcp`,
`/invoke/<resolver>`, `/validate`, `/harness/{issues,ledgers,log}`.
Never deploy `dist-shim`; never let shim/banner text reach prod `dist`
(grep the built bundle for `Local harness` after `build:ui`).

## 5. Build / deploy commands (Forge dev + prod, unified)

Env file: `~/workspace/user/files/env-e99a36c3.txt` — **keys only, never print
values**: `VERCEL_TOKEN, VERCEL_TOKEN_2, RENDER_API_KEY, GITHUB_REPO,
GITHUB_TOKEN, FORGE_API_TOKEN, FORGE_EMAIL, BURNRATE_SECRET, INGEST_URL,
MCP_URL`. (`.build/KILLGATE.md` references an older env filename — stale.)
Load Forge creds without echoing, first line only, strip CRLF (known VM trap):
```bash
cd ~/workspace/codegeist-2026/burnrate
ENV=~/workspace/user/files/env-e99a36c3.txt
export FORGE_EMAIL=$(grep '^FORGE_EMAIL=' "$ENV" | head -1 | cut -d= -f2- | tr -d '\r\n')
export FORGE_API_TOKEN=$(grep '^FORGE_API_TOKEN=' "$ENV" | head -1 | cut -d= -f2- | tr -d '\r\n')
export XDG_CONFIG_HOME=/var/tmp/forgecfg TMPDIR=/var/tmp   # ~/.config/@forge is EPERM on this VM
```
Build once (dist is gitignored; deploy fails/stale without it), test, lint, then
deploy the **same build** to both environments; install/upgrade per site:
```bash
npm ci && npm --prefix static ci
npm test
npm run build:ui                 # static/issue-panel/dist + static/dashboard/dist (prod bridge, no shim)
npx forge lint
for E in development production; do
  npx forge deploy -e "$E" --non-interactive
done
npx forge install --site burnrate.atlassian.net --product jira -e development --upgrade --confirm-scopes
# production: install/upgrade on its site the same way with -e production
# (README: production build verified on a fresh demo site; dev env is the live burnrate.atlassian.net)
```
Per-environment, one-time / on change (secret and webtrigger URLs **differ per
environment** — `INGEST_URL`/`MCP_URL` in the env file belong to one env only):
```bash
npx forge variables set --encrypt BURNRATE_SECRET "<value from env file>" -e development
npx forge variables set --encrypt BURNRATE_SECRET "<value from env file>" -e production
# then re-deploy that environment; without the secret both webtriggers return 503
npx forge webtrigger -e development -f ingest -s burnrate.atlassian.net
npx forge webtrigger -e development -f mcp    -s burnrate.atlassian.net
```
Notes: app already registered (`app.id` in manifest — do **not** re-register,
do not regenerate the install link in README). Jira-only on purpose: adding
Confluence breaks `rovo:mcp`. Known lint risk: `app.rovo` block vs CLI 16.2.0
schema (README Limitations). After deploy, verify on the live site (dashboard
loads, panel loads, one approve) — a green deploy is not a working UI.
Landing/replay/identity are **not** Forge-deployed; they ship as static files
via the repo/hosting path the supervisor chooses.

## 6. Risks from parallel agents / uncommitted changes

- **The tree is live.** During this ~15-minute audit: 7 modified files
  (`JUDGES.md, README.md, scripts/seed-sample.mjs, src/budget.js,
  static/replay/index.html, static/shared/lib.jsx, test/hook.test.js`) were
  committed under me as `2e02cab`, and `docs/design/*.svg` +
  `static/identity/index.html` appeared untracked. Any file list, diff, or
  screenshot can be stale within minutes. Mitigation: `git status` + `git log
  --oneline -3` immediately before editing and again before committing; stage
  only your own paths explicitly; never `git add -A` / stash / checkout others' work.
- **`main` is ahead of origin by 2** — unpushed work from other agents; a redo
  branched from origin would miss the light theme + queue/cap + unreserved flag
  and conflict on `lib.jsx`/`budget.js`. Base on local `main`, confirm with supervisor.
- **Shared-file collision points**: `static/shared/lib.jsx` (touched by
  `2e02cab` for `unreservedUsd` in EventMeta), `src/budget.js` (imported by UI
  via lib.jsx — backend edits can break the UI build), `theme.css` (both UIs +
  landing tokens copied inline — change one, drift the other), `README/JUDGES`
  (judge-fix agent's copy; design agents must not rewrite claims).
- **Untracked `.build/*`** (DESIGN-SPEC, DIGEST, PROMPT*, forge-home*) is the
  working memory of several agents and is not in git — a `git clean` would
  destroy it; also `.build/forge-home*` may hold Forge CLI auth state, treat as
  credential material, never commit or print.
- **Dead `issue-panel/src/App.jsx`** invites editing the wrong panel (see §1);
  PROMPT5 already warned the parallel agent's panel/landing copy must be
  preserved — that warning is now partly stale (committed), so re-read the
  current diff instead of trusting briefs.
- **Screenshot staleness**: `.build/screens/*` timestamps 20:51–20:52 EET
  predate `2e02cab` (21:02 UTC = 23:02 EET) — current screens do not show the
  unreserved-spend line. Regenerate after any UI-affecting commit, and state
  the commit the screens were taken at.
- **RAM**: multiple agents + vite/playwright on 1.5 CPU / 6 GB — run builds and
  screens sequentially, not in parallel with another agent's build.
