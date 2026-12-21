# Burnrate design refs — literal digest

Researched 2026-12-21 (EET) for Burnrate+ (Forge Custom UI: Jira issue panel + global-page
dashboard + static landing). **No code was changed.** Every named ref below was opened/read;
thin/unreachable surfaces are marked as such, never filled in from memory.

## Coverage denominator (what was actually read)

| Group | Named | Read | How |
|---|---:|---:|---|
| Own sites | 3 | 3 | Text crawl of payonce-tau / payung-one / precog-savant (payung crawl = loading shell only, see §A2) |
| Own GitHub | 3 repos | 3 | `gh` CLI: account enumerated first (**88 public repos**, `mohamedwael201193`), then trees + CSS of `payonce`, `payung`, `precog` |
| External repos | 7 | 7 | `gh` CLI: metadata, licence, full tree, main `SKILL.md` (+ key sub-files) for each |
| Sites | 14 | 14 | Page text for all 14; sub-pages opened where the home page was a catalogue (React Bits text list, Evil Charts docs, Kobra trace/plan, Bencho budget-donut, affectUI full index) |
| Uploaded docs | 3 | 3 | `SKILL.md` (361 lines), `patterns.md` (499 lines), `identity-design-skill.zip` (8 files, unzipped and read; it is an **older, different** version — see §D1) |
| Uploaded images | 5 | 5 | Viewed individually at full size |
| Uploaded video | 1 | 1 | `8f483d…e278.mp4`: 15.04 s, 1600×1000, 25 fps, h264; read as a 1 fps contact sheet (15 frames) |

**Unreachable / thin, honestly:** nothing was fully unreachable. Thin text crawls (JS-rendered
catalogues, so component *names/descriptions* only, no visual inspection): React Bits home,
Pixel Perfect (crawl dated 2026-11-23, 8 lines), Cursify, Hairline figures (shelf counts only),
Evil Charts home, beUI, Arc UI. Payung's live crawl returned only its connecting shell.
Where a claim below rests on a catalogue description rather than seen pixels, it says so.

## Burnrate constraints every steal must pass

1. **Forge Custom UI iframe** inside Jira: no CDN, no external fonts/images at runtime
   (manifest has no `permissions.external`), ideally **zero new deps**. Current stack:
   React + Vite, hand-written CSS in `static/shared/theme.css`, no Tailwind, no Motion.
2. **Light + dark both first-class**, host-driven: `view.theme.enable()` stamps
   `data-color-mode="light|dark"`; tokens are `light-dark()` pairs. Any stolen colour must be
   specified as a pair, never a single hex.
3. **Panel is narrow** (Jira right rail, ~320–400 px); dashboard is wide; landing is standalone.
   A pattern that only works at 1280 px belongs on the landing, not the panel.
4. **Real data only**: every number is a ledger value or a labelled sample
   ($2.00 / $2.37 / +$1.00). No invented metrics, logos, testimonials — several refs below
   violate this; steal the geometry, not the copy.
5. **Reduced motion** already global in `theme.css`; any new animation must end in the final
   state under `prefers-reduced-motion: reduce`.

## Already in Burnrate — do not re-steal, only sharpen

Read from `static/shared/` + dashboard/panel sources so this digest targets gaps, not repeats:

- **Fuse** (`Fuse.jsx`): cord + twist + ash dashes, ember with halo/sparks, reserved hatch,
  Done gate with grille that opens/shuts, legend (spent/reserved/remaining/gate), shared scale.
- **BurnCurve** (`BurnCurve.jsx`): cumulative spend vs dashed budget line, red past-budget
  segment clipped at crossing, crossing dot, hover hairline + 172 px tooltip, `pathLength=1` draw.
- **Slip** (`Slip.jsx` + `.slip-*`): receipt printing from a slot, stepped `print` keyframes
  (plateaus at −82/−60/−36/−14 %), torn clip-path edge, mono `dl` rows.
- **Tokens**: ground `#FFFFFF/#0D0D0E`, surface `#F7F8F9/#151517`, hair `#DCDFE4/#29292D`,
  text `#172B4D/#F5F5F6`, ember text `#C2510A/#F96808`, ember fill `#F96808`, ok `#216E4E/#45D483`,
  warn `#7F5F01/#FFC043`, bad `#AE2E24/#FF5A4F`, info `#0C66E4/#7AB8FF`;
  `--ease: cubic-bezier(.16,1,.3,1)`, `--ease-io: cubic-bezier(.65,0,.35,1)`; 14 px base, 12 px floor,
  weights 400/600 only, system sans + ui-monospace, tabular numerals, count-up `Num` with
  width-holding final string, verdict chip = dot + words (never colour alone), coal texture
  already bundled as `static/dashboard/src/coal.webp`.
- Dashboard tabs Overview / Issues / Activity / Queue / Insights (+ Setup), activity "tape"
  timeline, filters, forecast, caps board.

So the gaps the refs actually fill: **approval-queue ergonomics, forecast/pace framing,
per-event cost waterfall, empty/loading states, landing composition, stamp/verdict theatre,
chart annotation discipline, and QA gates** — not another progress bar.

## Priority synthesis — the 12 steals worth doing first

1. **Approval card that morphs into its resolved row** (affectUI Approval Card/Gates, Kobra
   Plan Card). Queue item: amount + reason + risk line, Approve/Reject, then the card collapses
   in place to a one-line resolved row ("Approved +$1.00 · you · 21:04") instead of vanishing.
   Spec: height/opacity via grid-row trick or FLIP transform only, 240 ms `--ease`; resolved row
   keeps the slip. No auto-approve countdown (Kobra) — money decisions never auto-approve.
2. **Pace sentence** (affectUI Agent/Usage). One plain line under the fuse, computed from real
   ledger timestamps: "At this pace the budget runs out in ~2 sessions" / "…crossed the budget
   14 min ago". Words first, chart second. Label as projection, never as fact.
