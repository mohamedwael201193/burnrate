# HISTORIC PLAN: "The Wall"

Design direction for landing, dashboard and panel. Written 2026-12-21 against `main` at `42cad50`.
This is a plan only; no product code was changed. It supersedes the visual parts of `DESIGN-SPEC.md`.
The data, resolver and honesty contracts in `UI-AUDIT.md` §2 still apply in full.

---

## 0. The decision

**Every budget is a fuse. Every fuse runs into the same wall. The wall opens only when a person says so.**

Today the dashboard is a Jira-coloured report with a thin drawing in it. The new one is a dark chamber with one
continuous steel gate standing across all issues. You see which fuse burned through before you read a word.

### Dark stage inside Jira: yes, in both themes

The page has two materials:

| Material | What it is | Theme |
|---|---|---|
| **Stage** | Near-black coal chamber. Holds the fuse, the gate and the one decision. One per view. | **Always dark**, in light and dark Jira |
| **Bench** | Everything else: tabs, lists, records, forms, setup. | Follows Jira. Light = white and cool grey with **black** ink. Dark = graphite |

Why this and not a full light identity:

1. **An ember needs darkness.** `#F96808` is about 6.6:1 on `#0B0B0C` and only about 3:1 on white. The current light UI
   had to darken it to brown, which removed the product's only signature.
2. **A bounded dark object reads as deliberate**, like a terminal or video player in a page. A fully dark app inside
   light Jira reads as a broken theme.
3. **Forms and tables stay in the host theme**, where people expect them. Light mode remains a real, tested theme.
4. **Landing, dashboard and panel finally share one picture.** The judge sees the landing hero again inside Jira.

Banned: navy ink (`#172B4D`, `#44546F`), cream or warm paper, grey-washed coal texture on light, orange text on white
below `#B84300`, and glass, gradients on cards, or glow on anything except the ember and the one primary button.

### What we take from the owner's own work

| Source | Lesson applied here |
|---|---|
| PayOnce | Verdict first, then its consequence in one line. The receipt is proof, so it appears only after a real approval |
| Payung | Bracket corners, source tag, threshold tick, printer and stamp. Used once each, not as wallpaper |
| Precog | Figure captions, denominators beside percentages, and limits stated openly |

Swap test: remove the name. If another cost tool could ship the screen unchanged, the screen fails.

---

## 1. Rules that settle arguments

1. **One focal point per view.** Overview and panel: the ember against the gate. Issues: the selected fuse. Activity:
   the seismograph. Setup: the current unfinished step.
2. **One owner per number.** A value is printed once per view. §4 names the owner of each. Agent-written reason text
   and an input's current value are exempt.
3. **One glowing button per view.** All others are plain.
4. **The gate never moves.** It stands at **78%** of the fuse field on every surface, size and row.
5. **Colour has one meaning.** Ember = spent. Blue hatch = reserved. Red = past the gate or refused. Green = open or
   approved. Amber = at risk. Never decorative.
6. **State is never colour alone.** It also has a word and a shape (grille up or down).
7. **Technical labels only on figures**: mono, 12px, sentence case. No uppercase eyebrows above headings.
   The only uppercase is the stamp and the source tag.
8. **No boxes on the bench.** Space and hairlines. The stage is the only filled container.
9. **No invented quantities.** If the ledger cannot support it, it is not drawn.

---

## 2. Tokens (`static/shared/theme.css`)

### 2.1 Fix the mechanism first

The `html[data-color-mode]` blocks currently repeat every hex, which would stop a dark stage from working in light Jira.
Reduce both blocks to **`color-scheme` only**. Tokens stay as `light-dark()` pairs on `:root`. Unregistered custom
properties resolve `light-dark()` where they are used, so `.stage { color-scheme: dark }` flips every token inside it.

- Do not register these colour tokens with `@property`; that would resolve them at the root and break the flip.
- `.stage` must also set `color: var(--text)` and `background: var(--stage)`, because inherited `color` is already computed.
- Keep the `@supports not` block: dark values everywhere. It is a sound fallback.
- The landing keeps an inline copy of the dark column, since it must run from `file://`.

### 2.2 Colour

