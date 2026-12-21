# Burnrate+ redesign spec (supervisor, 2026-12-21 night). Replaces the old look completely.

## 1. Idea: the FUSE and the GATE
One true object: a **fuse burning toward a gate**. Budget = length of fuse. Spend = the burnt part. The ember = where
spend is now. The gate = 100% of budget; Done sits behind it. Over budget = the ember is past the gate, in red.
Every surface uses this one figure, always computed from real ledger values. Nothing else competes with it.

Why the old one failed (do not repeat): a stack of identical bordered boxes; every number the same size; a 1px chart in
an empty box; portfolio bar painted red at 27%; KPIs, meter and curve repeating the same four numbers; no focal point.

## 2. Tokens (static/shared/theme.css; landing copies the same values inline)
ground #0D0D0E · surface #151517 · raised #1F1F22 · hair #29292D · hair-strong #46464C
text #F5F5F6 · muted #B0B1B8 (4.5:1+ on every surface) · ash (burnt cord) #6A6A72 (graphics only, never text)
ember #F96808 · ember-hot #FFB37A (ember core only) · ok #45D483 · warn #FFC043 · bad #FF5A4F · info #7AB8FF (links, focus)
Never: cream/off-white surfaces, purple, gradients on text, glass/backdrop blur, emoji icons, cards in cards, eyebrow caps.
Radius: 10 containers, 8 controls, 0 figures. Weights 400 and 600 only. Mono only for keys, ids, commands.
Scale: 12 / 14 / 16 / 20 / 28 / 44 (dashboard statement and key figure) / landing h1 clamp(34px,5vw,64px), tracking -0.025em at 28+.
System font stack (Forge has no CDN, no new deps). tabular-nums on every number. Min text 12px, body 16 (panel 14).
Spacing 4/8/12/16/24/32/48/72. Space and hairlines separate things; a border box is used only for a real container.
Coal texture: dashboard backdrop and landing hero only, dark enough for 4.5:1.

## 3. Shared graphics (static/shared/, vanilla SVG/CSS/rAF)
**Fuse.jsx** `<Fuse budgetUsd spentUsd reservedUsd verdict size="lg|row|sm" scaleMax i />`
- Scale is % of budget. The gate is at 100%. The scale ends at max(125%, spent% + 8%), capped at 200%; above the cap draw a
  break mark and print the real % beside it. `scaleMax` lets many rows share one scale so their gates line up.
- Burnt part: broken ash stroke (irregular dash) with a hairline under it. Unburnt cord to the gate: twisted-cord texture =
  two thin strokes plus short diagonal ticks. Reserved: hatched info-blue segment directly after the ember.
- Ember at the spend point: 3 concentric circles (hot core, ember, faint halo). 3-5 sparks on lg only. `over`: ember and the
  stretch past the gate are `bad`. No spend: unlit end, no ember.
- Gate: two posts and a bar, hairline. Closed (bar down, bad) when over; open (bar raised, ok) otherwise.
- Pixel-space geometry via ResizeObserver, crisp 1px/1.5px strokes. No words in the SVG; labels are HTML. role=img + aria-label
  with exact values.
- Motion: ember travels 0 to spend on first mount (900ms, cubic-bezier(.16,1,.3,1)), then the gate drops or lifts. Refresh
  animates from the previous value. Only the ember halo may loop (2.4s).
**BurnCurve.jsx**: keep the data logic (spendSeries, windowed note, <2 events message). Redraw: 2px line, soft ember area fill
  under it (max .16 alpha), budget as a labelled hairline, over-budget stretch `bad`, crossing marker, last-point value label,
  hover/focus crosshair with a readout (time, cumulative, request delta, issue). If spend is under 40% of budget, scale y to
  the spend and state "Budget $X is above this range" instead of drawing a flat line in an empty box.
**Glyphs.jsx**: one hairline 1.5px icon set drawn for this product, 20px grid: overview, issues, activity, setup, spend, reserve,
  release, ask, approve, budget, expire, lock, arrow, copy, check, and the logo mark (fuse curling into a gate). Path-draw on
  first view only for check and lock.
**Slip.jsx**: receipt slip, dark (raised, never white), mono rows, zigzag torn bottom edge (clip-path), prints out of a slot in
  stepped keyframes 1.3s. Used once: after a human approves in the panel. Values come from the resolver answer only.