3. **Over-limit segment in a second colour, everywhere** (affectUI Token Budget: "the part above
   the limit in pink"). BurnCurve already does this; extend the same rule to issue rows, caps
   board and Activity amounts: the over portion is `--bad`, the within portion stays ember/ink.
   One rule, three surfaces, instantly legible.
4. **Cost waterfall for Activity** (affectUI Cost Waterfall / Trace Waterfall, Kobra Trace
   Waterfall). Each spend event as a bar whose width = cost, most expensive first, with a
   cost⇄tokens switch if token counts exist. Pure SVG/divs, tabular numbers, slowest/most
   expensive badged. This is the "where did the money go" view the tape timeline lacks.
5. **Stamp the verdict** (Payung `.pg-stamp`, identity patterns §6, Precog oracle ledger).
   `OVER BUDGET` / `APPROVED` rubber stamp on the slip and panel verdict: 3 px double border,
   mono 800, letter-spacing `.14em`, rotate −6°, land with scale 1.7→1 spring-ish
   `cubic-bezier(.16,1,.3,1)` 320 ms. CSS keyframes, not rAF (throttled-tab lesson). Final state
   visible with JS off / reduced motion.
6. **Bracket-corner frame for the one hero object** (Payung `.pg-brackets`, Iris image §D3).
   16 px corner ticks, 1.5 px ink, on the panel fuse card / landing hero frame only. Cheap,
   ownable, works both themes via `--hair-strong`. Never on every card.
7. **Source tag on every number** (uploaded SKILL §2, Payung `.pg-src`). `LIVE` (pulsing dot,
   1.6 s) / `RECORDED` / `SAMPLE` pill: mono 600 12 px, uppercase, 1 px currentColor border,
   radius 999 px. Kills any judge doubt about the $2.37 sample vs real ledger.
8. **Direct labels, no legends** (taste-skill data-picture, Hallmark data-viz). BurnCurve:
   label the budget line at its end ("Budget $2.00"), label the end point with its value
   (already partly done), drop any legend that sends eyes away from marks. One emphasised
   series (ember), everything else neutral; text never wears the data colour.
9. **Skeleton = geometry-matched, then reveal** (transitions.dev skeleton-loader-and-reveal,
   identity §7). Panel/dashboard loading: fuse-shaped skeleton (cord line + gate block) breathing
   1.6 s (already `.skel`), content swaps in without layout jump; never `0` or `—` as a loading
   value. Empty state = one hairline figure + one sentence + one CTA (Hairline empty shelf).
10. **Tab indicator slide + number pop** (transitions.dev tabs-sliding, number-pop-in,
    number-subtle-change). Dashboard tabs: sliding underline/pill 240 ms `--ease`; when spend
    updates live, only the changed digits roll (subtle), full count-up only on first mount.
11. **Border beam on the over-budget card only** (libraries.dev Border Beam, BoardUI composer
    loader — re-implemented in CSS). A soft ember light travelling the border of the single
    card that needs a human, `conic-gradient` + `@property --a` rotation, 4 s linear, paused
    under reduced motion. One per screen maximum; it means "act here".
12. **Hallmark floor as a lint gate** (Nutlope/hallmark). No literal colours outside
    `theme.css`, no `transition: all`, no animated width/height/top/left, `overflow-x: clip`,
    focus-visible everywhere, ~80 words per screen. Add as a grep-based check in the existing
    test run; waivers written in the CSS header, not silently ignored.

---

## A. Own work — sites + GitHub code

### A1. PayOnce — payonce-tau.vercel.app + `mohamedwael201193/payonce`

Observed (live crawl + code): hero verdict-first ("Invoices can name anyone…"), live ledger
rows with verdict words, 41/41 attack catalogue, receipt with two signature ticks, head-to-head
table (8/12 vs 12/12), FAQ that answers the sceptic. Code: two token systems —
`design/tokens.css` (dawn teal sky `#0a2a33→#f7ebdd`, paper `#f4f7f6`, ink `#0b1f24`,
teal `#0f766e`, amber `#f2b872`, square cards radius 0, buttons 4 px, `--ease-out:
cubic-bezier(0.22,1,0.36,1)`, enter 0.6 s, stagger 80 ms) and the shipped app
`frontend/src/app/tokens.css` (warm ground `#f7f2e9` → later `#f7f7f8` + 48 px hairline grid
`#e8e8ec`, white cards, accent `#e8541a`, accent-ink `#b03a08`, pill `#e8410f`, status
text/tint/border triples, grain data-URI, `po-rise` / `po-stamp` / `po-shine` keyframes,
tokens mirrored in TS with a drift test).

- **Steal:** (a) verdict vocabulary as UI: four named outcomes with one-line consequences —
  Burnrate's within/at-risk/over already does this; add the consequence line ("Done will be
  refused") under the chip in the panel. (b) Head-to-head proof table for the landing:
  "Budget in a doc / in Jira comments / Burnrate" rows with ✗/✓ and a score line, honest
  denominators. (c) Status triples (text/tint/border) for chips in light mode; dark mode keeps
  text-only chips (tints muddy on `#0D0D0E`). (d) Token-drift test idea: if TS ever mirrors
  tokens, test equality. (e) `po-shine` sweep (translateX −130 %→230 %, skew −18°) on the
  Approve button hover only.
- **Reject for Burnrate:** teal/sky palette (ember is the identity), square cards (Jira radius
  language is 8 px), Tailwind `@theme` (no Tailwind in Forge bundle), hero-sky image inside Jira.

### A2. Payung — payung-one.vercel.app + `mohamedwael201193/payung`

Observed: live crawl returned only "PAYUNG · CONNECTING TO FIBER TESTNET" (JS shell; visual
claims below are from code, not the live pixels). Code (`client/src/styles.css`, Tailwind v4 +
Motion + Fontsource): ground `#F1F3F8`, ink `#0E1219`, cobalt `#2563EB`, emerald `#047857`,
amber `#B45309`, red `#B91C1C`; dot-grid body background (22 px, `rgba(15,23,42,.055)` 0.8 px
dots) + two faint radial washes; hero 96 px hairline grid with fade; bracket buttons/cards
(§6 above); `.pg-src` source pills; thermal printer with torn edge
(`linear-gradient(135deg,…)` 12×10 px teeth), barcode, double-border stamp; glyph ring that
draws; hold-lock flow diagram (dashed flow `stroke-dasharray:4 8`, dash animation 0.6 s linear,
halo pulse scale 1→2.4); zone cards with threshold tick on a 6 px bar; suspended state =
diagonal repeating stripes + rotated stamp; stepper pill bar; reactbits-style BlurSplitHeading,
CountUpMetric, SpotlightCard; hairline figures (rain gauge, merkle, channel).

- **Steal:** (a) threshold tick on a bar → budget gate tick on every mini-fuse row (already the
  gate; make the tick + "$2.00" label consistent at row size). (b) Suspended/striped state →
  "validator attached / hook blocking" state: diagonal stripes in `--bad` at 6 % over the card,
  stamp on top. (c) Flow-dash connector for Setup: Claude Code → hook → ledger → gate, dashes
  moving only while a step is incomplete. (d) Spotlight card (`--mx/--my` radial) for dashboard
  Overview hero card, pointer-fine only. (e) i18n-ready label discipline is not needed; skip.
- **Reject:** cobalt identity, Fontsource downloads (Forge: system stack), Motion dep,
  language toggle, rain/canopy canvas in panel.

### A3. PRECOG — precog-savant.vercel.app + `mohamedwael201193/precog`

Observed (live + code): "Compile nothing. Predict everything." two-line hero, stat pairs with
denominators everywhere (95.6 % F1, 1.0000 vs 0.6923, 624 files, 99.94 % warm cache), FIG-numbered
interactive matrix, honest losses ("3 + 1 honest Arm A losses"), oracle verdict ledger, sculptural
vermillion image. Code (`web/src/styles/tokens.css`): signal `#fa4616`, deep `#e42b0c`, gradient
`linear-gradient(94deg, rgb(255,2,1) -33.85%, rgb(255,120,2) -1.54%, rgb(255,2,1) 73.55%)`,
ink `#1a1a1a`, hairline `#e5e5e5`, paper `#ffffff`, verdict triples (pass `#047857/#ecfdf5`,
fail `#b91c1c/#fef2f2`, warn `#a16207/#fffbeb`), universal 8 px radius, two-layer shadow,
64 px architectural grid (light `rgba(229,229,229,.72)`, dark `rgba(255,255,255,.05)`),
sheen buttons (105° white sweep, translateX −135 %→135 %, 0.68 s), sunset CTA with inset
highlights, `--pc-ease: cubic-bezier(0.16,1,0.3,1)`.

- **Steal:** (a) denominator discipline on landing + dashboard: "72/72 backend tests",
  "$0.0045 recorded of $0.001 budget" — never a bare %. (b) Honest-losses line as a trust
  device: "Fail-open: if Burnrate is down, Done is allowed" stated on the landing, not buried.
  (c) FIG captions for landing figures ("Fig 1 — the fuse at $2.37 of $2.00") in mono 12 px.
  (d) 64 px grid only on landing dark stage; panel stays clean. (e) Sheen = same as A1(e),
  pick one implementation.
- **Reject:** vermillion gradient as identity (ember `#F96808` is close but must stay flat fill
  in Jira; gradient only on landing CTA if at all), zero-serif grotesk downloads, Next/Tailwind.


## B. External repos (all MIT, verified via `gh`)

### B1. Leonxlnx/imagegen-skills — 4 skills: brandkit, imagegen-frontend-web/-mobile, image-to-code

Observed: one image **per section** (never a tall compressed page); hero composition variety
(centred-over-image, bottom-left, off-grid editorial…; left-text/right-image is the banned
default); baseline dials DESIGN_VARIANCE 8 / VISUAL_DENSITY 4 / ART_DIRECTION 8 /
IMPLEMENTATION_CLARITY 9; brandkit = 3×3 board, sparse type, construction geometry, halftone/
grain, one strong idea; image-to-code = generate → deep-analyse (type/spacing/colour/buttons)
→ implement, hero clean on a small laptop, no cards-in-cards.

- **Steal:** landing art direction only. Burnrate landing hero = bottom-left copy over coal
  texture with the fuse as the image (image-as-canvas), not left-text/right-screenshot.
  Generate/choose one text-free coal/ember backdrop per landing section, palette-locked to
  `#0D0D0E / #F96808 / #FFB37A`, WebP < 180 KB, self-hosted. Logo check via brandkit methods:
  fuse-into-gate is metaphor fusion + product action; verify it reads at 16 px.
- **Reject:** generated UI screenshots as product visuals; any image inside the Jira panel
  beyond the bundled coal.webp; pill/badge clutter in hero.

### B2. Leonxlnx/taste-skill — Taste Skill 2.6 + 14 subskills

Observed: offer clear in 3 seconds, one subject dominates, plain language, study 3 peers then
close them; dashboard = "start inside the task, pair answers with evidence, edits with effects,
reconcile totals after filtering"; data-picture subskill (§8 above: direct labels, one
emphasised series 2.5 px, tabular numerals, static figure first, hover hint also on focus/click,
reject fake numbers/clipped origins/coloured legends); workspace/operations subskills (open on
work in progress, inspector beside selection, distinguish pending/stale/unavailable/zero,
recompute rates from filtered counts); finish gate = screenshot at quarter size + full size,
test main action + keyboard return; bans: decorative rules, eyebrows, uppercase mono labels,
card trios, badges, glow, preset purple/neon.