| Token | Light bench | Dark bench / stage | Use |
|---|---|---|---|
| `--ground` | `#FFFFFF` | `#151517` | Page |
| `--stage` | `#0B0B0C` | `#0B0B0C` | Chamber, constant |
| `--surface` | `#F6F7F8` | `#1C1C1F` | Hover, code, inputs |
| `--raised` | `#EDEEF0` | `#26262A` | Selected, plain button |
| `--hair` | `#DFE1E5` | `#2C2C31` | Dividers |
| `--hair-strong` | `#8C8D96` | `#5E5F68` | Input borders, rulers |
| `--text` | `#101012` | `#F4F4F5` | Ink. Neutral black, not navy |
| `--muted` | `#4A4B53` | `#A9AAB2` | Secondary text |
| `--ember` | `#B84300` | `#F96808` | Ember as text or icon |
| `--ember-fill` | `#F96808` | `#F96808` | Spent fill, primary button |
| `--ember-deep` | `#C9500A` | `#8F3A08` | Cold end of the burn |
| `--ember-hot` | `#FFB37A` | `#FFB37A` | Ember core only |
| `--on-ember` | `#160B02` | `#160B02` | Button text |
| `--bad` | `#C4271B` | `#FF5A4F` | Past the gate |
| `--ok` | `#1A6B45` | `#4FE08B` | Gate open, approved |
| `--warn` | `#7A5200` | `#FFC043` | At risk |
| `--info` | `#0B5CD6` | `#7AB8FF` | Reserved, links, focus |
| `--casing` | `#6B6C75` | `#85868F` | Fuse outline |
| `--steel` | `#4A4B53` | `#A9AAB2` | Gate posts |
| `--slip` / `--slip-ink` | `#F6F7F8` / `#101012` | same | Printed receipt, cool white |

Add `--slip-ok: #1A6B45` for the stamp. Delete `--ash`, `--cord`, `--twist`, `--slot`, `--rail-bg`, `--shade-a`,
`--shade-b` after their users are gone. The key contrast ratios here were estimated by hand; §9 makes measuring them a gate.

### 2.3 Type, space, shape

- Fonts: existing system sans and mono stacks. Weights 400 and 600.
- Scale: 12, 14, 16, 20, 28, 44, 72. **72 is landing only.** Line height 1.05 at 44 and up, 1.2 at 20 to 28, 1.5 for text.
- Tracking: `-.035em` at 44 and up, `-.02em` at 28, 0 below. Tabular figures for all amounts.
- Space: 4, 8, 12, 16, 24, 32, 48, 72, 112 (landing sections).
- Radius: stage 12, control 8, code 8, slip 0. No other values.
- Shadow: only the primary glow, `0 0 28px rgb(249 104 8 / .38)`.
- Bracket corners: 16px arms, 1.5px, `--steel`, inset 12px. **Stage only.**
- Coal texture: stage only, under an 88% `--stage` scrim, `cover`, never tiled.

### 2.4 Motion

| Token | Value | Use |
|---|---|---|
| `--t-press` | 80ms | Button dip |
| `--t-fast` | 160ms | Hover, label swap |
| `--t-move` | 280ms | Tab ink, disclosure, row exit |
| `--t-gate` | 520ms | Grille |
| `--t-burn` | 900ms | Ember travel |
| `--t-print` | 1100ms | Receipt |
| `--ease` | `cubic-bezier(.16,1,.3,1)` | Arrivals |
| `--ease-io` | `cubic-bezier(.65,0,.35,1)` | Travel, draw |
| `--ease-drop` | `cubic-bezier(.5,0,.9,.4)` | Grille falling |

Animate transform and opacity only; SVG `transform` attributes and stroke offset are allowed. Everything settles within
1400ms. The only idle motion is the focal ember's halo: 2.4s, scale 1 to 1.18, paused when the tab is hidden.
Reduced motion shows the final state immediately, including on the receipt.

---

## 3. The components

### 3.1 Fuse, redrawn so it reads at row size

The current drawing fails because spent, reserved and remaining are all thin grey line work. The new rule is
**spent is solid, reserved is hatched, remaining is hollow**.