**motion.jsx**: keep Num/useCountUp/useMounted/useSettled.
All motion: transform/opacity/dashoffset, final state immediately under prefers-reduced-motion, never leaves content hidden,
entrances under 1s. No width/left/top animation.

## 4. Dashboard (static/dashboard)
Shell: left rail 208px on desktop (logo, 4 destinations with glyphs, data status at the foot). Under 900px: slim top bar and a fixed
bottom nav with 4 items, 48px targets, content padded so nothing hides behind it. Keep role=tablist/tab/tabpanel, the names
Overview, Issues, Activity, Setup and arrow keys (aria-orientation correct per layout). Rendering both navs must not duplicate tabs.
**Overview** in this order:
1. Statement, 44px, derived from data: "1 of 3 issues is past its budget" / "All 3 issues are inside budget". One line under it with
   total spent of total budget. One glowing primary: "Review request on KEY" (existing target logic) or "Connect Claude Code".
2. **The burn board** (focal point, no box): one row per issue, all fuses on one shared scale, so every gate lines up on one vertical
   hairline headed "Done gate, 100% of budget". Row: key + title | fuse | spent of budget, %. Sort by % used. Top 8, then "All N
   issues" which switches tab. Rows link to the issue.
3. Two columns 7/5: burn curve (left), "Waiting for a person" (right): pending requests with counts from ledgers, or a quiet
   sentence when there are none. Never invent the amount: use the increase-request event if present, else the count only.
4. Journey: five steps as one thin line with glyph nodes; existing journey() logic untouched.
No KPI card row: totals live in the statement and the curve header. No number appears twice on Overview.
**Issues**: master/detail. Left list (key, title, chip, sm fuse); right detail for the selected issue: big spent, lg Fuse, budget /
reserved / remaining, its own burn curve from d.events filtered by key, its recent events, "Open KEY in Jira". Default selection =
worst issue. Mobile: tapping a row expands the detail inline.
**Activity**: vertical tape. Filter chips by kind (only kinds present) with counts. Consecutive spend events of the same issue
collapse into one row "9 requests, +$0.0042" that expands to each request id. Time, glyph, sentence, amount.
**Setup**: numbered steps from ConnectBlocks, one column, max 760px, copy buttons that never cover text.
Skeleton matches the layout. Empty and error states keep their current wording.

## 5. Issue panel (static/issue-panel)
Order: key + chip; verdict figure "139% of budget" 28px with "$0.0042 of $0.003" under it; lg Fuse; gate message; **the request
with its Approve button directly under it (visible without scrolling at 420x800)**; after approval the Slip; remaining/reserved
line; burn curve; set budget; activity (5, "Show all" expands); Connect (details). Keep every doneGate string, approve/setBudget/
load behaviour and all copy from the current working-tree App.jsx. If l.openReservations has items, list them read-only.

## 6. Landing (static/landing/index.html, one file + coal.webp, works from file://)
Keep the parallel agent's copy: h1, lede, sample labels, status rows, snippet, admin note, INSTALL_LINK_PLACEHOLDER. Layout, CSS, SVG and
JS are new. Display only. Sections:
1. Hero: h1 left (max 2-3 lines at 1280), lede, 2 CTAs. Right: large original hairline isometric figure: a fuse burning across
   a coal slab to a closed gate, ticket behind the gate. Fits 1280x800 and 390x844 with both CTAs visible.
2. Sample scenario as the burn board: BURN-1/2/3 on one shared scale with aligned gates, sample label visible, validator message.
3. One interaction, scroll-driven, no controls needed: BURN-1 story in 5 steps (budget set, reserved, spend, hook stop,
   approval); sticky figure on the left changes state as each step passes. Without JS or with reduced motion: all steps readable,
   figure in its final state.
4. How it works: 4 rows, each with its own small hairline figure. Not a card grid.
5. Connect snippet with copy.
6. Status: table grouped "Verified live", "Tested locally", "Pending". Wording unchanged.
7. Closing line + links.

## 7. Honesty
Every value comes from resolvers. Landing numbers are labelled sample. "Live" only as today (IS_SHIM logic). ShimBanner stays in shim
builds. No claims beyond the current copy.

## 8. Do not touch
src/**, README.md, JUDGES.md, hooks/**, manifest.yml, test/**, scripts/seed-sample.mjs, static/replay/**, package files. No new deps.
No git add/commit/stash/checkout/restore. The supervisor commits. Never kill processes you did not start.
