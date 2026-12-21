# Burnrate+ design polish — Opus 5.5 Medium supervisor brief (2026-12-21 night)

You are the SUPERVISOR/REVIEWER (Opus, medium effort). You write no code yourself except tiny review fixes.
Delegate: Haiku (high effort) = easy/mechanical, Sonnet (medium) = complex. Instruct each subagent's model
explicitly. RAM is tight (~500MB free) and a parallel kill-gate agent may run `forge deploy`: run subagents
SEQUENTIALLY, never parallel, never run builds/screenshots while another heavy process (forge/vite/chromium)
is running — check `ps`/`free -m` first, wait if needed. Never kill other agents' processes.

## Hard boundaries
- DO NOT touch `manifest.yml` (parallel kill-gate owns it; it is modified in the tree — never stage/commit it).
- Do not break function: `npm test` must stay 30/30, `npm run build:ui` must pass, resolver contract unchanged
  (see .build/ui-notes.md). No backend/src changes unless a UI bug forces it (justify in PROGRESS).
- No mock/invented data anywhere. Every number shown comes from resolvers or, on the landing, from
  docs/evidence/local-recording.json labelled as recorded. Honest status only: do not claim live Forge
  unless .build/PROGRESS.md/VERIFIED.md prove it at commit time (re-check; kill gate may land meanwhile —
  if it does, you may state exactly what it proved, nothing more).
- Stage explicit paths only. Never stage .build/DIGEST.md, .build/PROMPT*.md, manifest.yml, secrets, dist/.
- Commit under owner identity already configured; push origin main
  (github.com/mohamedwael201193/burnrate); verify `git ls-remote origin main` == HEAD after push.
  If push rejected because parallel agent pushed first: fetch, rebase your commit on origin/main
  (resolve only your files), re-run tests, push again. Never force-push.

## Read first (refs already digested — do not re-research the web)
- .build/DIGEST.md §5 (design spec from ALL user refs: SKILL.md/patterns.md/identity-design-skill.zip,
  uploaded images coal/Iris/Fluxyn/Qredible/Lonser, video, payonce-tau/payung-one/precog-savant sites,
  taste-skill/hallmark/imagegen/anatomy/draw-better-svg/svg-character-animator/ai-iso, reactbits,
  pixel-perfect svg, cursify, hairline figures, receipt-printer, 8 UI libs) + .build/ref/identity-skill/
  {motion,dashboard,patterns,rules}.md + .build/ui-notes.md + current static/ code + .build/screens/*.png.
- Apply the best of those refs within Forge Custom UI limits: no CDNs, no new npm deps (re-implement
  effects in vanilla CSS/SVG/rAF — React Bits etc. are inspiration, never vendored), system fonts,
  clear colours, NO cream/off-white surfaces, accent #F96808 <10% of screen, 1px hairlines,
  >=12px text, tabular numerals, 2 font weights, prefers-reduced-motion final states everywhere,
  no emoji icons, no purple-blue gradient, no glassmorphism, no cards-in-cards.

## Deliverables (polish, not rewrite — current UI is good; make it high-end)
1. Count-up numbers: KPI values + Meter legend + panel amounts animate with rAF ease-out (~900ms),
   from previous value on refresh (not from 0 every 20-30s poll), exact final string via existing
   fmtUsd/usd formatter, tabular-nums so no layout shift, reduced-motion = instant.
2. Animated progress bars: Strip fills animate in from 0 on first mount (staggered per row in Issues),
   ember gradient + subtle moving sheen on the spent segment, budget tick + % label where space allows,
   reserved hatch kept; journey stepper gets an animated connector fill to the current step.
   Animation must not delay readability (<=1s) and must settle to exact widths.
3. Hairline SVG figure (signature): cumulative-spend burn curve vs budget line, drawn from REAL events
   (dashboard Overview from merged events; panel mini version from its events). 1px strokes, one accent
   highlight (crossing point / over-budget segment in red), stroke draw-in animation, axis labels in
   HTML (no words inside figure except tick values if needed), empty/1-point states handled honestly
   (no fake curve). Pixel-crisp: viewBox + vector-effect or computed points, no blur.
4. Ember/glow: keep ONE glowing primary per view; add restrained ember particles/glow in dashboard
   header over coal texture (CSS only, few elements, reduced-motion off), primary button ember
   hover/press states, chip dot pulse only for over/at-risk. Nothing loops distractingly.
5. Landing page `static/landing/index.html`: single static file, display-only (no flow), self-contained
   CSS/JS inline, coal.webp copied beside it (reuse static/dashboard/src/coal.webp), dark clear colours.
   Hero <=2 lines, one sub-line, <=2 CTAs ("Demo" wording, never "Simulation"), animated budget strip +
   count-up using RECORDED evidence numbers with visible "recorded local session" label, 5-step journey,
   how-it-works (reserve -> real OTel spend -> Done refused -> human approves), connect snippet,
   honest status section, footer. Scroll-reveal with no-JS/reduced-motion fallback (content never
   invisible). No invented users/quotes/metrics. Must render from file:// and any static host.
6. Micro-polish: tab underline slide, activity/feed rows stagger-in, panel approve success ember/flash
   refinement, focus-visible states, 390px + 1280px no overflow/overlap/crowding.
7. Screenshots: extend scripts/screens.mjs (+ harness route if needed, dev-only) to also shoot landing
   desktop+mobile into .build/screens/; re-shoot all 14 existing + 2 landing; script assertions
   (banner where applicable, no h-overflow, no console errors) must pass. Eyeball the PNGs yourself
   (supervisor review) — reject crowding/overlap/illegible text and send back for fix.
8. Update .build/PROGRESS.md (append) + README/JUDGES only where design/landing facts changed
   (landing path, what animations exist) — no status inflation.

## Suggested split
- Sonnet (medium): count-up + Strip/journey animation + burn-curve SVG (shared/lib.jsx, theme.css,
  dashboard/panel App) — the complex core.
- Haiku (high): landing page from your spec + screens.mjs/harness landing shots + docs lines.
- You (Opus): spec, review diffs + screenshots, run tests/build/screens yourself, commit+push+verify.

## Done = all of
npm test 30/30 · build:ui ok · build:shim ok · screens script all PASS (16 shots) · screenshots eyeballed ·
git status clean except manifest.yml + untracked internal .build files · pushed, ls-remote == HEAD ·
final report: what changed per file, test/screen evidence, commit SHA, anything honestly not done.