| Part | Drawing |
|---|---|
| Spent | Solid bar filling the casing, `--ember-deep` at 0 to `--ember-fill` at the tip |
| Remaining | Hollow 1.5px `--casing` outline. Braid strands inside at 35% opacity, `lg` and `focal` only |
| Reserved | From the ember tip: 1.5px `--info` outline, 45° hatch, 5px pitch, 2px stroke, closing bracket at its end |
| Past the gate | Solid `--bad`, same height, from the gate to the ember. No dashes |
| Ember | Hot core, fill, halo. Turns red only after physically passing the gate |
| Gate | Two posts and a lintel. Grille down and red when over; up with green teeth otherwise |

| Size | Total height | Bar | Gate width | Ember radius | Extras | Used in |
|---|---:|---:|---:|---:|---|---|
| `focal` | 148 | 28 | 28 | 13 | braid, 4 sparks, halo | Overview focal lane, landing |
| `lg` | 104 | 22 | 22 | 11 | braid, 4 sparks, halo | Panel, Issues detail |
| `row` | 56 | 14 | 16 | 7 | none | Overview lanes, landing lanes |
| `sm` | 24 | 10 | 10 | 5 | none | Issues list |

**Fixed scale.** 0 to 100% of budget is linear over the first 78% of the field. 100 to 200% is linear over the remaining
22%. Above 200% the bar shows a break mark and the ember parks at the end. This stops one overspent issue from
shrinking every other row. Because the two zones differ, the ruler must label **0, 50, 80, 100, 200**
so the compression is visible; where space is short, 80 becomes an unlabelled notch. The exact percentage is always printed beside the fuse.

Reserved hatch may cross the gate line when spent plus reserved exceeds budget; that is the at-risk picture. It is
hatched blue past the gate, never red, and the grille stays up.

**Labels replace the legend.** On `lg` and `focal`, words sit under their own segment: "spent", "reserved", "left".
A label is dropped if its segment is narrower than the word plus 8px; the `aria-label` always carries all the values.
Remove `FuseLegend` everywhere.

Edge states: zero spend = hollow fuse, no ember. Zero budget with spend = full red bar and "No budget".
No budget and no spend = hollow fuse and "No budget set". Loading = hollow casing plus gate posts, no digits.

### 3.2 Wall

A stack of lanes with zero vertical gap. Each lane draws its gate posts at **full lane height**, so stacked lanes form one
unbroken wall with a separate grille per issue. It is one grid, shared by ruler and lanes:

- 900px and up: `label 232 | field 1fr | value 136`, gap 24.
- Under 900px: label and value on one line, field full width beneath.

Lane separators are 1px `--hair` and stop at the wall. Lane hover brightens its casing and key; it does not tint the row.
Clicking a lane opens that issue in the Issues tab. Jira links live in the issue detail.

**Focal lane rule**, deterministic: the issue with the oldest pending request; otherwise the highest percentage used.

### 3.3 Decision dock and receipt

One component with four states, docked to the bottom of the stage under a hairline.

| State | Content |
|---|---|
| Waiting | Amount at 28px, who and when, reason (2 lines, then "Read all"), **Approve +$X**, "Approve part", "Reject" |
| Working | Pressed button reads "Approving"; the others are disabled. No spinner, no layout shift |
| Refused | Backend reason verbatim in `--bad` with the controls restored. One 4px shake, 240ms |
| Approved | Dock is replaced by the printed receipt, then collapses to one resolved line on dismiss or tab change |

"Approve part" expands an amount field in place. It never competes with the main button. If several requests wait, show the
oldest plus a text link "2 more waiting" to Issues. With no request, the dock is absent and the stage gets shorter.

**The receipt** is the only bright object in the product and it exists only after a successful resolver answer.
Cool white, 320px, mono 12px, torn lower edge with 40 teeth of 4px, printed from a slot in the stage floor.
Rows come only from the response: issue, asked by, increase, new budget, spent, remaining, approved at.
Stamp: `APPROVED`, or `PART APPROVED` when `partial`; 2px double border, mono 600 14px, rotated -6°, `--slip-ok`.
No barcode: it would look like data and carry none.

### 3.4 The signature moment

Approving is the one sequence people should remember. It starts when the resolver returns `ok`, never before.