- **Steal:** (a) dashboard Overview opens on the queue (work waiting on a human), not KPIs.
  (b) Filtered totals reconcile: Issues filter "Over" → header total = sum of visible rows,
  recomputed, with count. (c) Pending/stale/unavailable/zero are four different UI states for
  ledger reads — never collapse to `—`. (d) Quarter-size squint test in QA (§D1 checklists).
- **Reject:** its Node style-draw scripts/gate hooks inside Forge; serif display (identity is
  system sans in Jira); "eight sections" rule for the panel (landing only).

### B3. Nutlope/hallmark — anti-slop skill v2.0.0, 21 macrostructures, ~50 themes

Observed: The Floor (16 non-waivable rules, §12 above); Reflex vs Finish vs Ledger gate tiers
with written waivers; signature = the one memorable thing; dark-mode parity file (re-derive
tokens: paper L 12–18 % never `#000`, elevation lighter +3 % L per level, ink L 92–96 % never
`#fff`, accent chroma −0.02…−0.04 and L +5–10 % on dark, hue never moves, shadows off on dark,
body weight −50); data-viz file (form table: one value = stat tile, parts of whole = stacked
bar never donut/gauge, bars ≤ 24 px from zero, 2 px lines, 1 px solid gridlines 3–5, one axis,
text never wears data colour); sloplint render sweep.

