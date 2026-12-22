# Public repo prep — Burnrate (audit only, NOT flipped)

> Snapshot note: this audit predates the `rovo:mcp` OAuth live proof
> (2026-12-21T22:28Z, `.build/ROVO-OAUTH-LIVE.md`); its "pending" lines
> describe the state at audit time, not current state.

Audit date: 2026-12-21 (EET, late evening). Repo: `mohamedwael201193/burnrate`.
Snapshot audited: local `HEAD` `42cad50` ("docs: truth pass - hook setup, unreserved
flag, 80 tests, replay scenario"), 96 tracked files, 20 commits on `main`, no tags,
no other branches. GitHub read-only check at audit time: visibility `PRIVATE`,
default branch `main`, description set, license detected as MIT.

**Nothing was flipped, committed, or pushed by this audit.** The working tree was
dirty and changing during the audit (other agents editing `static/**`, untracked
`.build/**` notes and `docs/DASHBOARD-LIVE-PROOF.md`); local `main` also showed
"ahead 1" of a possibly stale `origin/main`. Re-verify the exact commit to publish
immediately before any flip (checklist item 1).

Secret handling in this file: names and locations only, never values. The signed
install link is referred to, never reproduced.

## Verdict

**Conditionally ready.** No credential values were found in the tracked tree or in
git history (method and limits below). Two owner decisions block a clean flip:

1. **Signed install link is in the repo** (README, JUDGES, landing page, and
   history). Flipping makes it world-readable. Decide: keep it public on purpose
   for judges, or invalidate/regenerate it. Deleting it from HEAD alone does
   **not** remove it from history.
2. **Internal `.build/` notes are tracked** (runbook, progress, verified-facts,
   UI notes, screenshots). No secret values in them, but they expose internal
   process, site name, and env-var names. Decide: keep as judge evidence, or
   scrub (history rewrite) before flipping.

Everything else is small, fixable checklist work (`.gitignore` gaps, community
files, one README/JUDGES wording mismatch).

## 1. Secret scan — tree and history

Method: pattern scan (names/counts only, values never printed) over (a) all 96
tracked files at `HEAD` and (b) all 158 unique text blobs reachable from all refs
in history (every version of every file ever committed; 97 distinct paths ever
tracked — the one path no longer at HEAD is `src/frontend/index.jsx`).

| Pattern class | HEAD tree | History (all versions) | Assessment |
|---|---|---|---|
| Private-key blocks (`BEGIN ... PRIVATE KEY`) | 0 | 0 | clean |
| AWS access key IDs | 0 | 0 | clean |
| GitHub token prefixes (`ghp_…`, `github_pat_…`, etc.) | 0 | 0 | clean |
| `sk-…` API-key style | 0 | 0 | clean |
| Slack token prefixes | 0 | 0 | clean |
| JWT-shaped strings | 0 | 0 | clean |
| `Bearer <value>` | 1 hit, `.build/LIVE-PROOF.md` | same 1 | **false positive**: it is the `WWW-Authenticate: Bearer realm="https://mcp.atlassian.com/.well-known/oauth-protected-resource/forge/<app-id>"` challenge header quoted as evidence. No token. |
| Signed install link (`developer.atlassian.com/console/install/<app-id>?signature=…`) | 3 files: `README.md:90`, `JUDGES.md:9`, `static/landing/index.html` | 10 occurrences across versions of those 3 files | **real exposure — see §2** |
| Webtrigger URLs | 5 hits: `.build/KILLGATE.md`, `.build/VERIFIED.md`, `test/resolvers.test.js` (×3) | 6 | placeholders / documented URL *format* example and test fixtures, not live installation URLs. The live ingest/MCP webtrigger URLs are not in the repo (README/JUDGES say they are shared with judges outside the repo / shown in the Setup tab). |
| Secret-named assignments (`*SECRET*`, `*TOKEN*`, `*PASSWORD*`, `*API_KEY*` …) | 72 hits in 24 files | 183 hits in 65 file-versions | all inspected classes are env-var **names**, placeholders (`REPLACE_ME_…` in `.claude/settings.example.json`, `<random value>`, `"$SECRET"` shell references in `.build/KILLGATE.md`), or code identifiers. No assigned credential values found. |
| `BURNRATE_SECRET` (name) | 45 hits, 17 files | 137 | name only; value lives in a Forge encrypted variable per README "Data and security". |
| `local-harness-secret` (literal) | 5 hits: `JUDGES.md`, `scripts/local-harness.mjs`, `scripts/record-local.mjs` | 12 | intentional, documented default for the **local-only** dev harness (`127.0.0.1:4747`). Not a live credential. Keep, but it must never be reused as the Forge `BURNRATE_SECRET` value. |
| Email addresses in text files | 0 in text (binary false positives in PNG/WebP bytes) | 0 | clean in file contents. **Commit metadata is different:** history has 2 author identities (owner name + GitHub login); their commit email addresses become public on flip. Owner to confirm that is acceptable (it is normal for a public repo). |
| Site name `burnrate.atlassian.net` | 18 hits, 7 files | 61 | intentional, documented live site. Public flip confirms it; no credential attached. |
| Forge app ID (UUID in `manifest.yml` `app.id`) | 10 hits, 5 files | 32 | not a secret; it is required for the `rovo:mcp` URL and install link. Public by design. |

Fixtures/evidence: `test/fixtures/otlp-real-*.json` (4 files) and
`docs/evidence/local-recording.json` contain no owner name, no home paths, no
email, no site name — consistent with the README claim that account/email
telemetry attributes are redacted and not read. Session/request IDs in fixtures
are Claude Code telemetry IDs from short test sessions; low sensitivity, but they
do become public.

Limits of this scan (state them, do not overclaim): pattern-based, not an entropy
scanner (no gitleaks/trufflehog run); binary files (16 tracked PNG screenshots,
2 WebP) were not OCR'd — screenshots are of the local harness / landing page per
README, but a human should eyeball them once before flipping; untracked working
-tree files were **not** scanned as publishable content (see §3 — several must
never be added).

## 2. Install-link exposure note (owner decision, blocking)

- The signed Forge install link (app ID + `signature=` parameter; value not
  reproduced here) is committed in `README.md:90`, `JUDGES.md:9`, and
  `static/landing/index.html`, and exists in earlier versions of those files
  (10 occurrences in history). README/JUDGES both say: generated once
  2026-12-21, do not regenerate because regenerating invalidates it.
- What public exposure means: anyone who can read the repo can use the link to
  install this app (development environment build, per JUDGES) onto a Jira site
  **they** administer. It does not by itself give access to
  `burnrate.atlassian.net`, to the `BURNRATE_SECRET` value, or to any ledger.
  The risks are uncontrolled installs of a dev build under the owner's app
  identity, support/abuse surface, and loss of control over who runs it.
- Options, pick one **before** flipping:
  - **A. Keep public on purpose** (judges can install without asking). Accept
    the above; note the decision in README. This matches how README/JUDGES
    currently present it.
  - **B. Invalidate after judging**: regenerate the install link in the
    Atlassian developer console (invalidates the committed one), update
    README/JUDGES/landing in the same commit, and only then flip — or flip
    first and regenerate immediately after, accepting a short window. History
    still contains the old, now-invalid signature, which is then harmless.
  - **C. Scrub history** (filter-repo) to remove the link everywhere, then
    flip. Heaviest option; rewrites all commit hashes; only worth it combined
    with scrubbing `.build/` (§4).
- Not an option: deleting the link from HEAD and flipping while the signature
  is still valid — it remains one `git log -p` away for anyone.

## 3. `.gitignore` — gaps found

Current `.gitignore` covers: `node_modules`, `.env*`, `env-*.txt`,
`.build/ref`, `.build/raw*`, `*.log`, `.forge`, `.build/local`,
`static/node_modules`, `static/*/dist`, `static/*/dist-shim`. Verified with
`git check-ignore`: `.env`, `.env.local`, `env-*.txt`, `static/*/dist`,
`node_modules`, `.forge` are ignored.

**Not ignored, and dangerous** (verified `git check-ignore` = NOT-IGNORED):

| Path pattern | Why it matters |
|---|---|
| `.claude/settings.json` | README/JUDGES tell users to copy `.claude/settings.example.json` to exactly this path and put the real `BURNRATE_SECRET` + fallback MCP URL in it. One `git add -A` commits the live secret. **Highest-priority fix.** |
| `.build/forge-home/`, `.build/forge-home2/` (untracked, present now) | Forge CLI home dirs — the kind of place login/session state lives. Must never be added. |
| `.build/*.json` live captures (untracked now: `get-budget-over-live.json`, `hook-deny-live.json`) | Live-response captures; unreviewed for account IDs/URLs. |
| `secrets.json`, `credentials.json`, `*.pem`, `*.key`, `id_rsa*` | Generic credential filenames; none present, but no safety net. |

Recommended additions (owner/builder to apply in a normal commit — not done by
this audit):

```gitignore
.claude/settings.json
.build/forge-home/
.build/forge-home2/
.build/*.json
*.pem
*.key
id_rsa*
credentials*.json
secrets*.json
.DS_Store
coverage/
```

Also decide on the other untracked `.build/*.md` working notes
(`PROMPT*.md`, `DESIGN-SPEC.md`, `UI-AUDIT.md`, verdicts, digests) and
`docs/DASHBOARD-LIVE-PROOF.md`: either commit them deliberately after a
secret/PII read, or ignore `.build/` wholesale going forward. Do not let a
blanket `git add -A` decide.

## 4. Tracked `.build/` internal notes (owner decision)

Tracked today: `.build/KILLGATE.md` (first-live-run runbook; names
`FORGE_EMAIL`, `FORGE_API_TOKEN`, `BURNRATE_SECRET`, `INGEST_URL`, `MCP_URL` —
placeholders only, no values), `.build/VERIFIED.md`, `.build/PROGRESS.md`,
`.build/LIVE-PROOF.md`, `.build/HOOK-DENY-LIVE.md`, `.build/ui-notes.md`, and
16 screenshots under `.build/screens/`. README's file map and "Use of AI tools"
section reference `.build/VERIFIED.md`, `.build/KILLGATE.md`,
`.build/PROGRESS.md` as evidence, so keeping them is consistent with the
judge-facing story. If the owner wants them gone, that is a history rewrite
(option C in §2), not a delete commit. Screenshot payload: largest tracked
files are PNGs (landing-mobile ~2.0 MB, landing-desktop ~1.1 MB); total repo
size is fine for public hosting.

## 5. LICENSE

- `LICENSE` present: MIT, `Copyright (c) 2026 Mohamed Wael`. GitHub already
  detects it as MIT. Good for public flip; no change needed.
- Minor gap: neither `package.json` nor `static/package.json` declares a
  `license` field. Both are `"private": true` (prevents accidental npm
  publish; unrelated to repo visibility — keep it). Adding `"license": "MIT"`
  to the root `package.json` is a one-line nicety, optional.

## 6. README / JUDGES claims vs code

Checked against `src/`, `hooks/`, `manifest.yml`, and a fresh test run.

Consistent (spot-verified in code):

- **80/80 tests**: re-ran `npm test` at audit time — 80 pass, 0 fail. README
  and JUDGES both say 80/80. ✔
- **Five `rovo:mcp` tools, no approve tool**: `manifest.yml` lists
  `get-budget`, `reserve-budget`, `release-budget`, `request-increase`,
  `spend-report`; actions wired in `src/index.js` via `runAction`
  (Browse for reads, Edit Issues for writes, fail-closed). Fallback webtrigger
  uses underscore names (`src/mcp.js`). ✔
- **Reservation expiry 2 hours** (`RESERVATION_TTL_MS` in `src/budget.js`),
  **increase cap $1000/request** (`MAX_INCREASE_USD`), budget cap $10,000. ✔
- **No self-approval** (`approveIncrease` refuses requester == approver);
  **raising a budget needs project admin** (`src/resolvers.js`); panel
  approve/set-budget need Edit Issues. ✔
- **Hook fail-closed by default**, `get-budget`/`spend-report`/`request-increase`/`release-budget` always pass,
  denies at spent ≥ budget (`hooks/burnrate-hook.mjs`). **Validator fail-open**
  on app error (`src/resolvers.js`, manifest description). ✔
- **Scopes minimal, no egress**: `storage:app`, `read:jira-work`,
  `write:jira-work`; no `permissions.external` in `manifest.yml`. ✔
- **Honest pending states**: both files mark the `rovo:mcp` OAuth call and the
  demo-video YouTube upload as pending, JQL as not yet verified live, and
  distinguish sample scenario ($2.00/$2.37/+$1.00) from live amounts
  ($0.001/$0.00449301). No savings/impact figure claimed. MCP bonus claimed
  only via `rovo:mcp`, not the fallback; no Teamwork Graph / Rovo agent claim. ✔

Mismatches / wording to fix before or at flip:

1. **Environment wording**: JUDGES says live on `burnrate.atlassian.net`
   "(development environment)"; README:90 says "**Production** build verified
   installing on fresh demo site `one-atlas-x0t0v.atlassian.net` via Forge
   CLI". If "production" means the Forge production environment, say so and
   align JUDGES; if it means "the real build", reword to avoid implying a
   production-environment deploy that JUDGES contradicts. Also confirm the
   demo-site name is fine to publish (it becomes public either way — it is
   already in README history).
2. **Install-link click-through**: README/JUDGES agree it showed
   "already-installed" and fresh-site install was verified via CLI, not via
   the signed link itself. Keep that distinction; do not upgrade the claim.
3. README "Development" table lists `scripts/screens.mjs` etc. but the file
   map omits `hooks/`, `scripts/seed-sample.mjs`, `scripts/rogue-agent-drill.mjs`,
   `src/transact.js`. Cosmetic; fix opportunistically.
4. Both docs will go stale the moment the `rovo:mcp` OAuth call succeeds
   (see `docs/ROVO-OAUTH-PREP.md`) or the video is uploaded — update the
   "pending" lines in the same commit that flips visibility, so the public
   repo never understates or overstates.

## 7. CI

- `.github/workflows/test.yml` exists: on `push` + `pull_request`,
  `permissions: contents: read`, Node 22, `npm ci`, `npm test`. Least-privilege
  permissions already set — good for public (fork PRs get a read-only token).
- Recent runs on `main` are green (last 4 checked: success, ~38–45 s each).
- Gaps (optional, not blocking): no UI build in CI (`build:ui` unchecked — a
  broken `static/` build would pass CI), no `forge lint`, no CodeQL/secret
  scanning workflow, actions pinned by major tag (`actions/checkout@v4`,
  `actions/setup-node@v4`) rather than SHA. After flipping, enable GitHub's
  built-in secret scanning + push protection in repo settings (free for public
  repos) — that is the real safety net for §3.

## 8. Community / governance files — gaps

Missing today (all optional for a hackathon repo, listed so the flip is a
choice, not an oversight):

- `SECURITY.md` — recommended if the install link stays public: where to
  report a vulnerability privately (GitHub private vulnerability reporting can
  be enabled in settings after flip), and a line that the shared-secret
  fallback endpoint must be treated as a credential.
- `CONTRIBUTING.md` — how to run tests/build UI; note the Jira-only install
  rule and that `rovo:mcp` needs admin enablement.
- `.github/ISSUE_TEMPLATE/` (bug + feature) and
  `.github/pull_request_template.md` — only if issues/PRs will be accepted;
  otherwise disable Issues in settings at flip time to avoid an unmonitored
  inbox.
- `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `CHANGELOG.md`, `CODEOWNERS`,
  `.github/dependabot.yml` — nice-to-have; dependabot for npm is the most
  useful of these.
- Repo settings at flip: description already set; add topics (e.g. `jira`,
  `forge`, `mcp`, `finops`) and homepage if the landing page gets a URL;
  decide Issues/Discussions/Wiki on or off deliberately.

## 9. Flip checklist (owner, after approval)

Do these in order. Items 1–4 are decisions/fixes; item 5 is the flip itself.

- [ ] 1. Freeze and identify the exact commit: `git fetch origin && git log --oneline -3 origin/main` and confirm local/remote agree; confirm the working tree has no uncommitted work that must be in (or out of) the public snapshot. Audit snapshot was `42cad50` with a dirty tree — do not flip on a stale assumption.
- [ ] 2. Install-link decision (§2): keep public / regenerate-and-update / scrub history. If regenerating, do it in the Atlassian developer console and update `README.md`, `JUDGES.md`, `static/landing/index.html` in one commit **before** flipping (or immediately after, accepting the window).
- [ ] 3. `.build/` decision (§4): keep as evidence, or history-scrub. No middle option.
- [ ] 4. Apply `.gitignore` additions (§3), at minimum `.claude/settings.json` and `.build/forge-home*/`; fix README production/development wording (§6.1); refresh pending-status lines if OAuth/video landed; commit and push; confirm CI green on that commit.
- [ ] 5. Eyeball the 16 tracked screenshots once (no OCR was done in this audit) and confirm commit-author emails becoming public is acceptable.
- [ ] 6. **Flip visibility** (owner only, after explicit approval). Exact command:

  ```bash
  gh repo edit mohamedwael201193/burnrate --visibility public --accept-visibility-change-consequences
  ```

  (Equivalent: GitHub → repo Settings → General → Danger Zone → Change
  repository visibility → Make public. There is no undo that re-privatizes
  forks/clones made while public.)
- [ ] 7. Immediately after: verify `gh repo view mohamedwael201193/burnrate --json visibility,isPrivate,url` shows `PUBLIC`; open the repo logged-out/incognito and check README renders, LICENSE detected, install link behaves as decided in step 2.
- [ ] 8. Enable secret scanning + push protection and (optionally) private vulnerability reporting in Settings → Code security; set topics; decide Issues on/off (§8).
- [ ] 9. Re-run the pattern scan in §1 against the flipped HEAD as a sanity check, and record the flip date/commit in README or JUDGES status if judges will read it there.