| Time | Event |
|---:|---|
| 0ms | Button dips; dock text fades over 160ms |
| 80 to 980ms | Budget grows, so the ember **travels back** from past the gate to its new true position |
| 380ms (approx.) | Ember crosses the gate and turns from red to orange |
| 420 to 940ms | Grille lifts, teeth turn green |
| 300 to 1400ms | Receipt prints in 8 mechanical steps |
| 1080 to 1400ms | Stamp lands: scale 1.6 to 1, opacity 0 to 1 |

If the issue is still over budget after a partial approval, the ember stops past the gate, the grille stays shut and the
receipt still prints. The picture must follow the new ledger, not the happy path.

First load: casing draws 0 to 280ms, burn travels 120 to 1020ms, then the grille drops in 180ms with `--ease-drop` if over.
Lanes stagger 40ms, 160ms maximum. On a poll, only changed values move. Nothing replays when changing tabs.

### 3.5 Seismograph (new: `static/shared/Seismo.jsx`)

Replaces the weak all-issue curve on Overview and leads the Activity tab.

- One vertical bar per recorded spend event, oldest to newest. Height is that request's cost, from zero.
- Even spacing by **order**, captioned "one bar per request, in order". It does not imply a time scale.
- Bars 3px wide, 3px gap, at most 120 most recent; fewer if the width is smaller. State "latest N of M" when cut.
- Orange normally; red when that issue had already crossed its budget. Use `overBudgetAt` when present. Otherwise
  use a running total only if the visible events sum to `spentUsd`. If neither holds, leave the bar orange.
- Small hairline markers above the baseline for reserve, ask, approve, reject and budget events.
- The most expensive bar has a direct label with its cost and issue. No y axis, no legend.
- Hover, tap or arrow keys select a request and show cost, tokens, model, issue and time in a fixed caption line.
- Fewer than 2 spend events: "One request recorded so far", with no chart.

Cumulative `BurnCurve` stays in the panel and Issues detail, where it has a real budget line. There its line is 2px,
the budget line is labelled at its right end, and the crossing is marked. Its end amount is hidden, as the fuse owns it.

### 3.6 Small parts

- **Source tag** on the stage, top right: `LIVE` with time on Forge, `RECORDED` in the harness, `SAMPLE` on the landing,
  `STALE` with last good time after a failed refresh. One tag per figure, not one per number.
- **Tab ink**: a 2px ember line that slides under the active tab, 280ms.
- **Empty figure**: unlit fuse and raised gate, hairline, 200px. One sentence and one action.
- **Verdict words**: keep `Within budget`, `At risk`, `Over budget` exactly.
- **Isometric gate**: landing hero and Setup only. Never next to a flat fuse in the same figure.

---

## 4. Dashboard

### 4.1 Shell

Delete the 208px rail. Use a 56px top bar: logo and name, four tabs, status at right. Tab names remain exactly
`Overview`, `Issues`, `Activity`, `Setup`. Content is at most 1200px wide with 32px gutters. Under 900px, tabs move to a
second row, text only, 44px tall. Bar background is solid `--ground` with one hairline.

### 4.2 Overview at 1280×800

```
 Burnrate+   Overview  Issues  Activity  Setup                         Updated 20:51
 ┌ stage ─────────────────────────────────────────────────────────────── RECORDED ┐
 │ BURN-1 burned through its gate                                                  │
 │ The agent asked for more. A person decides.                                     │
 │                 0            50          80     100 Done gate          200      │
 │ BURN-1          ████████████████████████████████╫╫██████◉                139%   │
 │ Explain when…   spent                           ╫╫                  $0.0042     │
 │                                                 ╫╫                  of $0.003   │
 │ BURN-2          ██████◉───────────────────────── ║ ║                    20%     │
 │ BURN-3          ████◉─────────────────────────── ║ ║                    13%     │
 │ ─────────────────────────────────────────────────────────────────────────────── │
 │ +$0.05   mcp-agent, 19:11   “reason…”        [Approve +$0.05]  Part  Reject     │
 └─────────────────────────────────────────────────────────────────────────────────┘
   Every request                                        Decisions
   ▂▃▂▅▂▂▇▃▂▂▃▅▂▂▃  one bar per request, in order        latest reservations, approvals
```

Stage height budget: padding 48, heading 76, ruler 28, focal lane 148, four lanes at 56, dock 116 = **640px**. With the
top bar and harness banner, the whole decision fits in the first 800px. Show the focal lane plus at most 4 others; then
"All N issues".