- **Steal:** (a) dark-mode audit of current tokens against the recipe: ground `#0D0D0E` ✓
  (not pure black), surface/raised step lighter ✓, ember lightens on dark ✓ (`#C2510A→#F96808`),
  shadows: primary-button glow `0 0 28px rgba(249,104,8,.38)` is the one sanctioned glow —
  keep, but no other drop shadows on dark. (b) Parts-of-whole (spent/reserved/remaining) as a
  stacked horizontal bar in Insights, never a donut. (c) Gate tiers for design QA: Floor =
  contrast/focus/reduced-motion/real-data; Reflex = eyebrows/card-trios (waive in writing).
- **Reject:** dealt themes/macrostructures (identity already locked), stamp comment format
  verbatim, theme scaffold scripts.

### B4. wheresryan22/anatomy — interactive isometric SVG machines

Observed: figures as physical instruments (base on feet, rails with tick rulers, knurled knobs,
dial gauge with moving needle, screws as dots); every number from the same model that moves the
parts; 8 examples (dial-indicator ~300 lines smallest; desk-computer ~85 solids/850 paths;
arcade ~240 solids; raptor-engine explode with per-frame depth re-sort + geometry audit);
four-tone shading, painter's order, framed card with title/hint/live readout, calm eased motion,
optional WebGL inside the drawing, light+dark token sets (dark panel `#141516` on `#0c0d0e`;
light `#f6f6f5` on `#e9eaea`), mono captions 13 px uppercase except Fig/readout, texture from
repetition not shading.

- **Steal:** one landing/Setup figure: the budget gate as a physical instrument — fuse cord
  entering a gate housing, grille, dial showing % used, readout = real sample numbers, caption
  "Fig 2 — Done gate". Static SVG, ~150–300 lines, tokens only, both themes. Tick ruler along
  the cord (0/50/100 %) is already half-present in Fuse marks — formalise it.
- **Reject:** WebGL shaders, explode/audit machinery, 850-path density in an iframe, PDF export.

### B5. arlinamid/draw-better-svg — plan/draw/animate/render-check/repair SVG

Observed: classify first (taxonomy), audit scripts (`audit_svg.py`, `path_audit.py`) separating
structural facts from visual judgement; brief = subject/audience/target sizes/every background
(light+dark)/exact text; detail budget by target size (24 px icon ≠ 960 px illustration);
draw in passes (composition → structure from simple solids → light: one direction, five values
→ detail); character motion principles; review-and-repair loop with rendered frames.

- **Steal:** process for the glyph set + logo: brief each glyph at 16/20/24 px on both grounds,
  render-check at actual size, five-value check for the ember (core/hot/fill/halo/ash already
  maps to this). Keep source data (budget fractions) separate from coordinates — Fuse already
  does; apply to any new figure.
- **Reject:** installing the skill/scripts into the Forge repo; organic/character content.

### B6. molauu/svg-character-animator — morph state machines, idle motion

Observed: most "morphs" are transform tasks; per-path strategy detection (TRANSFORM =
interpolate bézier control points, no library; MORPH = flubber polygon sampling); path
normalisation (H/V→L, relative→absolute, circle→bézier k=0.5523) moves paths into TRANSFORM;
interpolate `transform` alongside `d`, or bake transforms into path data; split multi-subpath
paths; flat fills lerp in RGB, gradient fills snap; per-state idle (breathing/blinking/swaying).

- **Steal:** verdict-state transitions without a library: gate grille open⇄shut and ember
  within→over are TRANSFORM cases (same command structure) — interpolate grille Y and ember
  fill RGB per frame with existing rAF, or keep CSS transitions (current approach is fine).
  Idle motion budget: ember halo breathing (already 2.4 s) is the one idle; nothing else moves
  at rest in the panel.
- **Reject:** flubber dep, character/mascot for Burnrate, SwiftUI export, morphing the logo.

### B7. MrBongoC/ai-iso-skill — single-file isometric figures

Observed: kernel `P=(x,y,z)=>[(x-y)*cos30+OX,(x+y)*sin30−z+OY]`, plane matrices
TOP/FRONT/SIDE so detail is drawn flat in face-local coords; box = 3 visible faces, painter's
order (smaller x+y first); `vector-effect:non-scaling-stroke` mandatory; opaque face fills;
pressable parts = class toggles, `transition:transform 60ms`, pressed face stroke = `--live`;
frame = 4 mono corner captions (Fig N / NAME / instruction / live readout); light+dark vars,
two greys + one live colour, no hue/gradients/shadows; object must produce real output.

- **Steal:** the kernel + frame for the B4 gate figure if hand-placing paths gets messy;
  corner-caption frame for landing figures and the Setup diagram; 60 ms press dip on
  interactive diagram parts. This is the cheapest iso route (one file, no deps).
- **Reject:** a second illustration language alongside the fuse (pick fuse-flat for product,
  iso only for landing/Setup explainer); sound on press.

## C. Sites

### C1. reactbits.dev — animated React components (MIT + Commons Clause; re-implement)

Observed (home + text-animations catalogue): Text Animations / Animations / Components /
Backgrounds / Micro Interactions; source-you-own install (JS/TS × CSS/Tailwind). Text list
includes Split Text, Blur Text, Count Up, Shiny Text, Decrypted Text, Split Flap, Stroke Text.

- **Steal (re-implemented, no source copy):** Split-text rise for landing H1 only
  (word mask y 105 %→0, 0.8 s, stagger 45 ms — same as identity Rise); Count Up (already have);
  Shiny Text sweep on the landing sample amount once. Panel/dashboard: no text animation
  beyond number updates.
- **Reject:** WebGL warp/particle text, cursor trails, backgrounds (dot lattice) inside Jira,
  installing via CLI (deps + licence redistribution limits).

### C2. pixel-perfect.space/blocks/svg-animations — animated SVG blocks

Observed: thin crawl (title + "ASCII Animations" + description; crawl 28 days old). Prior
identity research (§D1 references.md, checked 2026-12-04) recorded the URL 404ing then and the
site listing Buttons/Motion/GSAP/Backgrounds/Mask/Mouse Followers/Transitions/ASCII/iso;
licence MIT via GitHub `vansh-nagar/Pixel-Perfect` per that file — not re-verified live here.

- **Steal:** normalised stroke-draw technique only: `pathLength=1`, `stroke-dasharray:1 1`,
  offset 1→0, 0.6–0.9 s `--ease-io` — already used by glyphs/BurnCurve; apply to gate grille
  and check ticks. Clip-path reveals for the slip (already torn clip-path).