**Heading**, first match wins. 44px, dropping to 28px under 720px:

| Condition | Heading | Second line |
|---|---|---|
| Focal issue over, request waiting | `BURN-1 burned through its gate` | `The agent asked for more. A person decides.` |
| Focal issue over, no request | `BURN-1 burned through its gate` | Gate sentence from `doneGate`, below |
| Request waiting, not over | `BURN-1 is asking for more` | `Spend is still inside the budget.` |
| Focal issue at risk | `BURN-1 is close to its gate` | `Open reservations would take it past budget.` |
| None over | `Every fuse is short of the gate` | `No issue is waiting for a person.` |
| No ledgers | `No fuse is lit` | `Set a budget on an issue, then connect Claude Code.` |

If more than one issue is over, append "and N more" to the heading. If the validator is not attached, show one line in the
dock area: "Done gate not attached yet. An admin must attach the Burnrate validator to Done." Do not say Done is
blocked in that state. The existing "Done is blocked" wording is used only when `doneGate` is `attached`.

**Bench**, 48px below the stage, two columns 7:5:

- Left, "Every request": seismograph, 120px high.
- Right, "Decisions": the latest 5 non-spend events, excluding the pending ask shown in the dock. Empty state is one sentence.

**Number owners on Overview**

| Value | Only place |
|---|---|
| Percentage, spent, budget for the focal issue | Focal lane value column |
| Percentage for other issues | Their lanes. Their amounts live in Issues |
| Requested amount | Dock. The button repeats it on purpose, as the consequence of the click |
| Cost of a single request | Seismograph |

Portfolio totals do not appear on Overview; they move to the Issues header. A project cap appears on Overview only when
`alert80` or `overCap` is true, as one text line at the stage foot, linking to Setup.

### 4.3 Issues

Header: "Issues", then the one total: "$0.0088 spent of $0.033 across 3 issues". Export CSV sits here as a plain button.

- **List**, 320px: grouped "Past the gate", "At risk", "Within budget". Each row has key, title, percentage and an `sm` fuse.
  Selected row uses `--raised` with a 2px ember edge. Percentage appears in the list, so detail does not repeat it.
- **Detail stage**: title, `lg` fuse, gate sentence, and a figure row: Spent, Budget, Reserved, Remaining. The decision dock
  is included when a request is waiting.
- **Detail bench**: the **Passage**, five stops with real timestamps (budget set, reserved, first spend, crossed, approved). A stop
  without an event reads "not yet" or "not in recent events" when history is truncated. Then the burn curve,
  recent events and "Open in Jira".
- Under 1080px the detail opens inline beneath its row, as today.

**Pace** replaces Forecast, in this detail only. Show it only if all are true: `windowDays` ≥ 1, `basedOnEvents` ≥ 10, spend on
at least 2 calendar days, `daysToExhaustion` between 1 and 90, and the issue is not over. Copy: "At the recorded pace, about
12 days left. Projection from 34 requests over 6 days." Otherwise **render nothing**. The current recording lasts under a
minute, so no pace should appear in the first screenshots.

### 4.4 Activity

Heading "Activity" and the filters. Then a stage holding the seismograph at 200px, then the event list on the bench.
Keep consecutive-spend grouping and expandable requests. Filtering updates the count, the list and the bars together.
Remove the circled icons and vertical timeline: use time, glyph, sentence, amount, separated by hairlines.
Add `reject` to `ORDER` and to `Sentence`; it currently falls through to the default case.

### 4.5 Setup

Two columns: steps at left, isometric gate at right (hidden under 900px).

1. **Connect**: one block and one copy action per existing snippet. Missing URLs keep their visible placeholders.
2. **First spend seen**: ticks only from a real spend event.
3. **Gate attached**: ticks only when some ledger reports `doneGate: attached`.

Below: "Project caps", with the existing set-cap control and one stacked bar per capped project. Backend refusals verbatim.
Never tick the secret as configured, because the UI cannot verify it.

### 4.6 Empty, loading, error

- Empty Overview: stage with the unlit fuse, the five steps in one line, and "Connect Claude Code" as primary.
- Loading: real stage at final height with hollow fuses. No shimmering grey bars, no zeroes.
- Failed refresh: keep the last data, tag it `STALE`, and show one retry line above the stage. First-load failure: stage
  with the error text and Retry.

---

## 5. Issue panel

Works from 320 to 420px. The card border goes away: Jira already frames it. Order:

1. **Bench header, 32px**: "AI budget" and the verdict chip. Jira already shows the key, so it is not repeated.
2. **Stage**, 16px padding, bracket corners:
   - `139%` at 44px, with "$0.0042 of $0.003" on the same baseline; it wraps below at 340px and under.
   - `lg` fuse with segment words.
   - Consequence line: 14px, one sentence, from `verdict` and `doneGate`.
   - Decision dock: amount and who, two-line reason, full-width Approve. The panel resolver has **no reject and no partial**, so do not show them.
3. **Bench, always visible**: one line for "Remaining" and "Reserved". Show Reserved only when above zero.
4. **Set budget**: input and Set button.
5. **Disclosures**, closed: "Spend over time", "Recent activity", "Connect Claude Code". Connect opens by itself when there has been no signal.

Approve must end above 760px in the 420×800 view and above 800px in the 390×844 view, with the harness banner present.
After approval the receipt prints in the dock's place and stays through the 20s poll, and the chip reads exactly `Within budget`
when the ledger says so. Preserve `edited`, `slip` and message state across reloads. The held-reservations list moves
beneath the Reserved line.

---

## 6. Landing

Always dark, one file plus `coal.webp`, no dependencies, works from `file://`. Six sections instead of seven, about half the words.
Desktop length at most 5200px at 1280 wide (now 5511px, but mostly text and empty space).

| # | Section | Design |
|---|---|---|
| 1 | **Hero**, 100svh, 680 to 860px | Coal across the full width. Isometric slab enlarged to about 62% of the width, bleeding off the right edge. Copy bottom left. H1 72px: **"The fuse burns. The gate decides."** |
| 2 | **Sample scenario** | The Wall, same geometry as the product: BURN-1 focal, BURN-2 and BURN-3 as rows. One `SAMPLE` tag and one refusal message |
| 3 | **Five steps** | Sticky figure at left, full column height; steps at right, each at least 60vh on desktop. This absorbs "How it works" |
| 4 | **The receipt** | One large printed slip on coal, sample values, stamped. Beside it: "No agent tool can approve." |
| 5 | **Connect Claude Code** | Existing snippet, copy button and admin note |
| 6 | **Status** | Three compact groups in `<details>`: Verified live (open), Tested locally, Pending (open). Existing claims kept word for word |

**Hero copy.** Lede, two sentences: "Burnrate+ puts an AI budget on a Jira issue. When spend passes it, a hook stops Claude
Code before the next tool call and Done is refused until a person approves more." Buttons: `See the demo` and
`Read the code`. Beneath: "Hook stop verified live 2026-12-21. The rovo:mcp OAuth call is still pending." with a link to Status.
The long verification paragraph and the install link move to Status. "Done is refused" depends on the attached validator,
so section 3 states that condition.

**Figure strip** under the hero art, mono 12px: `Fig. 1  Fuse, gate, ticket. Illustration, not to scale.` It carries no numbers.

**Isometric figure changes:** keep the projection and paint order. Make the burnt cord ember-hot near the tip, thicken the gate
bars by about 30%, remove the small rubble and the hatch on the side faces, and raise ticket contrast. One highlight: the ember.
On load, once: heat fades up in 600ms, then the grille drops in 180ms. No parallax, no cursor effect, no scroll hijack.

**Five steps** use the existing sample numbers: $2.00, $0.50 reserved, $2.37, stop, +$1.00. The sticky figure uses its own
dollar scale because the budget changes; label its ruler in dollars. Step 3's text keeps the caveat: "Spend in flight between
telemetry exports can pass the budget before the ledger shows it. This is a checkpoint, not a guarantee."

**Numbers:** each lane shows its percentage and "spent of budget". Remove the three-column definition lists and the totals block.

**Phone, 390px:** H1 44px, art cropped to ember and gate and placed under the buttons, wall lanes stacked, step figure sticky
at 200px. No contained horizontal scroll except the code snippet.

---

## 7. What gets deleted