- **Reject:** ASCII animation, GSAP, mouse followers. Mark: **partially unreachable** — page
  text only, no component inspection possible from crawl.

### C3. cursify.ui-layouts.com/components — cursor effects + animated backgrounds

Observed: 37 catalogue entries: bars/dots/ascii backgrounds; Smooth/Neural/Bubble/Snowflake/
Rainbow/Blob/Character/Click/Magnetic/Springy/Trail/Fairydust/Neon/Fluid/Glitch/Ripple/
Spotlight cursors. No licence file found (per §D1 references.md).

- **Steal:** at most one pointer touch, landing only: Spotlight (radial `--mx/--my` on the hero
  frame) or Magnetic primary CTA (strength 0.28, spring 220/16/0.4, mouse-only). Re-implement.
- **Reject:** every cursor replacement/trail inside Jira (host owns the cursor; accessibility),
  animated dot/bar backgrounds in panel, copying source (no licence).

### C4. hairline.lucasmarkes.com/figures — isometric line figures

Observed: shelves Interfaces 1, Data 3, Machines 3, Devices 3, Coding 6, Security 3,
Connectivity 6, Empty 8, Marks (tribute). §D1 references.md: MIT `@lucasmarkes/hairline`,
33 figures, rules = rest pose is a composition, exactly one highlight, paint order, nothing
leaves frame, no words inside figure, `intensity/theme/play`, empty state at 160–240 px.

- **Steal:** empty-state figure language: one original hairline drawing (unlit fuse + gate,
  ember as the single highlight) at 160–240 px for "No spend yet / No requests waiting",
  labels outside the drawing, draw-on-view 0.9 s. Theme via currentColor + ember token.
- **Reject:** importing the package/figures wholesale (draw original), Marks shelf (other
  brands), iso figures competing with the flat fuse in the same view.

### C5. dqnamo.com/lab/receipt-printer — tactile receipt printer (no licence stated; inspiration)

Observed (full source in page text): compound component Root/Machine/Header/Screen/Status/
Output/Paper; stages processing→printing→complete; stepped feed keyframes
−100 %→−91/−81/−70/−58/−45/−32/−20/−10/−3→0 % with plateau times, duration 1.75 s linear
(smooth = easeInOut `[0.77,0,0.175,1]`); torn edge clip-path polygon, 40 teeth, 4 px depth;
machine radius 1.5 rem, inset 0.75 rem, plastic-noise texture 180 px at 30 % multiply;
screen inset shadow; status label crossfade y ±4 px 0.18 s, spinner→check scale 0.94→1 0.16 s;
`aria-live="polite"` status, paper `aria-hidden` until complete; dark variants throughout;
reduced motion = finished receipt.

- **Steal:** upgrade Slip to match: (a) status line above slip ("Reserving… / Printing slip /
  Approved") with the ±4 px crossfade; (b) teeth count/depth as tokens (40/4 px at 340 px
  width); (c) shadow under paper + slot blur strip; (d) `aria-hidden` until settled.
  Current Burnrate print is 1.3 s with 5 plateaus — dqnamo's 10-step 1.75 s reads more
  mechanical; adopt for approval slip, keep 1.3 s for panel mini-slip.
- **Reject:** Phosphor icons, Motion dep, texture image files (use grain data-URI or none),
  copying code (no licence).

### C6. kobra.systems — motion components for React (shadcn; Pro-gated parts)

Observed: catalogue incl. Agents (Trace Waterfall, Task List, Plan Card, Question Card,
Reasoning Steps), Generative UI, Content (Grouped Table, Kanban, Chart via Evil Charts),
Morphing Icons, Halftone Dots, Sound. Trace Waterfall page: duration/cost/tokens/LLM+tool
calls/errors header, time axis, failed/retried spans, Slowest badge, Cmd+F search, resizable
column. Plan Card: steps, extras folded under show-more, approve/cancel, Cmd+Enter,
auto-approve countdown.

- **Steal:** (a) Trace header strip for Activity: total cost / events / errors / slowest
  (most expensive) as four tabular stats. (b) Plan-card folding: queue request shows amount +
  reason, extras (session, model, reservation) under "Show more". (c) Morphing icon for
  verdict change (check→cross path morph, TRANSFORM-style §B6). (d) Grouped table for Issues
  grouped by verdict with group totals.
- **Reject:** auto-approve countdown (money), sound cues in Jira, Embla/shadcn deps, Pro code.

### C7. affectui.com — 329 agent-UI items, one .tsx each, no Tailwind/animation lib (75 free MIT, rest Pro $249)

Observed (full index read): Agent Activity Log/Inbox/Board/Lanes/Ledger/Monitor/Queue/Recap/
Tree, Approval Card/Gates, Autonomy Dial, Blocked on You (waits as pink stretches), Compact
Breakdown (numbers roll, bar glides, rows trade places), Cost Waterfall, Token Budget/Flow/
Forecast, Trace Waterfall, Usage Meter, Agent/Usage + Spend Planner screens, App Shell
Flat/Floating/Inset/Island variants. The no-deps single-file model matches Forge constraints
best of all catalogues here.

- **Steal:** §Priority 1/2/4 plus: (a) Blocked-on-You lane: dashboard strip showing time issues
  spent over-budget waiting for a human (pink/`--bad` stretch growing) — this is Burnrate's
  core story as a picture. (b) Compact Breakdown for Insights (spend by model/project, ranked
  rows re-sort with FLIP on period change). (c) Agent Recap = "While you were away" card on
  Overview (needs you / failed / done, one action per row). (d) Autonomy Dial framing for
  Setup: what the agent may do alone (reserve) vs always asks (approve increase) — as a static
  two-column list, not a dial control. (e) Ledger with undo-affordance language for Activity
  rows (release reservation = the undo).
- **Reject:** buying/copying Pro items, agent-org-chart/metro-map theatre, pixel-mark avatars,
  any component needing data Burnrate doesn't have (sub-agent trees, context windows).

### C8. evilcharts.com — animated charts on Recharts/ECharts + shadcn (open source)

Observed (docs): every chart ships on both engines behind one compound API; series colours
compile to per-chart CSS variables so light/dark swaps by class with no re-render; chartConfig
maps key→label/colors{light[],dark[]}/icon, multiple colours = gradient stops distributed
across elements; Brush = miniature full-dataset footer (56 px) with draggable window, dimmed
sides, grip handles, labels on hover; Dot/ActiveDot variants; blocks named hatched-area,
dotted-area, glowing-line, gradient-bar, cache-tiers-radial, pipeline-sankey.