| Delete | Reason |
|---|---|
| Left rail, translucent backgrounds, coal on light bench | Generic shell and the washed look |
| All navy and Atlassian text tokens | Generic Jira clone |
| `Alert80` box | Restates the lane. The 80 notch and "At risk" carry it |
| Forecast block | Turns a burst under a minute into a daily rate |
| `Insights` section on Overview | Settings on the first screen. Caps move to Setup |
| Overview burn curve and portfolio total | Weak chart, repeated sums |
| "Waiting for a person" column | Merged into the dock |
| "From budget to Done" icon row | Becomes the timestamped Passage in Issues |
| `FuseLegend`, dashed ash, ladder hatch, per-view shared scale | Unreadable at size |
| Panel card border, "Balance" pair, always-open curve and activity | Long, repetitive scroll |
| Landing "How it works", totals, per-row definition lists, hero proof paragraph | Said twice |
| `static/issue-panel/src/App.jsx` | Dead code. **Needs supervisor approval first** |

Do not delete resolvers, `normalizeCaps`, `buildCsv`, `ShimBanner`, or the unused backend functions listed in the audit.

---

## 8. File-by-file work

Check `git status` before each step, since other agents share this tree. Commit only the paths you own.

| Order | File | Change |
|---:|---|---|
| 1 | `static/shared/theme.css` | Tokens from §2, `color-scheme` pins, `.stage`, brackets, tag, buttons, fuse, dock, slip, motion tokens |
| 2 | `static/shared/Fuse.jsx` | Four sizes, piecewise scale, solid/hatched/hollow parts, lane-height gate, segment words. Keep `usedPct` and `pctText`. Replace `scaleFor`, `sharedScale` and `gateLeft` with one position function and a `GATE_AT = 78` constant |
| 3 | `static/shared/Stage.jsx` (new) | Chamber, brackets, source tag, heading slot, dock slot |
| 4 | `static/shared/Slip.jsx` | 40 teeth, stamp, 8-step print, `partial` variant |
| 5 | `static/shared/Seismo.jsx` (new) | §3.5, sharing `spendSeries` from `BurnCurve.jsx` |
| 6 | `static/shared/BurnCurve.jsx` | End labels, 2px line, option to hide the end amount. Keep keyboard reading |
| 7 | `static/shared/lib.jsx` | Export new parts, drop `FuseLegend`. Leave the `fmtUsd` import alone |
| 8 | `static/dashboard/src/Wall.jsx` (new) | Grid, ruler, focal rule, lanes |
| 9 | `static/dashboard/src/Queue.jsx` | Becomes the decision dock. Keep payloads and validation; pass the resolver result up for the receipt |
| 10 | `static/dashboard/src/Overview.jsx` | Stage, wall, dock, two-part bench. Nothing else |
| 11 | `static/dashboard/src/App.jsx` | Top bar, sliding ink, new skeleton, stale tag, Setup. Replace `journey` with a per-issue passage |
| 12 | `static/dashboard/src/Issues.jsx` | Groups, total, detail stage, passage, guarded pace |
| 13 | `static/dashboard/src/Activity.jsx` | Seismograph, flat list, `reject` handling |
| 14 | `static/dashboard/src/Insights.jsx` | Keep caps and CSV. Remove `Alert80` and forecast rendering; add the pace guard as a pure function |
| 15 | `static/dashboard/src/data.jsx` | Focal issue, heading and decisions selectors, all pure |
| 16 | `static/dashboard/src/dash.css` | Rewrite for the new layout; breakpoints 1079, 899, 719 |
| 17 | `static/issue-panel/src/Panel.jsx`, `panel.css` | §5. Keep polling and state behaviour |
| 18 | `static/landing/index.html` | §6. Inline tokens match the dark column |
| 19 | `scripts/screens.mjs` | Additional captures and checks from §9. Existing file names stay, as the README links to one |
| 20 | `docs/VIDEO-SCRIPT.md`, README captions | Hand to the docs owner: the Overview "portfolio budget" line becomes untrue |

`static/replay`, `static/identity`, `docs/design/*.svg`, `manifest.yml` and `src/` are out of scope. The four existing
diagrams (`architecture`, `flow`, `fuse-anatomy`, `receipt`) use the older fuse drawing. Note the mismatch for their owner;
the logo stays unchanged.

**Build in this order:** tokens and fuse, then a size sheet screenshot to approve before anything else. Then Overview, panel,
Issues, Activity and Setup, and landing. If the `row` fuse fails its check, stop there: the rest depends on it.

---

## 9. Acceptance

### 9.1 Captures

Run `npm --prefix static run build:shim`, then `node scripts/screens.mjs`. Keep the existing 16 captures and add:

- Every dashboard tab and panel state in **dark** (`colorScheme: 'dark'`); also stamp `data-color-mode="light"` under a dark OS
  and the reverse, to prove host theme wins.
- Overview at 1024 and 1440 wide; panel at 320 and 360 wide.
- First-viewport crops of Overview, panel-over and landing, beside the full-page files.
- Overview after approval, a partial approval that remains over, a refused approval, and the empty and load-error states.
- Fuse size sheet: every size at 0, 13, 50, 99, 100, 139 and 240%, with and without a reservation, on stage and light bench.
- One reduced-motion capture 100ms after load, which must match the settled frame.

### 9.2 Automatic checks: any failure blocks

- [ ] All present assertions pass: tab names, exact banner, `Approve +`, `Within budget`, `Sample scenario`, landing buttons
- [ ] No page overflow, console error or text under 12px, at every width above
- [ ] Text contrast at least 4.5:1, and 3:1 for text 24px and up and for meaningful graphics, measured from computed colours
- [ ] The gate centre is at 78% of its field, ±1px, in every fuse
- [ ] At most one visible `.primary` per view, and exactly one `.stage` on Overview, panel and Issues
- [ ] Overview contains no "a day", "runs out", "forecast" or "0 days"
- [ ] Each currency value on Overview occurs once, except the request amount on its button and quoted agent text
- [ ] Dock fully inside 1280×800 on Overview; Approve inside the first panel viewport at 420×800 and 390×844
- [ ] No old navy hex in `static/dashboard`, `static/issue-panel`, `static/shared`; no colour literals outside `theme.css`, except the landing
- [ ] No external URL loaded at runtime, no new dependency, no `Local harness` text in the production `dist`
- [ ] `npm test` passes, and both production bundles build

### 9.3 Judged by eye, on the PNGs

- [ ] **Quarter size:** at 320px wide, a stranger can point to the overspent issue in 3 seconds
- [ ] **Row fuse:** in greyscale at 100% zoom, spent, reserved and remaining are still three different things
- [ ] **One wall:** the gate posts form a continuous vertical, with no gaps between lanes
- [ ] **Light Jira:** the stage looks set into the page; the bench is crisp black on white, with no grey haze or cream
- [ ] **Dark Jira:** the stage is still visibly deeper than the page around it
- [ ] **Same product:** landing hero, Overview and panel crops side by side share fuse, gate, black and ember
- [ ] **Swap test:** covering the name still leaves something no other cost dashboard has
- [ ] **Approval, recorded at 60fps:** ember returns, colour turns at the gate, grille lifts, receipt prints, stamp lands. No jump, all within 1.4s

Mobile Overview should fall from about 2790 CSS px to **1700 or less**, with heading, focal fuse and Approve inside
the first 844px. On mobile the dock moves directly beneath the focal lane, ahead of the other lanes.

### 9.4 After deploy

A harness PASS does not prove Forge works. On the real site, check the dashboard and panel in light and dark Jira, one real
approval, iframe height after the receipt prints, and that the tag says `LIVE`. Report anything not checked as not checked.

---

## 10. Risks

| Risk | Answer |
|---|---|
| `light-dark()` does not flip inside `.stage` in some browser | Prove it in step 1 with the size sheet. Fallback: declare the dark values explicitly on `.stage` |
| The two-part scale is mistaken for a linear one | Ruler labels are mandatory, and the printed percentage is always beside the fuse |
| Two dark areas compete in Issues or Activity | One stage per view, enforced by the check |
| Receipt outshines the ember | Intended, but only after approval. A waiting request is never drawn on white |
| Forge iframe clips the growing panel | Receipt takes the dock's place and reserves its final height before printing |
| Other agents overwrite shared files | Commit after each step and re-check markers on disk |

**Cut order if time runs short:** Passage, then Setup isometric, then landing receipt section, then Seismo markers.
**Never cut:** the readable row fuse, the continuous wall, the approval sequence, or both themes.