- **Steal:** (a) per-chart CSS-variable theming pattern (already token-based; formalise
  `--bc-*` scoped vars so BurnCurve re-themes without JS). (b) Hatched area for reserved
  spend under the burn curve (pattern fill, matches fuse hatch language) vs solid ember for
  spent. (c) Brush miniature only if Activity gets long ranges — 56 px strip, same series,
  dimmed outside window; pure SVG, no ECharts. (d) Icon-in-legend instead of colour dot
  (glyph + label) for model series.
- **Reject:** Recharts/ECharts/shadcn/Tailwind deps, glow gradients on every series, radial/
  sankey for budget parts (Hallmark: stacked bar), canvas rendering (SVG DOM is inspectable).

### C9. libraries.dev — 9 MIT libraries + 3 on-device models, prompt-to-agent install

Observed: Border Beam (glow rides border), Thinking Orbs, Gooey, Voice/Voice Ring, Distortion
Waves, Magnetic UI, Bot Avatars, Liquid Metal, Image Generation loader; zero runtime deps
(except three peer), React 18+, playground + Studio Pro, copy-prompt install.

- **Steal:** Border Beam re-implemented in pure CSS (§Priority 11) for the one over-budget
  card; Thinking Orb → ember pulse already covers "agent working" (don't add an orb).
  Prompt-pack idea for Setup tab: one "Copy setup for your agent" button packing env + MCP +
  hook instructions into a single paste (already ConnectBlocks — make it one copy, not three).
- **Reject:** npm installs (Forge bundle discipline), voice/gooey/liquid-metal, bot avatars,
  on-device models, three.js.

### C10. bencho.dev — interactive blocks, live-tunable, copy source (MIT per block page)

Observed: ~212 blocks labelled by gesture (Press/Hover/Drag/Type/Loading). Budget Donut page:
plain SVG, 5 categories, round-corner slices with air gaps, 3D⇄Flat toggle (ring leans back,
widens, turns once, slices rise staggered), tap slice → comes forward on spring, others grey,
centre total rolls to category; depth 24 px (10–34), hole 68 % (64–74), Colour/Mono; soft sounds
pitched by slice. Also Budget Slider, Context Meter, Crumpled Receipt, Rolling Counter,
Progress Ticks, Slide to Confirm, Hold to Delete, Private Balance.

- **Steal:** (a) gesture labelling in QA/demo script (every Burnrate control labelled
  press/drag/hover — catches hover-only affordances). (b) Slice-forward interaction translated
  to stacked bar: tap a segment (spent/reserved/remaining) → it emphasises, others mute,
  headline number rolls to that segment. (c) Private Balance → hide/show amounts toggle for
  screen-sharing in panel (eye glyph, amounts blur). (d) Progress Ticks for reservation expiry
  (2 h TTL as tick strip). (e) Rolling Counter = digit-roll for live spend (§Priority 10).
- **Reject:** donut as the budget picture (fuse is the identity; Hallmark parts-of-whole rule),
  3D ring, sounds, drag-only controls (keyboard alternative mandatory).

### C11. boardui.com — React design system, 105 components, 19 charts, 400+ tokens (free MIT tier + Pro)

Observed: React 19.2 + Tailwind v4, Figma-designed; Agent Limits (context usage + token
breakdown + plan limits), Composer Loader (iridescent orbiting light), Agent Progress/Thinking,
charts with period switchers + hover-follow headline + stat tiles (funnel/earnings/radar/
sankey/radial/speedometer/area/combo), earnings = rounded bars over a track + count-up headline
+ hover outline, sidebar with search/badges/account, dark-mode variables, MCP install.

- **Steal:** (a) Agent Limits anatomy for panel: usage bar + breakdown rows + limit line in one
  card (fuse + spent/reserved/remaining rows already close — add limit row with headroom).
  (b) Hover-follow headline: hovering BurnCurve updates the big number above it (not only the
  tooltip) — keyboard focus does the same. (c) Period switcher (Today / 7 days / All) on
  Insights with totals reconciling (§B2). (d) Rounded bars over a track for per-issue spend
  vs budget in Issues (track = budget, bar = spent, over portion `--bad` past track end).
- **Reject:** Tailwind/registry/MCP install, iridescent loader, health-widget playfulness,
  radar/funnel/speedometer for money, Pro templates.

### C12. beui.dev — animated components, Framer Motion + Tailwind, shadcn registry

Observed (home only; catalogue behind JS): live tiles, MCP server, agent skill teaching motion
tokens/springs/reduced-motion, every page also Markdown, 100 React Native rebuilds, Pro blocks.
**Thin crawl** — no component-level inspection.

- **Steal:** motion-token documentation discipline: one `motion` token table (durations,
  easings, springs) in theme.css header so every animation cites a token; Markdown twin for
  JUDGES/setup docs (already Markdown-first). Toast stack swipe-dismiss pattern for dashboard
  confirmations (approve → toast with Undo-release), re-implemented with CSS transforms.
- **Reject:** Framer Motion/Tailwind/shadcn deps, React Native anything, Pro blocks.

### C13. transitions.dev — 66 crafted UI transitions + motion-score agent

Observed: named recipes — card-resize, number-pop-in, notification-badge, text-states-swap,
menu-dropdown, modal-open-close, panel-reveal, icon-swap, success-check, error-state-shake,
input-clear-with-dissolve, skeleton-loader-and-reveal, tabs-sliding, spinning-counter,
number-subtle-change, thinking-states, progress-bar, chip-add-and-remove, list-row-enter-and-exit,
table-sort-reorder, copy-to-clipboard, button-loading, focus-ring; principles: dropdown opens
from its trigger, modal scales in + dims, toast stacks from corner, tabs indicator slides;
motion score 0–100 per codebase with PR fixes.

- **Steal:** recipe checklist for Burnrate micro-states: success-check draw on approve,
  error-shake (2× 4 px, 240 ms) on refused reserve/set-budget, copy-to-clipboard morph
  (copy→check icon swap) in Setup, chip add/remove for Activity filters, list-row enter/exit
  for queue, notification-badge pop on Queue tab count, panel-reveal for issue panel mount
  (opacity + 4 px rise, once). Origin-aware popovers (scale from trigger corner).
- **Reject:** installing the CLI/agent, Pro recipes copied verbatim, shake on money errors
  more than once (annoyance), any transition > 400 ms in panel.

### C14. uiarc.dev (Arc UI) — 270 components + 140 blocks, shadcn/MCP (125 free, rest Pro)

Observed (home only): semantic colour tokens, typography/motion adjustable in source,
reduced-motion included, Markdown page per component + llms.txt, components vs blocks
distinction. **Thin crawl** — no component-level inspection.

- **Steal:** semantic-token naming audit (tokens named by role — ground/surface/hair/ember —
  already true; keep it that way, no `--orange-500` leaks); llms.txt-style index for the repo
  docs so judges/agents find JUDGES/README/setup in one file.
- **Reject:** shadcn registry install, Pro components, another component library inside Forge.


## D. Uploaded files

### D1. `~/workspace/user/files/SKILL.md` + `patterns.md` + `identity-design-skill.zip`

Observed: the loose `SKILL.md`/`patterns.md` are the newer generic identity skill (identity
forensics, one true object, competitor-swap test, LIVE/RECORDED/ILLUSTRATION tags, snapshot
fallback, 6–9 section architecture, motion system with exact springs — nav 300/34, magnetic
220/16/0.4, cursor 500/40/0.5, tab 520/42 — canvas Lattice/ByteField with DPR caps, morphing
nav, pinned story, dual marquee, dashboard shell, StartHere, review-before-sign sheet, licence
table, QA checklist). The **zip is an older PayOnce-specific package** (8 files: SKILL, body,
rules, references, patterns, dashboard, motion, checklists; warm-paper tokens
`--xx-ground:#f7f2e9`, accent `#e8541a`, KPI+sparkline, stamp, thermal printer, hairline/
duotone figures, journey stepper, harsh-review checklists at 390/820/1440). They differ —
do not treat the zip as a copy of the loose files.

- **Steal for Burnrate, concretely:**
  - True object = **the fuse burning toward the Done gate**; swap test: if another FinOps tool
    could ship the same panel unchanged, it failed. Keep fuse/slip/gate as the only metaphors.
  - Snapshot fallback: dashboard renders last-known ledger immediately tagged `RECORDED`
    with time, upgrades to `LIVE`; never `0`/spinner-forever on cold Forge resolver.
  - StartHere adapted: Setup tab 3-step checklist (secret set → hook installed → first spend
    seen) auto-ticked from real state, one CTA per step, hides when complete.
  - Review-before-act sheet for Approve/Set-budget: plain rows (issue, amount, new budget,
    who asked), raw payload in `<details>`, Escape/scrim cancel, focus on confirm.
  - Motion budget: transform/opacity only, canvas DPR ≤ 1.5, pause off-screen/hidden,
    reveals never leave content invisible (on-screen check + 1.8–3 s fallback).
  - Checklists: harsh review at 390/820/1440 + panel width (~360), reduced-motion pass,
    4× CPU throttle scroll, CLS < 0.1, zero console errors.
- **Reject / adapt:** Lenis smooth scroll (Jira owns scroll; landing only if at all, and
  `?nolenis` for capture), follower cursor in Jira, pinned 300 vh story in dashboard
  (landing only), warm-paper ground inside Jira (host theme wins), Fontsource fonts,
  marquee of records (Activity tape is the honest version), "batch deploys / auto-deploy off"
  (contradicts current standing order — ignore that line), public-repo wording rules that
  conflict with honest-state README practice (keep honest state).

### D2. `Dark_Fractured_Coal_Texture.png` (1254×1254, 2.9 MB)

Observed: near-black fractured coal, matte facets, faint specular edges, no text, calm centre
variation, edges darker. Already converted/bundled as `coal.webp` in dashboard.

- **Steal:** landing dark stage + dashboard Overview hero band only, under a scrim
  (`--shade-a/b` gradients already exist), ember fuse drawn over it; light mode gets **no**
  coal (use hairline grid / plain ground — coal in light Jira would fight the host).
  Keep WebP, max width 1600, target < 180 KB; add `width/height` to prevent CLS.
- **Reject:** panel background, repeating tile (seams + noise behind 12 px text), using the
  2.9 MB PNG as shipped.

### D3. `HXrOu3ybkAAzo9g.jpg` — "Iris" landing (1200×780)

Observed: white graph-paper ground, black ink, split hero (copy left, halftone eye image right),
bracket-corner buttons, mono telemetry strips top/bottom (`>>>>> RETINAL SCAN · ACTIVE … <<<<<`),
barcode + warning label, ruler/specimen footer strip with tiny stats (99.5 % / +6M / 50K+),
headline with bracketed word "See what others [miss]."

- **Steal:** specimen/telemetry framing for landing: mono strip above hero figure
  (`>>>>> FUSE · BURN-1 · $2.37 OF $2.00 · GATE SHUT <<<<<`), bracket buttons (§6), ruler ticks
  under the fuse figure, barcode on the slip (Payung already has one — encode issue key as
  decorative bars, labelled as decoration). Graph-paper grid at 96 px on landing light section.
- **Reject:** halftone face imagery, fake accuracy stats, tracked-uppercase everywhere
  (Hallmark floor), dense specimen footer in panel.

### D4. `HXuJg95bUAAYJas.jpg` — "Fluxyn" landing (888×1200)

Observed: full-bleed mountain-sunrise photo hero, serif headline, black/white button pair,
star-rating + logo row over photo, then black section with serif heads and dark dashboard
cards (KPIs, area chart, AI insights) in a 3-col grid.

- **Steal:** composition rhythm only: one full-bleed atmospheric band (coal, not mountains)
  → calm dark proof section with real dashboard cards. Button pair discipline (one filled,
  one plain) already matches. Card anatomy: KPI + chart + insight line in one card.
- **Reject:** stock landscape, serif display in product UI, logo wall + star rating
  (invented social proof), 3-card glass grid, cream page frame.

### D5. `HYM4cwiWAAA2TkH.jpg` — "Qredible" landing (889×1200)

Observed: classical rotunda photo hero, serif headline, pill badge, product UI screenshot
floating over photo with node-graph workflow, logo row, black section, use-case cards mixing
photo + UI fragments, peach node badges.

- **Steal:** product-over-atmosphere layering for landing: real panel screenshot (local
  harness, labelled) floating over coal band with one soft shadow; workflow nodes translated
  to Burnrate's real chain (Reserve → Spend → Gate → Approve) as a small node diagram in Setup.
- **Reject:** classical imagery, serif, logo row, screenshot-as-decoration without label,
  peach accent (ember only).

### D6. `HYM4cCdXQAA4Q4V.jpg` — "Lonser" landing (889×1200)

Observed: saturated cobalt hero, cream lower half, concentric hand-drawn ripple rings with a
lone figure at centre, logo row, central phone/chat card with radial connector lines to pill
labels (jobs found, roles, viewers), blue-on-cream throughout.

- **Steal:** radial connector diagram: central issue card with lines out to pill labels
  (reserved / spent / remaining / approver) for landing "how it works" — lines 1 px, pills
  mono 12 px, dots at joints. Concentric rings → budget rings around the ember only if drawn
  as fuse coils, not decoration. Two-tone discipline (one hue + cream/ink) mirrors ember+ink.
- **Reject:** cobalt/cream palette (cream-on-white ban; Jira light ground is white), lone-figure
  stock metaphor, chat-phone mockup, logo row.

### D7. Video `8f483d46…e278.mp4` — Orderful landing scroll (15 s, 1600×1000)

Observed (15 frames): white ground, vermillion/orange-red accent, grotesk headlines
"The Fastest Way to Trade EDI", hero with layered product panels + logo grid card, logo marquee
row, award badges row, orange gradient feature cards, black stats band (10,000+ / 50M+ / 90 % /
30× / 99.99 %), ecosystem logo tiles, vertical tab rail (Retail/Logistics/Food & Beverage…)
with big logo panel, testimonial with orange block + `<5 / 90 % / 30 %` stats, orange footer
band. This is the same source Precog's tokens cite ("Exact Orderful tokens", §A3).

- **Steal:** (a) black stats band rhythm for landing: one dark band, 4–5 tabular stats with
  denominators, nothing else. (b) Vertical tab rail for Setup/docs (Hook / MCP / OTel /
  Validator) with the active panel beside it. (c) Layered hero panels: panel card overlapping
  dashboard card at slight offset (no tilt) over coal. (d) Accent discipline: vermillion
  appears as CTA, stat band edge, footer band — < 10 % of pixels; ember likewise.
- **Reject:** logo/award walls, invented stats, orange gradient cards, testimonial block,
  cookie-banner-in-frame capture habits. Note: video is a screen recording of a third-party
  site — pattern reference only, no assets reusable.

## E. Cross-ref rules (where refs agree — treat as settled)

1. One true object, one signature interaction, one accent < 10 % of screen, neutrals carry 85 %+ (§D1, B1–B3, A1–A3).
2. Real data with source tags and denominators; sample labelled; honest losses stated (A3, B2, B3, D1).
3. Motion explains mechanism: draw, stamp, print, slide — transform/opacity only, reduced-motion final state, never invisible content (B3, C5, C13, D1).
4. Direct labels over legends; one emphasised series; text never wears data colour; parts-of-whole = stacked bar (B2, B3, C8).
5. Dashboard = doing: queue first, one primary action per view, approval morphs to resolved, totals reconcile after filtering (B2, C7, D1).
6. No deps by default: single-file/no-library implementations exist for every steal above (C7 model); Tailwind/Motion/Recharts/shadcn installs are the reject column everywhere.
7. Light+dark parity by token re-derivation, hue fixed, shadows off on dark except the one ember glow (B3, C8).

## F. Licence summary (for anything copied, not just inspired)

| Source | Licence (as verified) | Rule for Burnrate |
|---|---|---|
| Own repos (payonce/payung/precog) | Owner's code | Reuse freely |
| imagegen-skills, taste-skill, hallmark, anatomy, draw-better-svg, svg-character-animator, ai-iso-skill | MIT (`gh` verified) | Adapt with attribution in repo notices if code is copied |
| React Bits | MIT + Commons Clause (per §D1) | Re-implement effects; never redistribute components |
| Pixel Perfect | MIT via GitHub per §D1, **not re-verified** | Re-implement technique |
| Cursify, dqnamo | No licence found/stated | Inspiration only, original code |
| Hairline | MIT per §D1 | Draw original figures |
| Kobra / affectUI / BoardUI / beUI / Arc / libraries.dev / Bencho / transitions.dev | Mixed free/Pro; Bencho block MIT, libraries.dev 9 libs MIT | Steal patterns; do not copy Pro source; check per-component licence before any copy |
| Uploaded images/video | Third-party screenshots/recording, rights unknown | Composition reference only; ship none of the pixels (coal texture already bundled by owner) |

## G. Literal checklist — every named ref, where it is covered

- Sites own: payonce-tau.vercel.app §A1 · payung-one.vercel.app §A2 · precog-savant.vercel.app §A3
- GitHub own (88 repos enumerated): payonce §A1 · payung §A2 · precog §A3
- Repos: Leonxlnx/imagegen-skills §B1 · Leonxlnx/taste-skill §B2 · Nutlope/hallmark §B3 ·
  wheresryan22/anatomy §B4 · arlinamid/draw-better-svg §B5 · molauu/svg-character-animator §B6 ·
  MrBongoC/ai-iso-skill §B7
- Sites: reactbits.dev §C1 · pixel-perfect.space/blocks/svg-animations §C2 ·
  cursify.ui-layouts.com/components §C3 · hairline.lucasmarkes.com/figures §C4 ·
  dqnamo.com/lab/receipt-printer §C5 · kobra.systems §C6 · affectui.com §C7 ·
  evilcharts.com §C8 · libraries.dev §C9 · bencho.dev §C10 · boardui.com §C11 ·
  beui.dev §C12 · transitions.dev §C13 · uiarc.dev §C14
- Uploaded: SKILL.md §D1 · patterns.md §D1 · identity-design-skill.zip §D1 ·
  Dark_Fractured_Coal_Texture §D2 · HXrOu3ybkAAzo9g §D3 · HXuJg95bUAAYJas §D4 ·
  HYM4cwiWAAA2TkH §D5 · HYM4cCdXQAA4Q4V §D6 · 8f483d…mp4 §D7

Unreachable: none fully. Thin/partial: Payung live pixels (§A2), Pixel Perfect components
(§C2), React Bits/Cursify/Hairline/beUI/Arc catalogues beyond names+descriptions (§C1/C3/C4/C12/C14).
