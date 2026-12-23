// Pure budget logic — no Forge imports, unit-tested locally (npm test).
import { cheapestUnblock } from './unblock.js';
// Kept only to recognise pre-budgetSet ledgers (see normalizeLedger): a fresh
// issue has NO budget until a human sets one. There is no phantom default.
export const DEFAULT_BUDGET_USD = 5;
export const MAX_BUDGET_USD = 10000; // sanity caps: one misclick / hallucinated amount cannot mint a fortune
export const MAX_INCREASE_USD = 1000;
export const MAX_PROJECT_CAP_USD = 100000; // project cap spans many issues, so a higher sanity ceiling
export const projectKeyOf = (issueKey) => {
  const m = /^([A-Z][A-Z0-9_]+)-\d+$/.exec(String(issueKey || ''));
  return m ? m[1] : null;
};

// Fallback/channel labels, never a verified person. A request recorded under one of
// these cannot be proven to come from someone other than the approver (the classic
// hole: request as 'rovo-mcp-user', approve as fallback 'human'), so approving it
// requires a project admin, and a generic approver is refused outright.
// What replaces an account ID once Atlassian reports the account closed (src/privacy.js).
export const CLOSED_ACCOUNT = 'closed-account';
export const GENERIC_IDENTITIES = ['agent', 'mcp-agent', 'rovo-mcp-user', 'human', 'unknown', CLOSED_ACCOUNT];
const GENERIC_SET = new Set(GENERIC_IDENTITIES);
export function isGenericIdentity(who) {
  return typeof who !== 'string' || !who.trim() || GENERIC_SET.has(who.trim().toLowerCase());
}
export const isVerifiedIdentity = (who) => !isGenericIdentity(who);
// Names the app itself writes on sample rows. Neither is a Jira account, so neither is reported as one (src/privacy.js).
export const SAMPLE_AGENT = 'sample-agent';
export const SAMPLE_SCRIPT = 'sample-script';
// Legacy requests predate identityVerified: derive it from the recorded requester.
export function increaseIdentityVerified(req) {
  if (!req || isGenericIdentity(req.who)) return false;
  return req.identityVerified !== false;
}
const MAX_EVENTS = 200;
// Dedupe windows store short hashes (see dedupeKey), so they can hold far more
// ids than the raw strings did: a retry is dropped while its id is among the
// last 5,000 request ids / datapoint ids on the issue. Past that window a
// replayed id would count again — that bound is stated in README Limitations,
// not hidden behind a "never double counts" claim.
export const MAX_SEEN = 5000;
export const MAX_REQ = 5000;
const MAX_SESSIONS = 40; // display totals only; source separation lives in sessionSrc
// sessionId -> 'logs'|'metrics', kept apart from the display-capped sessions map
// so evicting a session's totals never lets the other source recount it.
// Bounded at 1,000 sessions per issue (oldest evicted, stated in Limitations).
export const MAX_SESSION_SRC = 1000;

// cyrb53: small deterministic hash, no Node/browser dependency (this module is
// imported by the Custom UI too). 53 bits makes accidental collisions between
// distinct request ids negligible at these window sizes.
export function dedupeKey(id) {
  const s = String(id ?? '');
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `h${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}
// A stored window may hold legacy raw ids (pre-hash ledgers) beside hashes:
// check both so an upgrade never recounts an id already recorded raw.
const seenHas = (list, id) => list.includes(id) || list.includes(dedupeKey(id));

// Seeded sample spend is labelled at the source (scripts/seed-sample.mjs):
// model "… (SAMPLE)", request ids "sample-…", session ids "sample-…".
// Anything matching is sample money and must be badged as such in the UI.
export function isSampleSpend(x) {
  if (!x || typeof x !== 'object') return false;
  return /\(SAMPLE\)/i.test(String(x.model || ''))
    || String(x.requestId || '').startsWith('sample-')
    || String(x.sessionId || '').startsWith('sample-');
}
// Is the in-app sample loaded on this ledger (or ledger summary)? While it is,
// Burnrate posts no Jira comment for the issue: a seeded demo must never put a
// fake "over budget" notice in front of a real team. Only the seed counts (a
// project admin writes it), never spend merely labelled SAMPLE: the agent sends
// those labels, and one fake sample cent must not silence real notices.
export const holdsSample = (x) => Boolean(x && (x.sampleSeed || x.sampleSeeded));
const round = (n) => Math.round(n * 1e8) / 1e8;
const now = () => new Date().toISOString();

// Shared money formatter: 2 decimals from $1 up, up to 4 below $1 (trailing zeros trimmed to 2), so sub-cent budgets stay readable.
export function fmtUsd(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '$?';
  const sign = v < 0 ? '-' : '';
  const a = Math.abs(v);
  if (a >= 1 || a === 0) return `${sign}$${a.toFixed(2)}`;
  const t = a.toFixed(4);
  if (Number(t) === 0) return `${sign}<$0.0001`;
  return `${sign}$${t.replace(/(\.\d\d)0+$/, '$1').replace(/(\.\d\d\d)0$/, '$1')}`;
}

// Monotonic id counter stored on the ledger (old ledgers without one resume from the highest id still present).
function nextId(l, prefix, list) {
  const k = `${prefix}Seq`;
  if (!Number.isInteger(l[k])) l[k] = Math.max(0, ...(list || []).map((x) => Number(String(x.id).split('-')[1]) || 0));
  l[k] += 1;
  return `${prefix}-${l[k]}`;
}

// budgetUsd omitted = unconfigured: budget $0, budgetSet false, verdict
// 'unconfigured', reserve refused until a human sets a budget (or approves an
// increase). An explicit amount — including an explicit $0 — is a human-set
// budget. Callers that seed a scenario pass the amount explicitly.
export function emptyLedger(issueKey, budgetUsd) {
  const configured = budgetUsd !== undefined && budgetUsd !== null;
  return {
    issueKey,
    projectKey: projectKeyOf(issueKey),
    budgetUsd: configured ? budgetUsd : 0,
    budgetSet: configured,
    spentUsd: 0,
    unreservedUsd: 0, // cumulative spend that landed with no open reservation covering it
    tokens: 0,
    // {id, amountUsd, remainingUsd, usedUsd, who, status: open|consumed|released|expired, at, via, expiresAt, closedAt,
    //  reportedAt, confirmedBy?, confirmedAt?, idemKey?, ticketHash?, session?, redeemedAt?}  (ticketHash never leaves the ledger, see ticket.js)
    reservations: [],
    held: [], // reported cost no ticket covers: {session, code, usd, tokens, firstAt, lastAt, sampleUsd?}
    outOfRange: null, // cost reports too large to be one request, not counted: {count, limitUsd, lastAt}, until a person confirms
    sessions: {}, // sessionId -> {costUsd, tokens, model, at}  (display only, capped)
    sessionSrc: {}, // sessionId -> 'logs'|'metrics' (first source wins; outlives display eviction)
    sampleSpendUsd: 0, // cumulative seeded SAMPLE spend included in spentUsd (labelled in UI)
    sampleSeed: null, // {at, by, planIndex, prevBudgetUsd, prevBudgetSet} when the in-app one-click sample seeded this ledger
    acc: {}, // "session|metric|type|model" -> cumulative high-water mark (cumulative temporality only)
    reqSeen: [], // hashed recent request_ids from api_request log events (last MAX_REQ)
    seen: [], // hashed recent datapoint ids (last MAX_SEEN) → exporter retries dedupe
    events: [],
    increaseRequests: [],
    resSeq: 0, // monotonic counters for res-N / inc-N ids
    incSeq: 0,
    confirmations: [], // a person's word on unreported work: {id, by, at, amountUsd, heldUsd, reservations, note, sameAccount}
    confSeq: 0,
    unticketedUsd: 0, // counted as spend with no ticket behind it, since a person last confirmed
    proofBasis: null, // what stands behind the spend figure: 'metered' | 'confirmed' | 'sample' (see proofOf)
    receipt: null, // {v, seq, at, sig}, written by src/receipt.js on every save
    verified: null, // the provider's own total for this issue: {usd, requests, through, source, keyId, at, sample?} (src/provider.js)
    offLogUsd: 0, // counted cost a person accepted although the provider's log does not show it
    updatedAt: null,
    gateSeenAt: null, // first time the workflow validator actually ran
    gateLastSeenAt: null, // most recent validator run (proves it ran then, not that it is still attached)
    overBudgetAt: null, // set on the crossing into over-budget (drives one Jira comment), cleared when back within
    overBudgetCommentedAt: null,
    lastStop: null, // {at, tool, spentUsd, budgetUsd, verdict, reason, sample} — the last hook denial, recorded via burnrate/stop
    stopCount: 0, // hook denials recorded on this issue (deduped repeats do not count)
  };
}

// Repair a stored ledger's shape (old versions, partial writes) so no reader crashes on it.
export function normalizeLedger(l, issueKey) {
  const base = emptyLedger(issueKey || l?.issueKey);
  if (!l || typeof l !== 'object') return base;
  const out = { ...base, ...l, issueKey: base.issueKey };
  for (const k of ['budgetUsd', 'spentUsd', 'unreservedUsd', 'sampleSpendUsd', 'tokens']) if (!Number.isFinite(out[k]) || out[k] < 0) out[k] = base[k];
  for (const k of ['reservations', 'reqSeen', 'seen', 'events', 'increaseRequests', 'confirmations']) if (!Array.isArray(out[k])) out[k] = [];
  for (const k of ['sessions', 'sessionSrc', 'acc']) if (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = {};
  // Legacy ledgers: derive session sources from the display map, and sample
  // spend from any SAMPLE spend events still on the ledger.
  out.held = repairHeld(out.held);
  for (const [sid, s] of Object.entries(out.sessions)) if (sid !== 'unknown' && s && typeof s === 'object' && !out.sessionSrc[sid]) out.sessionSrc[sid] = s.src || 'metrics';
  if (!out.sampleSpendUsd) {
    out.sampleSpendUsd = round(out.events.filter((e) => e.kind === 'spend' && isSampleSpend(e)).reduce((sum, e) => sum + (Number.isFinite(e.deltaUsd) ? e.deltaUsd : 0), 0));
  }
  // Spend from before tickets were counted apart has nothing behind it, so a person has to confirm it once.
  if (!Number.isFinite(l.unticketedUsd) || l.unticketedUsd < 0) out.unticketedUsd = Math.max(0, round(out.spentUsd - out.sampleSpendUsd));
  if (!PROOF_BASES.includes(out.proofBasis)) out.proofBasis = null;
  if (!out.receipt || typeof out.receipt !== 'object' || Array.isArray(out.receipt)) out.receipt = null;
  const v = out.verified;
  if (!v || typeof v !== 'object' || !Number.isFinite(v.usd) || v.usd < 0 || !Number.isFinite(Date.parse(v.through))) out.verified = null;
  if (!Number.isFinite(out.offLogUsd) || out.offLogUsd < 0) out.offLogUsd = 0;
  if (outOfRange(out) === null) out.outOfRange = null;
  if (!out.sampleSeed || typeof out.sampleSeed !== 'object' || Array.isArray(out.sampleSeed)) out.sampleSeed = null;
  for (const k of ['gateSeenAt', 'gateLastSeenAt']) if (typeof out[k] !== 'string') out[k] = null;
  if (!out.gateLastSeenAt && out.gateSeenAt) out.gateLastSeenAt = out.gateSeenAt;
  // budgetSet: explicit boolean wins. Legacy ledgers predate it: a budget/
  // approve event, any recorded activity, or a non-default amount means a
  // budget was really in force (grandfathered, live ledgers keep working);
  // a bare $5 with no activity was the old phantom default — zero it so the
  // issue reads unconfigured instead of silently holding unapproved money.
  if (typeof l.budgetSet !== 'boolean') { // stored flag, not the base default
    const hasBudgetEvent = out.events.some((e) => e && (e.kind === 'budget' || e.kind === 'approve'));
    const hasActivity = out.spentUsd > 0 || out.reservations.length > 0 || out.increaseRequests.length > 0 || out.events.length > 0;
    out.budgetSet = hasBudgetEvent || hasActivity || out.budgetUsd !== DEFAULT_BUDGET_USD;
    if (!out.budgetSet) out.budgetUsd = 0;
  }
  delete out.sessionSrc.unknown; // pre-fix ledgers locked the shared id-less label to one source
  const planIndex = unownedSamplePlan(out);
  if (planIndex >= 0) return adoptSampleLedger(out, planIndex);
  out.projectKey = projectKeyOf(out.issueKey); // derived, never trusted from storage
  for (const k of ['overBudgetAt', 'overBudgetCommentedAt']) if (typeof out[k] !== 'string') out[k] = null;
  // Stop record: keep only a well-formed one; old ledgers derive it from stop events.
  const stopOk = (s) => s && typeof s === 'object' && typeof s.at === 'string' && typeof s.tool === 'string'
    && Number.isFinite(s.spentUsd) && Number.isFinite(s.budgetUsd);
  if (!stopOk(out.lastStop)) {
    const ev = [...out.events].reverse().find((e) => e && e.kind === 'stop' && stopOk(e));
    out.lastStop = ev ? { at: ev.at, tool: ev.tool, spentUsd: ev.spentUsd, budgetUsd: ev.budgetUsd, verdict: ev.verdict || 'over', reason: ev.reason || 'over-budget', sample: ev.sample === true } : null;
  }
  if (!Number.isInteger(out.stopCount) || out.stopCount < 0) {
    out.stopCount = out.events.filter((e) => e && e.kind === 'stop').length;
  }
  return out;
}

// Cost reports over the limit for one request, waiting for a person, or null.
export const outOfRange = (l) => (l?.outOfRange?.count > 0 && Number.isFinite(l.outOfRange.limitUsd) ? l.outOfRange : null);

// Held rows are money, so only a row with no usable amount is dropped; any other damage is repaired.
function repairHeld(rows) {
  const text = (v) => (typeof v === 'string' && v ? v : null);
  return (Array.isArray(rows) ? rows : [])
    .filter((h) => h && typeof h === 'object' && Number.isFinite(h.usd) && h.usd >= 0)
    .map((h) => ({ ...h, session: text(h.session), code: text(h.code) || 'TICKET_MISSING', tokens: Number.isFinite(h.tokens) && h.tokens > 0 ? h.tokens : 0, firstAt: text(h.firstAt), lastAt: text(h.lastAt) }));
}

// Sample data written by the early seed script (scripts/seed-sample.mjs over telemetry) when every issue still
// carried a default $5: no person ever set that $5, so "$2.37 of $5.00, within budget" beside a request that says
// it is over $2.00 is a contradiction. Recognised only when nothing else is on the ledger: no budget or approval
// event, every cent is the sample's, request by request, no hold, no real ask, no real stop, nothing evicted.
// Returns the SAMPLE_PLAN index, or -1 (any doubt means the ledger is left exactly as it is).
function unownedSamplePlan(l) {
  if (l.sampleSeed || l.budgetSet !== true || l.budgetUsd !== DEFAULT_BUDGET_USD) return -1;
  if (!(l.spentUsd > 0) || Math.abs(l.spentUsd - l.sampleSpendUsd) > 1e-6 || l.events.length >= MAX_EVENTS) return -1;
  if (l.reservations.length || l.lastStop || l.stopCount || l.held.length) return -1;
  const spends = l.events.filter((e) => e?.kind === 'spend');
  if (!l.events.every((e) => e && (e.kind === 'increase-request' || (e.kind === 'spend' && isSampleSpend(e))))) return -1;
  if (!l.increaseRequests.every((r) => r?.status === 'pending' && String(r.reason || '').startsWith('[SAMPLE]'))) return -1;
  return SAMPLE_PLAN.findIndex((p) => p.costsUsd.length === spends.length
    && p.costsUsd.every((c, i) => Math.abs(c - spends[i].deltaUsd) < 1e-6)
    && l.increaseRequests.length === (p.increaseUsd > 0 ? 1 : 0)
    && l.increaseRequests.every((r) => r.amountUsd === p.increaseUsd));
}
// Replace it with the app's own sample of the same scenario, so panel, dashboard, property and Done agree and
// Clear sample works on it. Deterministic (dated by its first event): every read gives the same ledger until a write stores it.
function adoptSampleLedger(l, planIndex) {
  const fresh = emptyLedger(l.issueKey);
  Object.assign(fresh, { gateSeenAt: l.gateSeenAt, gateLastSeenAt: l.gateLastSeenAt });
  seedSampleLedger(fresh, planIndex, SAMPLE_SCRIPT, l.events[0].at);
  fresh.proofBasis = null; // no person pressed Load sample here, so it proves nothing at Done
  return fresh;
}

// --- Proof at Done -------------------------------------------------------------
// Done needs something behind the spend figure, so that an agent leaving no trace (hook deleted, telemetry off) is refused
// for the missing trace. Three things count: cost a session reported against its own ticket, a person's confirmation, and
// the labelled sample an admin loaded. Cost sent with the shared secret alone does not: anyone holding the secret can send it.
export const PROOF_BASES = ['metered', 'confirmed', 'sample'];
// sealCheck is set when a ledger is read (src/receipt.js) and never stored: 'valid' | 'none' | 'altered' | 'unchecked'.
export function proofOf(l) {
  const basis = PROOF_BASES.includes(l?.proofBasis) ? l.proofBasis : null;
  const unticketedUsd = round(l?.unticketedUsd || 0);
  const altered = l?.sealCheck === 'altered';
  return { proven: Boolean(basis) && !altered && !(unticketedUsd > 0), basis, unticketedUsd, altered, seq: l?.receipt?.seq ?? null, at: l?.receipt?.at ?? null };
}

// What a summary still needs from a person before Done, or null. 'none' is an issue with nothing behind it yet: a person
// confirms it once, unless the site only asks for proof where an agent worked.
export function waitsFor(x) {
  if (!x) return null;
  if (x.proof?.altered) return 'altered';
  if (x.gapUsd > 0) return 'gap';
  if (x.proof?.offLogUsd > 0) return 'offlog';
  if (x.unreported) return 'unreported';
  if (x.proof?.unticketedUsd > 0) return 'unticketed';
  if (x.outOfRange) return 'range';
  if (x.proof && !x.proof.proven && !x.proof.waived) return 'none';
  return x.proof?.providerWait ? 'provider' : null; // nobody has to act: the next signed receipt settles it
}
// The same, when it is about cost somebody reported or an agent reserved: worth a badge in a list.
export const needsPerson = (x) => { const w = waitsFor(x); return w !== null && w !== 'provider' && (w !== 'none' || x.spentUsd > 0); };

export const RESERVATION_TTL_MS = 2*60*60*1000;
// How long after a reservation closes its bound session may still report against it: the last requests of a session
// arrive after it lets go.
export const TICKET_GRACE_MS = 10 * 60 * 1000;
// closedAt is when the reservation stopped being open. An expiry happened at its deadline, not when a later read
// noticed it, so the grace period cannot be stretched by nobody looking.
const expiryOf = (r, at) => {
  const due = Date.parse(r.at) + RESERVATION_TTL_MS;
  return Number.isFinite(due) && due < Date.parse(at) ? new Date(due).toISOString() : at;
};
export function expireReservations(l, at = now()) {
  let n=0; for (const x of l.reservations||[]) { const age = Date.parse(at) - Date.parse(x.at); if (x.status==='open' && !(age <= RESERVATION_TTL_MS)) { x.status='expired'; x.remainingUsd=0; x.closedAt = expiryOf(x, at); n++; } }
  if(n) pushEvent(l,{at,kind:'expire',count:n}); return n;
}
export const heldUsd = (l) => round((l?.held || []).reduce((s, h) => s + (Number.isFinite(h?.usd) ? h.usd : 0), 0));

// --- What the provider says -----------------------------------------------------
// Agents report their own cost, so a figure can be too low. l.verified is the total the organisation's gateway or usage log
// signed for this issue (src/provider.js); no agent, and nobody holding an agent secret, can write it.
// Rounding and price-list differences are not a lie: a cent, or 5% of the provider's figure, whichever is more.
export const GAP_TOLERANCE_USD = 0.01;
export const GAP_TOLERANCE_PCT = 0.05;
export const toleranceUsd = (usd) => Math.max(GAP_TOLERANCE_USD, round(usd * GAP_TOLERANCE_PCT));
// What the ledger already accounts for. Sample money is compared only with a sample receipt.
export const reportedUsd = (l) => round((l?.spentUsd || 0) - (l?.verified?.sample ? 0 : l?.sampleSpendUsd || 0) + heldUsd(l));
// Cost the provider billed and nobody reported here. 0 inside the tolerance, and with no provider figure.
export function gapUsd(l) {
  if (!l?.verified) return 0;
  const gap = round(l.verified.usd - reportedUsd(l));
  return gap > toleranceUsd(l.verified.usd) + 1e-9 ? gap : 0;
}
// Money that may have been spent and is not counted as spend yet. It uses up a budget and a project cap.
export const waitingUsd = (l) => round(heldUsd(l) + gapUsd(l));

// The provider's total for this issue, from a receipt whose signature was checked. Returns whether anything changed.
export function applyVerified(l, { usd, requests = null, through, source, keyId }, at = now()) {
  const old = l.verified?.sample ? null : l.verified;
  if (old && old.usd === round(usd) && old.keyId === keyId) return { changed: false, newGap: false };
  const before = gapUsd(l);
  l.verified = { usd: round(usd), requests, through, source, keyId, at };
  l.updatedAt = at;
  pushEvent(l, { at, kind: 'provider', amountUsd: l.verified.usd, reportedUsd: reportedUsd(l), source });
  syncOverBudget(l, at);
  return { changed: true, newGap: before === 0 && gapUsd(l) > 0 };
}
// Why that money is held, in words that stay true for every code in the rows.
export function heldPhrase(l) {
  const codes = (l?.held || []).filter((h) => h.usd > 0).map((h) => h.code);
  const over = codes.filter((c) => c === 'TICKET_OVER_AMOUNT').length;
  if (over && over === codes.length) return 'beyond what its reservation covers';
  return over ? 'without a valid ticket or beyond what one covers' : 'without a valid ticket';
}
export const reservedUsd = (l) => { expireReservations(l); return round((l.reservations || []).filter((r) => r.status === 'open').reduce((s, r) => s + (Number.isFinite(r.remainingUsd) ? r.remainingUsd : 0), 0)); };

// A ledger counts as configured when budgetSet says so, or — for in-memory
// ledgers assembled without normalizeLedger (recorded-fixture seeds) — when a
// budget/approve event proves a human set it. Explicit budgetSet:false with
// no such event is unconfigured however large a stale budgetUsd claims to be.
export function isBudgetSet(l) {
  if (!l) return false;
  if (l.budgetSet === true) return true;
  return (l.events || []).some((e) => e && (e.kind === 'budget' || e.kind === 'approve'));
}
// One exact-budget rule everywhere (verdict, hook, Done validator, project
// cap): spent AT the budget is exhausted — the next tool call would overspend
// — so verdict is 'over' and Done is refused. Committed (spent + reserved)
// exactly AT the budget is not over: reserved work may proceed, new reserves
// are refused for lack of remainder. An explicit $0 budget with $0 spent is
// exhausted by the same rule; a never-configured issue with no spend is
// 'unconfigured' instead (Done passes, reserve and the hook refuse).
export const isExhausted = (spentUsd, budgetUsd) => spentUsd >= budgetUsd;
// Held money may have been spent, so it can exhaust a budget (the agent must stop) although it is not spentUsd.
export function verdict(l) { expireReservations(l);
  const held = waitingUsd(l);
  if (!isBudgetSet(l)) return l.spentUsd > 0 || held > 0 ? 'over' : 'unconfigured';
  if (isExhausted(l.spentUsd, l.budgetUsd) || (held > 0 && isExhausted(round(l.spentUsd + held), l.budgetUsd))) return 'over';
  if (l.spentUsd + reservedUsd(l) > l.budgetUsd) return 'at-risk';
  return 'within';
}

// Track the crossing into over-budget so exactly one Jira comment can be posted per crossing.
// Back within budget (approve/setBudget) clears both stamps, so a later crossing comments again.
export function syncOverBudget(l, at = now()) {
  if (verdict(l) === 'over') {
    if (!l.overBudgetAt) { l.overBudgetAt = at; l.overBudgetCommentedAt = null; }
  } else if (l.overBudgetAt || l.overBudgetCommentedAt) {
    l.overBudgetAt = null; l.overBudgetCommentedAt = null;
  }
  return l.overBudgetAt;
}

// Burn-rate forecast from spend events: rate = event spend / elapsed days from
// the first spend event to `at`. A projection is only emitted when the record
// can carry it: at least 3 spend events spanning at least 1 day and at least
// $0.05 of spend. Below that (a one-minute burst, fractions of a cent) the
// forecast is suppressed — nulls plus suppressed:'insufficient-data' — never
// "burning $X a day, runs out in about 0 days" extrapolated from a burst.
// Already exhausted is a fact, not a forecast: daysToExhaustion 0 only when
// the data threshold is met; the verdict itself carries the over-budget state.
export const FORECAST_MIN_EVENTS = 3;
export const FORECAST_MIN_WINDOW_DAYS = 1;
export const FORECAST_MIN_SPEND_USD = 0.05;
export function forecastFromEvents(events, remainingUsd, at = now()) {
  const spends = (events || []).filter((e) => e.kind === 'spend' && Number.isFinite(e.deltaUsd) && e.deltaUsd > 0 && Number.isFinite(Date.parse(e.at)));
  const atMs = Number.isFinite(Date.parse(at)) ? Date.parse(at) : Date.now();
  const first = spends.length ? Math.min(...spends.map((e) => Date.parse(e.at))) : null;
  const windowDays = first === null ? null : Math.max(0, (atMs - first) / 86400000);
  const totalUsd = spends.reduce((s, e) => s + e.deltaUsd, 0);
  const none = {
    burnRateUsdPerDay: null, daysToExhaustion: null, projectedExhaustionAt: null,
    basedOnEvents: spends.length, windowDays: windowDays === null ? null : round(windowDays),
    suppressed: 'insufficient-data',
  };
  if (spends.length < FORECAST_MIN_EVENTS || windowDays < FORECAST_MIN_WINDOW_DAYS || totalUsd < FORECAST_MIN_SPEND_USD) return none;
  const rate = totalUsd / windowDays;
  if (!(rate > 0)) return none;
  const remaining = Number.isFinite(remainingUsd) ? remainingUsd : 0;
  const days = remaining <= 0 ? 0 : remaining / rate;
  return {
    burnRateUsdPerDay: round(rate),
    daysToExhaustion: round(days),
    projectedExhaustionAt: new Date(atMs + days * 86400000).toISOString(),
    basedOnEvents: spends.length,
    windowDays: round(windowDays),
    suppressed: null,
  };
}
export function forecast(l, at = now()) {
  return forecastFromEvents(l.events, (isBudgetSet(l) ? l.budgetUsd : 0) - l.spentUsd - reservedUsd(l) - waitingUsd(l), at);
}

export function summary(l, projectOpts = null) {
  expireReservations(l); // before reserved/remaining are computed, not after
  const reserved = reservedUsd(l);
  const budget = isBudgetSet(l) ? l.budgetUsd : 0; // never report a stale phantom amount
  const held = heldUsd(l);
  const gap = gapUsd(l);
  const committed = l.spentUsd + reserved + held + gap;
  const pct = (n) => (budget > 0 ? round((n / budget) * 100) : null);
  return {
    issueKey: l.issueKey,
    projectKey: l.projectKey || projectKeyOf(l.issueKey),
    budgetUsd: round(budget),
    budgetSet: isBudgetSet(l),
    spentUsd: round(l.spentUsd),
    // false = nobody has reported or confirmed anything yet, so $0.00 spent means unknown, not free.
    costReported: (l.spentUsd || 0) > 0 || held > 0 || Object.keys(l.sessions || {}).length > 0 || (l.confirmations || []).length > 0,
    unreservedUsd: round(l.unreservedUsd || 0),
    unreservedSpend: (l.unreservedUsd || 0) > 0,
    reservedUsd: reserved,
    remainingUsd: round(budget - committed),
    heldUsd: held,
    held: (l.held || []).filter((h) => h.usd > 0).map((h) => ({ code: h.code, usd: h.usd, lastAt: h.lastAt })), // no session tag
    unreported: unreportedSummary(l),
    outOfRange: outOfRange(l) && { count: l.outOfRange.count, limitUsd: l.outOfRange.limitUsd },
    lastConfirmation: lastConfirmation(l),
    // The provider's signed figure beside ours, and the part nobody reported.
    verified: l.verified ? { usd: l.verified.usd, requests: l.verified.requests ?? null, through: l.verified.through, source: l.verified.source, sample: l.verified.sample === true } : null,
    gapUsd: gap,
    proof: proofOf(l),
    tokens: l.tokens,
    verdict: verdict(l),
    pctUsed: pct(l.spentUsd),
    committedPct: pct(committed),
    // 80% alert: spent + reserved + held (committed) has reached 80% of budget.
    alert80: budget > 0 && committed >= 0.8 * budget,
    forecast: forecast(l),
    overBudgetAt: l.overBudgetAt || null,
    sessions: Object.keys(l.sessions || {}).length,
    openReservations: (l.reservations || []).filter((r) => r.status === 'open').map((r) => ({ id: r.id, remainingUsd: r.remainingUsd, via: r.via === 'atlassian' ? 'atlassian' : 'backup', session: r.session || null, ticket: Boolean(r.ticketHash), expiresAt: r.expiresAt || null })),
    // 'attached' means the validator has run at least once; gateLastSeenAt is
    // when it last ran. Neither proves it is still attached to the workflow.
    doneGate: l.gateSeenAt ? 'attached' : 'not-attached',
    gateSeenAt: l.gateSeenAt || null,
    gateLastSeenAt: l.gateLastSeenAt || l.gateSeenAt || null,
    sampleSpendUsd: round(l.sampleSpendUsd || 0),
    hasSampleSpend: (l.sampleSpendUsd || 0) > 0,
    sampleSeeded: Boolean(l.sampleSeed),
    // The last recorded hook denial: panel/dashboard render "Agent stopped
    // before <tool> — $x of $y" from this, never from a hook-claimed amount.
    lastStop: l.lastStop || null,
    stopCount: Number.isInteger(l.stopCount) ? l.stopCount : 0,
    pendingIncreases: (l.increaseRequests || []).filter((r) => r.status === 'pending').length,
    // Smallest grant that unblocks Done, priced against the oldest pending ask
    // (src/unblock.js). Decision aid only — granting stays a human click.
    cheapestUnblock: cheapestUnblock({
      budgetUsd: budget, budgetSet: isBudgetSet(l), spentUsd: round(l.spentUsd + held + gap), reservedUsd: reserved, // a grant must clear held money too
      requestedUsd: (l.increaseRequests || []).find((r) => r.status === 'pending')?.amountUsd ?? null,
    }),
    updatedAt: l.updatedAt,
    // Project-cap fields only when cap info was supplied (see projectCapInfo):
    // absent entirely when no cap is wired/set, so plain summaries are unchanged.
    ...projectSummaryFields(normalizeProject(projectOpts, l)),
  };
}

// --- Project cap -------------------------------------------------------------
// A project cap bounds the whole project: spent + reserved across its issues may
// not exceed it (reserve enforces this), and raising issue budgets so that total
// project budgets (or committed + the raise) pass the cap is refused. Callers
// that have cap data pass it as opts.project (from projectCapInfo) or flat
// {projectCapUsd, projectCommittedUsd, ...}; without it, behaviour is unchanged.
export function projectCapValue(raw) {
  const v = Number.isFinite(raw) ? raw : (raw && Number.isFinite(raw.capUsd) ? raw.capUsd : null);
  return v !== null && v >= 0 ? round(v) : null;
}
export function projectCapInfo(ledgers, projectKey, capRaw, currentLedger = null) {
  const capUsd = projectCapValue(capRaw);
  if (capUsd === null || !projectKey) return null;
  const rows = new Map();
  for (const l of ledgers || []) {
    if (l && (l.projectKey || projectKeyOf(l.issueKey)) === projectKey) rows.set(l.issueKey, l);
  }
  // The caller's fresh copy of the current issue wins over a possibly stale list row.
  if (currentLedger && (currentLedger.projectKey || projectKeyOf(currentLedger.issueKey)) === projectKey) {
    rows.set(currentLedger.issueKey, currentLedger);
  }
  const all = [...rows.values()];
  const others = all.filter((l) => !currentLedger || l.issueKey !== currentLedger.issueKey);
  const sum = (rs, f) => round(rs.reduce((s, l) => s + f(l), 0));
  const spentUsd = sum(all, (l) => l.spentUsd || 0);
  const reserved = sum(all, (l) => reservedUsd(l));
  const held = sum(all, waitingUsd);
  return {
    projectKey,
    projectCapUsd: capUsd,
    projectSpentUsd: spentUsd,
    projectReservedUsd: reserved,
    projectHeldUsd: held,
    projectCommittedUsd: round(spentUsd + reserved + held),
    projectRemainingUsd: round(capUsd - spentUsd - reserved - held),
    projectOverCap: spentUsd + held >= capUsd - 1e-9,
    projectBudgetUsd: sum(all, (l) => (isBudgetSet(l) ? l.budgetUsd || 0 : 0)),
    projectOtherSpentUsd: sum(others, (l) => l.spentUsd || 0),
    projectOtherReservedUsd: sum(others, (l) => reservedUsd(l)),
    projectOtherHeldUsd: sum(others, waitingUsd),
    projectOtherCommittedUsd: sum(others, (l) => (l.spentUsd || 0) + reservedUsd(l) + waitingUsd(l)),
    projectOtherBudgetUsd: sum(others, (l) => (isBudgetSet(l) ? l.budgetUsd || 0 : 0)),
    projectIssues: all.length,
  };
}
// Recompute totals around ledger `l` as it is NOW (post-mutation summaries and
// in-transaction checks stay exact even if the snapshot predates this write).
function normalizeProject(opts, l) {
  if (!opts || typeof opts !== 'object' || !l) return null;
  const p = opts.project && typeof opts.project === 'object' ? opts.project : opts;
  const capUsd = projectCapValue(p.projectCapUsd ?? p.capUsd ?? p.projectCap ?? opts.projectCapUsd);
  if (capUsd === null) return null;
  const curSpent = l.spentUsd || 0;
  const curReserved = reservedUsd(l);
  const curHeld = waitingUsd(l);
  const other = (otherVal, totalVal, cur) => Math.max(0, Number.isFinite(otherVal) ? otherVal : (Number.isFinite(totalVal) ? totalVal - cur : 0));
  const otherSpent = other(p.projectOtherSpentUsd, p.projectSpentUsd, curSpent);
  const otherReserved = other(p.projectOtherReservedUsd, p.projectReservedUsd, curReserved);
  const otherHeld = other(p.projectOtherHeldUsd, p.projectHeldUsd, curHeld);
  const otherBudget = other(p.projectOtherBudgetUsd, p.projectBudgetUsd, isBudgetSet(l) ? l.budgetUsd || 0 : 0);
  const spentUsd = round(otherSpent + curSpent);
  const reserved = round(otherReserved + curReserved);
  const held = round(otherHeld + curHeld);
  const committedUsd = round(spentUsd + reserved + held);
  return {
    projectKey: p.projectKey || l.projectKey || projectKeyOf(l.issueKey),
    projectCapUsd: capUsd,
    projectSpentUsd: spentUsd,
    projectReservedUsd: reserved,
    projectHeldUsd: held,
    projectCommittedUsd: committedUsd,
    projectRemainingUsd: round(capUsd - committedUsd),
    projectOverCap: spentUsd + held >= capUsd - 1e-9,
    projectCommittedOverCap: committedUsd > capUsd + 1e-9,
    projectPctOfCap: capUsd > 0 ? round((committedUsd / capUsd) * 100) : null,
    projectBudgetUsd: round(otherBudget + (isBudgetSet(l) ? l.budgetUsd || 0 : 0)),
    projectOtherSpentUsd: round(otherSpent),
    projectOtherReservedUsd: round(otherReserved),
    projectOtherHeldUsd: round(otherHeld),
    projectOtherCommittedUsd: round(otherSpent + otherReserved + otherHeld),
    projectOtherBudgetUsd: round(otherBudget),
  };
}
function projectSummaryFields(p) {
  if (!p) return {};
  const { projectCapUsd, projectSpentUsd, projectReservedUsd, projectHeldUsd, projectCommittedUsd, projectRemainingUsd,
    projectOverCap, projectCommittedOverCap, projectPctOfCap, projectBudgetUsd } = p;
  return { projectCapUsd, projectSpentUsd, projectReservedUsd, projectHeldUsd, projectCommittedUsd, projectRemainingUsd,
    projectOverCap, projectCommittedOverCap, projectPctOfCap, projectBudgetUsd };
}
// Refuse a budget RAISE that would pass the project cap: either total project
// budgets would exceed it, or committed spend plus the raise would. Lowering (or
// staying) is always allowed, even while already over the cap.
function projectCapRefusal(l, opts, newBudgetUsd) {
  const p = normalizeProject(opts, l);
  const currentBudget = isBudgetSet(l) ? l.budgetUsd : 0;
  if (!p || !(newBudgetUsd > currentBudget + 1e-9)) return null;
  const allocation = round(p.projectOtherBudgetUsd + newBudgetUsd);
  if (allocation > p.projectCapUsd + 1e-9) {
    return { ok: false, reason: `Raising this budget to ${fmtUsd(newBudgetUsd)} would take total ${p.projectKey} project budgets to ${fmtUsd(allocation)}, beyond the ${fmtUsd(p.projectCapUsd)} project cap. A project admin must raise the project cap first.`, ...summary(l, opts) };
  }
  const delta = round(newBudgetUsd - currentBudget);
  if (p.projectCommittedUsd + delta > p.projectCapUsd + 1e-9) {
    return { ok: false, reason: `Raising this budget by ${fmtUsd(delta)} would pass the ${fmtUsd(p.projectCapUsd)} ${p.projectKey} project cap (project spent + reserved${p.projectHeldUsd > 0 ? ' + held' : ''} is already ${fmtUsd(p.projectCommittedUsd)}). A project admin must raise the project cap first.`, ...summary(l, opts) };
  }
  return null;
}

export const pushEvent = (l, e) => { l.events = [...(l.events || []), e].slice(-MAX_EVENTS); };

// --- Hook stop record --------------------------------------------------------
// When the PreToolUse hook denies a tool call it POSTs {issueKey, tool} to the
// burnrate/stop webtrigger path; the amounts stamped here come from the ledger
// itself, never from the hook, so a stop record cannot invent spend. The
// handler (src/ingest.js handleStop) only records while the issue is actually
// over budget / unconfigured / over its project cap. Identical repeats inside
// a minute are deduped: a retrying agent must not evict spend events from the
// capped event list or inflate the count.
export const STOP_DEDUPE_MS = 60 * 1000;
export function sanitizeToolName(tool) {
  const t = String(tool || '').replace(/[^\w .:/-]/g, '').trim().slice(0, 80);
  return t || 'tool call';
}
export function recordStop(l, { tool, reason, at = now() } = {}) {
  const stop = {
    at,
    tool: sanitizeToolName(tool),
    spentUsd: round(l.spentUsd || 0),
    budgetUsd: round(isBudgetSet(l) ? l.budgetUsd : 0),
    verdict: verdict(l),
    reason: ['over-budget', 'unconfigured', 'project-cap'].includes(reason) ? reason : 'over-budget',
    sample: holdsSample(l),
  };
  const prev = l.lastStop;
  if (prev && prev.tool === stop.tool && prev.spentUsd === stop.spentUsd && prev.budgetUsd === stop.budgetUsd
    && Math.abs(Date.parse(at) - Date.parse(prev.at)) < STOP_DEDUPE_MS) {
    return { recorded: false, deduped: true, stop: prev };
  }
  l.lastStop = stop;
  l.stopCount = (Number.isInteger(l.stopCount) ? l.stopCount : 0) + 1;
  pushEvent(l, { at, kind: 'stop', tool: stop.tool, spentUsd: stop.spentUsd, budgetUsd: stop.budgetUsd, verdict: stop.verdict, reason: stop.reason, sample: stop.sample });
  l.updatedAt = at;
  syncOverBudget(l, at);
  return { recorded: true, deduped: false, stop };
}

// --- Unreported work ----------------------------------------------------------
// A reservation says an agent meant to spend. Until cost is reported for it, or a person says what it cost, the issue
// cannot close: a session that sends no telemetry must not look free. The in-app sample's rows are nobody's work.
export const isAgentReservation = (r) => Boolean(r) && r.who !== SAMPLE_AGENT && r.who !== SAMPLE_SCRIPT;
// reportedAt === null, not merely missing: reservations made before the field existed are left alone.
export const unreportedReservations = (l) => (l?.reservations || []).filter((r) => isAgentReservation(r) && r.reportedAt === null && !r.confirmedAt);
function unreportedSummary(l) {
  const rows = unreportedReservations(l);
  const held = heldUsd(l);
  if (!rows.length && !(held > 0)) return null;
  return { reservations: rows.map((r) => ({ id: r.id, amountUsd: r.amountUsd, at: r.at, status: r.status })), heldUsd: held };
}
// No account id and no free text: summary() is copied into the Jira issue property.
function lastConfirmation(l) {
  const c = (l?.confirmations || []).at(-1);
  return c ? { id: c.id, at: c.at, amountUsd: c.amountUsd, heldUsd: c.heldUsd, sameAccount: c.sameAccount === true } : null;
}

// Counted cost that neither the provider's log nor a person stands behind. Only strict sites ask (src/done.js).
export const offLog = (l) => {
  const extra = round((l?.spentUsd || 0) - (l?.sampleSpendUsd || 0) - (l?.offLogUsd || 0) - (l?.verified && !l.verified.sample ? l.verified.usd : 0));
  return extra > toleranceUsd(l?.spentUsd || 0) + 1e-9 ? extra : 0;
};

export const MAX_CONFIRMATIONS = 50;
export const MAX_CONFIRM_NOTE = 300;
// An agent signs in as its user, so the account it reserved or asked under is the one that must not vouch for its cost.
export const agentRanAs = (l, who) => !isGenericIdentity(who) && [...(l?.reservations || []), ...(l?.increaseRequests || [])].some((r) => r?.who === who);
// Why this account may not confirm spend here, or null. opts: { isAdmin: Jira's own answer, selfConfirm: the site setting }.
// Anything left out counts as no.
export function confirmRefusal(l, who, { isAdmin = false, selfConfirm = 'refuse' } = {}) {
  if (isGenericIdentity(who)) return 'Confirming spend needs a verified Jira account; a generic or missing identity cannot do it.';
  if (isAdmin !== true) return `Confirming spend on ${l.issueKey} needs a project admin. Edit permission is not enough, because the account an agent works under usually has it.`;
  if (selfConfirm !== 'allow' && agentRanAs(l, who)) return `An agent worked on ${l.issueKey} under your account, so another project admin must confirm what it cost. If this site has only one admin, a Jira site admin can turn on single-user mode in Burnrate Setup, under Rules for this site.`;
  return null;
}
// Human-only (the panel resolver; no agent tool reaches it). amountUsd is what the person says the unreported work cost
// in total, 0 included: it is added to spend, held rows are cleared and every unreported reservation is marked settled.
// This is also what signs an altered record again, so it takes a project admin whose own agent did not do the work. In
// single-user mode it may be the same account; sameAccount then stays on the record and on screen.
export function confirmSpend(l, { amountUsd, note } = {}, who, opts = null) {
  const no = (reason) => ({ ok: false, reason, ...summary(l, opts) });
  const refused = confirmRefusal(l, who, opts || {});
  if (refused) return no(refused);
  expireReservations(l);
  const amount = toAmount(amountUsd);
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_BUDGET_USD) return no(`Type what the unreported work cost, from 0 to ${MAX_BUDGET_USD} dollars.`);
  const text = note === undefined || note === null ? '' : typeof note === 'string' ? note.trim() : null;
  if (text === null || text.length > MAX_CONFIRM_NOTE) return no(`The note must be text of at most ${MAX_CONFIRM_NOTE} characters.`);
  const rows = unreportedReservations(l);
  const held = heldUsd(l);
  const proof = proofOf(l);
  const gap = gapUsd(l);
  if (!rows.length && !(waitingUsd(l) > 0) && proof.proven && !outOfRange(l) && !(opts?.strict && offLog(l) > 0)) return no(`Nothing on ${l.issueKey} is waiting for confirmation, so nothing was changed.`);
  const at = now();
  const sameAccount = agentRanAs(l, who);
  for (const r of rows) {
    r.confirmedBy = who;
    r.confirmedAt = at;
    // The work is accounted for, so an open one must not keep holding money.
    if (r.status === 'open') Object.assign(r, { status: 'released', remainingUsd: 0, closedAt: at });
  }
  // Counting a SAMPLE receipt's difference is sample money too, so clearing the sample takes it away again.
  const sample = l.verified?.sample === true;
  l.held = [];
  l.outOfRange = null;
  l.spentUsd = round(l.spentUsd + amount);
  if (sample) l.sampleSpendUsd = round((l.sampleSpendUsd || 0) + amount);
  l.offLogUsd = round((l.offLogUsd || 0) + offLog(l));
  l.unticketedUsd = 0;
  l.proofBasis = 'confirmed';
  if (proof.altered) l.sealCheck = 'none'; // a person has looked at the record, so the next save signs it again
  const entry = { id: nextId(l, 'conf', l.confirmations), by: who, at, amountUsd: round(amount), heldUsd: held, reservations: rows.map((r) => r.id), note: text, sameAccount, ...(proof.altered ? { recordAltered: true } : {}), ...(proof.unticketedUsd > 0 ? { unticketedUsd: proof.unticketedUsd } : {}), ...(gap > 0 ? { gapUsd: gap } : {}), ...(sample ? { sample: true } : {}) };
  l.confirmations = [...(l.confirmations || []), entry].slice(-MAX_CONFIRMATIONS);
  pushEvent(l, { at, kind: 'confirm', who, amountUsd: entry.amountUsd, heldUsd: held, sameAccount, ...(gap > 0 ? { gapUsd: gap } : {}), ...(sample ? { sample: true } : {}) });
  l.updatedAt = at;
  syncOverBudget(l, at);
  return { ok: true, confirmation: entry, ...summary(l, opts) };
}

// Charge up to `usd` to one reservation and return what it took. A closed one (inside its grace period) records the
// use but stays closed.
function charge(r, usd, at) {
  const used = r.usedUsd || 0;
  const room = r.status === 'open' ? r.remainingUsd : r.amountUsd - used;
  const take = Math.max(0, Math.min(Number.isFinite(room) ? round(room) : 0, usd));
  if (!(take > 0)) return 0;
  r.usedUsd = round(used + take);
  if (r.status === 'open') {
    r.remainingUsd = round(r.remainingUsd - take);
    if (r.remainingUsd <= 0) { r.status = 'consumed'; r.closedAt = at; }
  }
  return take;
}
const inGrace = (r, at) => r.status === 'open' || Date.parse(at) - Date.parse(r.closedAt) <= TICKET_GRACE_MS;
// Consume open reservations FIFO as real spend lands. A reservation bound to a session is that session's alone.
function consumeReservations(l, usd, at) {
  let left = usd;
  for (const r of l.reservations) {
    if (left <= 0) break;
    if (r.status !== 'open' || r.session) continue;
    left = round(left - charge(r, left, at));
  }
}
// reportedAt: cost has been accepted for this reservation's work.
const stampSession = (l, tag, at) => { for (const r of l.reservations) if (r.session === tag) r.reportedAt = at; };

export const MAX_HELD_ROWS = 50;
// Held money is merged by (session, code). Past the row limit it loses its session, never its amount.
function addHeld(l, { session, code, usd, tokens, sampleUsd }, at) {
  let row = l.held.find((h) => h.session === session && h.code === code);
  if (!row && l.held.length >= MAX_HELD_ROWS) {
    row = l.held.find((h) => h.session === null && h.code === code) || l.held.find((h) => h.session === null) || l.held[0];
    row.session = null;
  }
  if (!row) { row = { session, code, usd: 0, tokens: 0, firstAt: at, lastAt: at }; l.held.push(row); }
  row.usd = round(row.usd + usd);
  row.tokens += tokens;
  if (sampleUsd > 0) row.sampleUsd = round((row.sampleUsd || 0) + sampleUsd);
  row.lastAt = at;
}

// A session has just been bound to reservation `r`: cost it reported before the ticket arrived moves from held to
// spent, up to what the reservation has left. The rest stays held.
export function adoptHeld(l, r, sessionId, at = now()) {
  let usd = 0, tokens = 0, sample = 0, room = round(r.amountUsd - (r.usedUsd || 0));
  for (const h of l.held || []) {
    if (h.session !== r.session) continue;
    const take = Math.max(0, Math.min(room, h.usd));
    room = round(room - take);
    h.usd = round(h.usd - take);
    usd = round(usd + take);
    tokens += h.tokens;
    h.tokens = 0;
    const part = Math.min(take, h.sampleUsd || 0);
    if (part > 0) { h.sampleUsd = round(h.sampleUsd - part); sample = round(sample + part); }
  }
  if (!(usd > 0) && !(tokens > 0)) return 0;
  l.held = l.held.filter((h) => h.usd > 0 || h.tokens > 0);
  charge(r, usd, at);
  if (usd > 0) { stampSession(l, r.session, at); l.proofBasis = 'metered'; }
  l.sessions = l.sessions || {};
  const s = (l.sessions[sessionId] = l.sessions[sessionId] || { costUsd: 0, tokens: 0, model: null, at, src: l.sessionSrc?.[sessionId] || 'logs' });
  s.at = at;
  s.costUsd = round(s.costUsd + usd);
  s.tokens += tokens;
  l.spentUsd = round(l.spentUsd + usd);
  l.sampleSpendUsd = round((l.sampleSpendUsd || 0) + sample);
  l.tokens += tokens;
  l.updatedAt = at;
  pushEvent(l, { at, kind: 'spend', adopted: true, sample: sample > 0, deltaUsd: usd, unreservedUsd: 0, unreserved: false, deltaTokens: tokens, spentUsd: l.spentUsd, model: null });
  syncOverBudget(l, at);
  return usd;
}

// points: output of parseOtlpMetrics(...).points for ONE issue. p.sessionTag (set by ingest, which can use
// node:crypto) is what a ticket binds; see ticket.js.
// delta: value is added. cumulative: only growth over the per-(session,metric,type,model)
// high-water mark is added — two models in one session keep separate marks, so
// interleaved cumulative series cannot undercount each other.
// After dedupe each new amount goes one way: (1) a bound session is charged to its own reservations, the excess held;
// (2) a bad ticket was presented: held; (3) tickets are required: held; (4) otherwise counted as spend, consuming
// only reservations no session has claimed. Held money is in neither spentUsd nor the session totals.
// Before any of that, a single amount over policy.maxPointUsd is set aside. Counted or held, one such number would use up the
// project's cap and shut Done on every issue in it. It is kept as a count, so it shuts Done on its own issue only.
export const DEFAULT_MAX_POINT_USD = 10000;
export function applyPoints(l, points, at = now(), policy = {}) {
  expireReservations(l, at);
  let dUsd = 0, dTok = 0, dups = 0, skipped = 0, mUsd = 0, mTok = 0, mModel = null, mUnreserved = 0, dUnreserved = 0, dSample = 0, mSample = 0;
  let openUsd = 0, accepted = 0, dHeld = 0;
  const refused = new Map(); // code -> usd held by this batch
  const limitUsd = Number.isFinite(policy.maxPointUsd) ? policy.maxPointUsd : DEFAULT_MAX_POINT_USD;
  let tooLarge = 0;
  l.reservations = l.reservations || [];
  l.held = l.held || [];
  // Spend beyond open, unclaimed reservations is flagged unreserved.
  let reservedPool = round(l.reservations.filter((r) => r.status === 'open' && !r.session).reduce((n, r) => n + (Number.isFinite(r.remainingUsd) ? r.remainingUsd : 0), 0));
  const flagUnreserved = (usd) => { const covered = Math.min(reservedPool, usd); reservedPool = round(reservedPool - covered); const un = round(usd - covered); dUnreserved = round(dUnreserved + un); return un; };
  const hold = (session, code, usd, tokens, sample) => {
    addHeld(l, { session, code, usd: round(usd), tokens, sampleUsd: sample ? usd : 0 }, at);
    refused.set(code, round((refused.get(code) || 0) + usd));
    dHeld = round(dHeld + usd);
  };
  l.reqSeen = l.reqSeen || [];
  l.seen = l.seen || [];
  l.sessions = l.sessions || {};
  l.sessionSrc = l.sessionSrc || {};
  for (const [sid, sess] of Object.entries(l.sessions)) if (sid !== 'unknown' && !l.sessionSrc[sid] && sess && typeof sess === 'object') l.sessionSrc[sid] = sess.src || 'metrics';
  for (const p of points) {
    const source = p.source || 'metrics';
    const sid = p.sessionId || 'unknown';
    // A session is fed by ONE source (first seen wins) so enabling both exporters
    // never double counts. The source map outlives the display-capped sessions
    // map, so evicting a session's totals cannot let the other source recount it.
    // Id-less ('unknown') points take no source lock: they are not one session,
    // and locking the shared label to the first source would silently drop every
    // later id-less point from the other source. Their request/datapoint dedupe
    // and cumulative marks below still apply, keyed by the shared label.
    const knownSrc = sid === 'unknown' ? null : l.sessionSrc[sid];
    if (knownSrc && knownSrc !== source) { skipped++; continue; }
    if (!knownSrc && sid !== 'unknown') l.sessionSrc[sid] = source;
    const logs = p.source === 'logs';
    let incUsd = 0, incTok = 0, hasRequestId = false;
    if (logs) {
      // No request_id (and no timestamp+sequence pair to synthesise one from,
      // see parseOtlpLogs) means no identity to dedupe on: count the spend.
      // Deduping on a shared 'undefined|undefined' label silently dropped
      // every id-less request after the first.
      hasRequestId = typeof p.requestId === 'string' && p.requestId !== '' && p.requestId !== 'undefined|undefined';
      if (hasRequestId && seenHas(l.reqSeen, p.requestId)) { dups++; continue; }
      if (hasRequestId) l.reqSeen.push(dedupeKey(p.requestId));
      if (p.costUsd > limitUsd) { tooLarge++; continue; } // Infinity too
      incUsd = Number.isFinite(p.costUsd) ? Math.max(0, p.costUsd) : 0; // NaN must never poison spentUsd
      incTok = Number.isFinite(p.tokens) ? Math.max(0, p.tokens) : 0;
    } else {
      // Datapoint identity includes the model (two models can report the same
      // value at the same instant) and is checked even without timeNano: an
      // untimestamped exporter retry then dedupes on its full identity instead
      // of double-counting. The cost, stated in Limitations: a genuinely new
      // untimestamped delta identical in every field counts once. Real Claude
      // Code datapoints carry timeUnixNano, so this only binds malformed input.
      const id = [sid, p.metric, p.type, p.model || '', p.temporality || '', p.startNano, p.timeNano, p.value].join('|');
      if (seenHas(l.seen, id)) { dups++; continue; }
      let inc;
      const known = p.temporality === 'cumulative' ? l.acc[`${sid}|${p.metric}|${p.type}|${p.model || ''}`] || 0 : 0;
      if (p.metric === 'cost' && p.value - known > limitUsd) { l.seen.push(dedupeKey(id)); tooLarge++; continue; } // the high-water mark stays where it was
      if (p.temporality === 'cumulative') {
        const k = `${sid}|${p.metric}|${p.type}|${p.model || ''}`;
        const prev = l.acc[k] || 0;
        inc = Number.isFinite(p.value) ? Math.max(0, p.value - prev) : 0;
        if (Number.isFinite(p.value)) l.acc[k] = Math.max(prev, p.value);
      } else {
        inc = Number.isFinite(p.value) ? Math.max(0, p.value) : 0;
      }
      l.seen.push(dedupeKey(id));
      if (p.metric === 'cost') incUsd = inc; else incTok = inc;
    }
    const sample = isSampleSpend(p);
    const tag = p.sessionTag || null;
    const mine = tag ? l.reservations.filter((r) => r.session === tag) : [];
    let unclaimed = false;
    if (mine.length) {
      let left = incUsd;
      for (const r of mine) {
        if (!(left > 0) || !inGrace(r, at)) continue;
        const take = charge(r, left, at);
        if (take > 0) { r.reportedAt = at; left = round(left - take); }
      }
      if (left < incUsd) { stampSession(l, tag, at); l.proofBasis = 'metered'; }
      if (left > 0) {
        const none = left >= incUsd;
        hold(tag, 'TICKET_OVER_AMOUNT', left, none ? incTok : 0, sample);
        if (none) continue;
        incUsd = round(incUsd - left);
      }
    } else if (policy.refusedCode || policy.ticketsRequired) {
      if (incUsd > 0 || incTok > 0) hold(tag, policy.refusedCode || 'TICKET_MISSING', incUsd, incTok, sample);
      continue;
    } else {
      unclaimed = true;
      openUsd += incUsd;
    }
    accepted++;
    const s = (l.sessions[sid] = l.sessions[sid] || { costUsd: 0, tokens: 0, model: null, at, src: source });
    const unreservedUsd = unclaimed ? flagUnreserved(incUsd) : 0;
    if (logs) {
      if (sample) dSample = round(dSample + incUsd);
      // One spend event per api_request (exact, with request id).
      if (incUsd > 0 || incTok > 0) pushEvent(l, { at, kind: 'spend', requestId: hasRequestId ? p.requestId : null, model: p.model || null, sample, deltaUsd: round(incUsd), unreservedUsd, unreserved: unreservedUsd > 0, deltaTokens: incTok, spentUsd: round(l.spentUsd + dUsd + incUsd) });
    } else {
      if (p.metric === 'cost') { mUsd += incUsd; mUnreserved = round(mUnreserved + unreservedUsd); if (sample) mSample = round(mSample + incUsd); } else mTok += incTok;
      if (p.model && !mModel) mModel = p.model;
    }
    if (p.model) s.model = p.model;
    s.at = at;
    s.costUsd = round(s.costUsd + incUsd);
    s.tokens += incTok;
    dUsd += incUsd;
    dTok += incTok;
  }
  if (l.reqSeen.length > MAX_REQ) l.reqSeen = l.reqSeen.slice(-MAX_REQ);
  if (l.seen.length > MAX_SEEN) l.seen = l.seen.slice(-MAX_SEEN);
  const srcKeys = Object.keys(l.sessionSrc);
  if (srcKeys.length > MAX_SESSION_SRC) for (const k of srcKeys.slice(0, srcKeys.length - MAX_SESSION_SRC)) delete l.sessionSrc[k];
  const keys = Object.keys(l.sessions);
  if (keys.length > MAX_SESSIONS) for (const k of keys.sort((a, b) => l.sessions[a].at.localeCompare(l.sessions[b].at)).slice(0, keys.length - MAX_SESSIONS)) delete l.sessions[k];
  dUsd = round(dUsd);
  l.spentUsd = round(l.spentUsd + dUsd);
  l.sampleSpendUsd = round((l.sampleSpendUsd || 0) + dSample + mSample);
  l.unreservedUsd = round((l.unreservedUsd || 0) + dUnreserved);
  l.tokens += dTok;
  l.updatedAt = at;
  openUsd = round(openUsd);
  if (openUsd > 0) {
    l.unticketedUsd = round((l.unticketedUsd || 0) + openUsd);
    consumeReservations(l, openUsd, at);
    // Cost no ticket separates may be any unclaimed reservation's, so each one made by now counts as reported.
    for (const r of l.reservations) if (!r.session && !r.reportedAt && Date.parse(r.at) <= Date.parse(at)) r.reportedAt = at;
  }
  // Metrics carry no per-request identity: one aggregated event per batch.
  if (mUsd > 0 || mTok > 0) pushEvent(l, { at, kind: 'spend', deltaUsd: round(mUsd), sample: mSample > 0, unreservedUsd: mUnreserved, unreserved: mUnreserved > 0, deltaTokens: mTok, spentUsd: l.spentUsd, model: mModel });
  for (const [code, usd] of refused) if (usd > 0) pushEvent(l, { at, kind: 'held', code, amountUsd: usd });
  if (tooLarge > 0) {
    l.outOfRange = { count: (outOfRange(l)?.count || 0) + tooLarge, limitUsd, lastAt: at };
    refused.set('COST_OUT_OF_RANGE', 0);
    pushEvent(l, { at, kind: 'held', code: 'COST_OUT_OF_RANGE', count: tooLarge });
  }
  const wasOver = Boolean(l.overBudgetAt);
  syncOverBudget(l, at);
  return {
    deltaUsd: dUsd, sampleDeltaUsd: round(dSample + mSample), unreservedUsd: dUnreserved, deltaTokens: dTok, duplicates: dups, skippedOtherSource: skipped,
    heldUsd: dHeld, refused: [...refused].map(([code, usd]) => ({ code, usd })), accepted, crossedOverBudget: !wasOver && Boolean(l.overBudgetAt),
  };
}

// Strict amount: a finite number or a non-blank numeric string. null/''/whitespace/true/[] -> NaN (never coerced to 0/1).
const toAmount = (x) => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '') ? Number(x) : NaN);

// Machine-readable refusals: every refused agent call carries a stable `code` and one
// `nextAction` beside the prose `reason`, so a client can branch without parsing English.
// nextAction names a step, not a tool: the rovo:mcp tools are hyphenated, the fallback's are not.
export const REFUSALS = {
  INVALID_ISSUE_KEY: 'fix_issue_key',
  INVALID_AMOUNT: 'fix_amount',
  NO_ACCESS: 'check_issue_access',
  PROJECT_NOT_ALLOWED: 'use_atlassian_mcp',
  ATLASSIAN_MCP_REQUIRED: 'use_atlassian_mcp',
  BUDGET_NOT_SET: 'request_increase',
  INSUFFICIENT_REMAINING: 'request_increase',
  OVER_BUDGET: 'request_increase',
  PROJECT_CAP: 'ask_project_admin',
  PROJECT_CAP_UNREADABLE: 'retry',
  TOO_MANY_RESERVATIONS: 'release_budget',
  RESERVATION_NOT_OPEN: 'get_budget',
  NOT_RESERVATION_OWNER: 'ask_human_in_panel',
  INCREASE_TOO_LARGE: 'request_smaller_increase',
  TOO_MANY_PENDING: 'wait_for_human',
  INVALID_IDEMPOTENCY_KEY: 'fix_idempotency_key',
  IDEMPOTENCY_CONFLICT: 'use_new_idempotency_key',
  IDEMPOTENCY_KEY_USED: 'use_new_idempotency_key',
  TICKET_MISSING: 'reserve_budget',
  TICKET_FORGED: 'reserve_budget',
  TICKET_WRONG_ISSUE: 'fix_issue_key',
  TICKET_NO_ACTOR: 'set_actor',
  TICKET_WRONG_ACTOR: 'sign_in_as_reserver',
  COST_OUT_OF_RANGE: 'ask_human_in_panel',
  TICKET_EXPIRED: 'reserve_budget',
  TICKET_CLOSED: 'reserve_budget',
  TICKET_REUSED: 'reserve_budget',
  TICKET_NO_SESSION: 'reserve_budget',
  TICKET_OVER_AMOUNT: 'reserve_budget',
};
export const refusal = (code, reason) => ({ ok: false, code, nextAction: REFUSALS[code], reason });

// Retention caps. Open reservations, agent reservations with no cost reported
// yet, and pending requests are NEVER evicted to
// make room — evicting an open reservation silently freed its money, and
// evicting a pending request deleted a human's unanswered ask. Closed/decided
// rows prune oldest-first; when only open/pending rows remain, new ones refuse.
export const MAX_RESERVATIONS = 100;
export const MAX_INCREASE_REQUESTS = 50;
export const MAX_PENDING_INCREASES = 3; // per issue: enough for a human queue, no comment spam
function pruneClosed(rows, keep, isLive) {
  const out = [...rows];
  while (out.length > keep) {
    const i = out.findIndex((r) => !isLive(r));
    if (i === -1) break;
    out.splice(i, 1);
  }
  return out;
}

export const MAX_IDEMPOTENCY_KEY = 128;
// An agent's reservation that no cost has been accepted for is unfinished business: making 100 more must not push it
// out. One a person has confirmed is settled.
const unsettled = (r) => r.reportedAt === null && !r.confirmedAt && (r.via === 'atlassian' || r.via === 'backup') && r.who !== SAMPLE_AGENT;

export function reserve(l, amountUsd, who = 'agent', opts = null) { expireReservations(l);
  const amount = toAmount(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ...refusal('INVALID_AMOUNT', 'amountUsd must be a positive number'), ...summary(l, opts) };
  const rawKey = opts?.idempotencyKey ?? '';
  const keyText = typeof rawKey === 'string' ? rawKey.trim() : null;
  if (keyText === null || keyText.length > MAX_IDEMPOTENCY_KEY) {
    return { ...refusal('INVALID_IDEMPOTENCY_KEY', `idempotencyKey must be a string of at most ${MAX_IDEMPOTENCY_KEY} characters`), ...summary(l, opts) };
  }
  const idemKey = keyText ? dedupeKey(keyText) : null;
  // A retry of a call already made is answered before any money check: the first call is what took the money.
  const same = idemKey ? [...(l.reservations || [])].reverse().find((x) => x.idemKey === idemKey && x.who === who) : null;
  if (same) {
    if (same.status !== 'open') return { ...refusal('IDEMPOTENCY_KEY_USED', `that idempotencyKey belongs to ${same.id}, which is ${same.status}; use a new key to reserve again`), ...summary(l, opts) };
    if (same.amountUsd !== amount) return { ...refusal('IDEMPOTENCY_CONFLICT', `that idempotencyKey already reserved ${fmtUsd(same.amountUsd)} as ${same.id}, not ${fmtUsd(amount)}; use a new key for a different amount`), ...summary(l, opts) };
    return { ok: true, reservationId: same.id, reservedNowUsd: amount, deduped: true, ...summary(l, opts) };
  }
  const atlassian = opts?.via === 'atlassian';
  const held = heldUsd(l);
  const project = normalizeProject(opts, l);
  // Binding a ticket adopts this issue's held cost, so on the ticket path that cost must not block its own reservation.
  const projectFree = project ? round(project.projectRemainingUsd + (atlassian ? held : 0)) : 0;
  if (project && amount > projectFree + 1e-9) {
    return { ...refusal('PROJECT_CAP', `requested ${fmtUsd(amount)} but the ${project.projectKey} project cap allows only ${fmtUsd(Math.max(0, projectFree))} more (project spent + reserved${project.projectHeldUsd > 0 ? ' + held' : ''} ${fmtUsd(project.projectCommittedUsd)} of the ${fmtUsd(project.projectCapUsd)} cap). Do not spend; a project admin must raise the project cap.`), ...summary(l, opts) };
  }
  if (!isBudgetSet(l)) {
    return { ...refusal('BUDGET_NOT_SET', 'No budget has been set for this issue, so there is nothing to reserve. A human must set a budget in the Burnrate panel first (or approve an increase request). Do not spend.'), ...summary(l, opts) };
  }
  // Cost the provider billed and nobody reported blocks both ways in: no ticket adopts it.
  const gap = gapUsd(l);
  const blocking = round((atlassian ? 0 : held) + gap);
  const free = l.budgetUsd - l.spentUsd - reservedUsd(l) - blocking;
  if (amount > free + 1e-9) {
    const code = isExhausted(round(l.spentUsd + blocking), l.budgetUsd) ? 'OVER_BUDGET' : 'INSUFFICIENT_REMAINING';
    const why = blocking > 0 ? ` (${gap > 0 ? `${fmtUsd(gap)} was billed by the provider and not reported here` : `${fmtUsd(blocking)} was reported ${heldPhrase(l)}`} and counts against the budget)` : '';
    return { ...refusal(code, `requested ${fmtUsd(amount)} but only ${fmtUsd(Math.max(0, free))} is unreserved${why}. Do not spend; call request_increase and wait for a human to approve.`), ...summary(l, opts) };
  }
  const isLive = (x) => x.status === 'open' || unsettled(x);
  const kept = pruneClosed(l.reservations || [], MAX_RESERVATIONS - 1, isLive);
  if (kept.length >= MAX_RESERVATIONS) {
    return { ...refusal('TOO_MANY_RESERVATIONS', `This issue already has ${MAX_RESERVATIONS} reservations that are open or have no cost reported yet. Those are never evicted to make room: release an open one whose cost has been reported, let cost be reported, or ask a person to choose Confirm spend in the Burnrate panel, which settles every unreported one.`), ...summary(l, opts) };
  }
  const at = now();
  const r = { id: nextId(l, 'res', l.reservations), amountUsd: amount, remainingUsd: amount, usedUsd: 0, who, status: 'open', at, via: atlassian ? 'atlassian' : 'backup', expiresAt: new Date(Date.parse(at) + RESERVATION_TTL_MS).toISOString(), reportedAt: null, ...(idemKey ? { idemKey } : {}) };
  l.reservations = [...kept, r];
  l.updatedAt = r.at;
  pushEvent(l, { at: r.at, kind: 'reserve', who, amountUsd: amount, id: r.id });
  return { ok: true, reservationId: r.id, reservedNowUsd: amount, ...summary(l, opts) };
}

export function release(l, id, who = 'agent', opts = null) {
  expireReservations(l); // an expired reservation is already freed; releasing it must not double-count
  const r = (l.reservations || []).find((x) => x.id === id && x.status === 'open');
  if (!r) return { ...refusal('RESERVATION_NOT_OPEN', 'no open reservation with that id'), ...summary(l, opts) };
  // Only the identity that reserved may release it. The panel resolver passes
  // privileged:true after its Edit Issues check (a human freeing a stuck
  // reservation is that feature's point); MCP callers never get the flag.
  const privileged = opts?.privileged === true || opts?.approverIsAdmin === true;
  if (!privileged && r.who !== who) {
    return { ...refusal('NOT_RESERVATION_OWNER', 'That reservation belongs to a different identity; only its owner, or a human in the Burnrate panel, can release it.'), ...summary(l, opts) };
  }
  const freed = r.remainingUsd;
  r.status = 'released';
  r.remainingUsd = 0;
  l.updatedAt = now();
  r.closedAt = l.updatedAt;
  pushEvent(l, { at: l.updatedAt, kind: 'release', who, amountUsd: freed, id });
  return { ok: true, releasedUsd: freed, ...summary(l, opts) };
}

export function requestIncrease(l, amountUsd, reason = '', who = 'agent', opts = null) {
  const amount = toAmount(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ...refusal('INVALID_AMOUNT', 'amountUsd must be a positive number'), ...summary(l, opts) };
  if (amount > MAX_INCREASE_USD) return { ...refusal('INCREASE_TOO_LARGE', `one increase request is capped at ${fmtUsd(MAX_INCREASE_USD)}; ask for less, or a project admin can set a larger budget directly`), ...summary(l, opts) };
  // A generic label can never be a verified identity, whatever the caller claims;
  // a real accountId is verified unless the caller says it was not authenticated.
  const identityVerified = !isGenericIdentity(who) && opts?.identityVerified !== false;
  const reasonText = String(reason).slice(0, 500);
  const pending = (l.increaseRequests || []).filter((r) => r.status === 'pending');
  // An identical ask already waiting is the same ask: return it (deduped:true,
  // no new event, no second Jira comment) instead of flooding the queue.
  const identical = pending.find((r) => r.who === who && r.amountUsd === amount
    && String(r.reason || '') === reasonText && increaseIdentityVerified(r) === identityVerified);
  if (identical) {
    return { ok: true, request: identical, deduped: true, note: 'An identical increase request is already pending for this issue; it was not filed twice. A human approves it in the Burnrate panel.', ...summary(l, opts) };
  }
  if (pending.length >= MAX_PENDING_INCREASES) {
    return { ...refusal('TOO_MANY_PENDING', `This issue already has ${MAX_PENDING_INCREASES} pending increase requests; a human must approve or reject one before another can be filed. Pending requests are never deleted to make room.`), ...summary(l, opts) };
  }
  const req = { id: nextId(l, 'inc', l.increaseRequests), amountUsd: amount, reason: reasonText, who, identityVerified, status: 'pending', at: opts?.at || now() };
  l.increaseRequests = [...pruneClosed(l.increaseRequests || [], MAX_INCREASE_REQUESTS - 1, (x) => x.status === 'pending'), req];
  pushEvent(l, { at: req.at, kind: 'increase-request', who, identityVerified, amountUsd: amount, id: req.id });
  l.updatedAt = req.at;
  const note = identityVerified
    ? 'A human approves this in the Burnrate panel on the issue. Agents cannot approve their own increase.'
    : 'The requester identity is not verified, so a project admin must approve this in the Burnrate panel on the issue. Agents cannot approve their own increase.';
  return { ok: true, request: req, note, ...summary(l, opts) };
}

// Human-only: set the budget and record who did it (wired to the panel resolver, not MCP).
export function setBudget(l, budgetUsd, who = 'human', opts = null) {
  if (isGenericIdentity(who)) return { ok: false, reason: 'Setting a budget needs a verified Jira account; a generic or missing identity cannot do it.', ...summary(l, opts) };
  const v = toAmount(budgetUsd);
  if (!Number.isFinite(v) || v < 0 || v > MAX_BUDGET_USD) return { ok: false, reason: `budget must be a number between 0 and ${MAX_BUDGET_USD}`, ...summary(l, opts) };
  const capRefusal = projectCapRefusal(l, opts, round(v));
  if (capRefusal) return capRefusal;
  l.budgetUsd = round(v);
  l.budgetSet = true;
  l.updatedAt = now();
  syncOverBudget(l, l.updatedAt); // lowering below spent is also an over-budget crossing
  pushEvent(l, { at: l.updatedAt, kind: 'budget', who, amountUsd: l.budgetUsd });
  return { ok: true, ...summary(l, opts) };
}

// Human-only path: wired to the issue panel / dashboard resolvers, deliberately NOT exposed over MCP.
// amountUsd (optional) = partial approval: grant less than requested (never more). Omitted = full amount.
// opts: { approverIsAdmin?: boolean, project?: projectCapInfo } — the resolver
// passes Jira's own answer (budgetAdmin in resolvers.js); it is never taken from a payload.
export function approveIncrease(l, id, approver = 'human', amountUsd, opts = {}) {
  const req = (l.increaseRequests || []).find((r) => r.id === id && r.status === 'pending');
  if (!req) return { ok: false, reason: 'no pending request with that id', ...summary(l, opts) };
  if (isGenericIdentity(approver)) return { ok: false, reason: 'Approving needs a verified Jira account; a generic or missing identity cannot approve.', ...summary(l, opts) };
  const approverIsAdmin = opts?.approverIsAdmin === true || opts?.isAdmin === true || opts?.admin === true;
  // No self-approval for editors: whoever asked (recorded principal.accountId on
  // the Rovo path) cannot approve their own ask. Solo-judge exception: a project
  // admin may self-approve, labelled selfApproved on the request, event and
  // receipt. That grants an admin nothing new — an admin could already raise
  // the budget directly in the panel — and it keeps a one-person site (the
  // judge installing alone, requesting via their own agent) from dead-ending
  // with nobody else able to approve. No agent tool can approve either way.
  const selfApproved = req.who === approver;
  if (selfApproved && !approverIsAdmin) return { ok: false, reason: 'You requested this increase, so another human must approve it. (A project admin approving their own request is the labelled solo-site exception; editors cannot self-approve.)', ...summary(l, opts) };
  // Unverified requester (generic label / no accountId): the approver might be the
  // same person behind a fallback identity, so only a project admin may approve.
  if (!increaseIdentityVerified(req) && !approverIsAdmin) {
    return { ok: false, reason: 'This increase was requested without a verified identity, so a project admin must approve it.', ...summary(l, opts) };
  }
  let granted = req.amountUsd;
  if (amountUsd !== undefined && amountUsd !== null) {
    granted = toAmount(amountUsd);
    if (!Number.isFinite(granted) || granted <= 0) return { ok: false, reason: 'amountUsd must be a positive number', ...summary(l, opts) };
    if (granted > req.amountUsd + 1e-9) return { ok: false, reason: `partial approval cannot exceed the requested ${fmtUsd(req.amountUsd)}`, ...summary(l, opts) };
    granted = round(Math.min(granted, req.amountUsd));
  }
  if ((isBudgetSet(l) ? l.budgetUsd : 0) + granted > MAX_BUDGET_USD) return { ok: false, reason: `approving would take the budget past the ${fmtUsd(MAX_BUDGET_USD)} cap`, ...summary(l, opts) };
  const capRefusal = projectCapRefusal(l, opts, round((isBudgetSet(l) ? l.budgetUsd : 0) + granted));
  if (capRefusal) return capRefusal;
  req.status = 'approved';
  req.approvedBy = approver;
  req.approvedUsd = granted;
  req.partial = granted < req.amountUsd;
  if (selfApproved) { req.selfApproved = true; req.soloAdminApproval = true; }
  // Approving on a never-configured issue sets its first budget: the grant
  // alone, not grant plus a phantom default.
  l.budgetUsd = round((isBudgetSet(l) ? l.budgetUsd : 0) + granted);
  l.budgetSet = true;
  l.updatedAt = now();
  syncOverBudget(l, l.updatedAt);
  pushEvent(l, { at: l.updatedAt, kind: 'approve', who: approver, amountUsd: granted, requestedUsd: req.amountUsd, partial: req.partial, requestIdentityVerified: increaseIdentityVerified(req), approverIsAdmin, selfApproved, sample: req.sample === true, id });
  return { ok: true, approved: req, grantedUsd: granted, partial: req.partial, selfApproved, ...(selfApproved ? { note: 'Self-approved by a project admin (solo-site exception, labelled on the receipt). Editors cannot self-approve, and no agent tool can approve.' } : {}), ...summary(l, opts) };
}

// Human-only: refuse a pending increase. Budget is untouched; the request leaves the queue.
export function rejectIncrease(l, id, rejecter = 'human', reason = '') {
  const req = (l.increaseRequests || []).find((r) => r.id === id && r.status === 'pending');
  if (!req) return { ok: false, reason: 'no pending request with that id', ...summary(l) };
  req.status = 'rejected';
  req.rejectedBy = rejecter;
  if (reason) req.rejectReason = String(reason).slice(0, 500);
  l.updatedAt = now();
  pushEvent(l, { at: l.updatedAt, kind: 'reject', who: rejecter, amountUsd: req.amountUsd, id, ...(req.sample === true ? { sample: true } : {}) });
  return { ok: true, rejected: req, ...summary(l) };
}

// Per-project rollup for the dashboard. caps: { PROJECTKEY: capUsd|null } (stored via deps, see resolvers).
export function projectTotals(ledgers, caps = {}, at = now()) {
  const by = new Map();
  for (const l of ledgers || []) {
    const pk = l.projectKey || projectKeyOf(l.issueKey) || 'UNKNOWN';
    if (!by.has(pk)) by.set(pk, []);
    by.get(pk).push(l);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([projectKey, rows]) => {
    const capRaw = caps ? caps[projectKey] : null;
    const capUsd = Number.isFinite(capRaw) ? round(capRaw) : null;
    const spentUsd = round(rows.reduce((s, l) => s + l.spentUsd, 0));
    const reserved = round(rows.reduce((s, l) => s + reservedUsd(l), 0));
    const held = round(rows.reduce((s, l) => s + waitingUsd(l), 0));
    const remainingUsd = capUsd === null ? null : round(capUsd - spentUsd - reserved - held);
    return {
      projectKey,
      capUsd,
      issues: rows.length,
      budgetUsd: round(rows.reduce((s, l) => s + (isBudgetSet(l) ? l.budgetUsd : 0), 0)),
      spentUsd,
      reservedUsd: reserved,
      heldUsd: held,
      remainingUsd,
      pctOfCap: capUsd > 0 ? round(((spentUsd + reserved + held) / capUsd) * 100) : null,
      alert80: capUsd > 0 && spentUsd + reserved + held >= 0.8 * capUsd,
      overCap: capUsd !== null && spentUsd + held >= capUsd,
      pendingIncreases: rows.reduce((s, l) => s + (l.increaseRequests || []).filter((r) => r.status === 'pending').length, 0),
      forecast: capUsd === null
        ? { burnRateUsdPerDay: null, daysToExhaustion: null, projectedExhaustionAt: null, basedOnEvents: 0, windowDays: null, suppressed: 'insufficient-data' }
        : forecastFromEvents(rows.flatMap((l) => l.events || []), remainingUsd, at),
    };
  });
}

// Receipt totals across issues, SAMPLE money kept apart from real money. Pure:
// reads ledgers, writes nothing. An issue holding sample data counts under
// sample; it also counts under real once real spend lands on it, and counts as
// real "over budget" only if the real spend alone reaches the budget. Requests
// are the retained ones (MAX_INCREASE_REQUESTS per issue). The difference between
// asked and approved is "requested, not granted" (pending included) - it is not
// a saving, so it is never labelled one.
export function receiptTotals(ledgers) {
  const blank = () => ({ issues: 0, overBudget: 0, stops: 0, spentUsd: 0, unreservedUsd: 0, requestedUsd: 0, grantedUsd: 0, requestedNotGrantedUsd: 0, unreservedShare: null });
  const out = { real: blank(), sample: blank() };
  const add = (bucket, key, n) => { out[bucket][key] = round(out[bucket][key] + n); };
  for (const l of ledgers || []) {
    if (!l) continue;
    const events = l.events || [];
    const hasSample = holdsSample(l) || (l.sampleSpendUsd || 0) > 0;
    const sampleSpent = round(l.sampleSpendUsd || 0);
    const realSpent = Math.max(0, round((l.spentUsd || 0) - sampleSpent));
    const unreserved = l.unreservedUsd || 0;
    const sampleUnreserved = Math.min(unreserved, round(events
      .filter((e) => e.kind === 'spend' && (e.sample === true || isSampleSpend(e)))
      .reduce((n, e) => n + (e.unreservedUsd || 0), 0)));
    add('sample', 'spentUsd', sampleSpent);
    add('real', 'spentUsd', realSpent);
    add('sample', 'unreservedUsd', sampleUnreserved);
    add('real', 'unreservedUsd', Math.min(realSpent, Math.max(0, unreserved - sampleUnreserved)));
    if (hasSample) out.sample.issues += 1;
    if (!hasSample || realSpent > 0) out.real.issues += 1;
    if (verdict(l) === 'over') {
      const realMoney = round(realSpent + (l.verified?.sample ? heldUsd(l) : waitingUsd(l)));
      const realAlone = !hasSample || (realMoney > 0 && isExhausted(realMoney, isBudgetSet(l) ? l.budgetUsd : 0));
      out[realAlone ? 'real' : 'sample'].overBudget += 1;
    }
    const sampleStops = events.filter((e) => e.kind === 'stop' && e.sample === true).length;
    out.sample.stops += sampleStops;
    out.real.stops += Math.max(0, (l.stopCount || 0) - sampleStops);
    for (const r of l.increaseRequests || []) {
      const bucket = r.sample === true || String(r.reason || '').startsWith('[SAMPLE]') ? 'sample' : 'real';
      const granted = r.status === 'approved' ? (r.approvedUsd ?? r.amountUsd) : 0;
      add(bucket, 'requestedUsd', r.amountUsd || 0);
      add(bucket, 'grantedUsd', granted);
      add(bucket, 'requestedNotGrantedUsd', (r.amountUsd || 0) - granted);
    }
  }
  for (const t of Object.values(out)) if (t.spentUsd > 0) t.unreservedShare = round(t.unreservedUsd / t.spentUsd);
  return out;
}

// Cost per Done issue: rows are {ledger, done}, SAMPLE money kept apart from real money.
// Only issues with reported cost count: an issue nobody reported cost on is unknown, not
// free, so it must not pull the average down. Below 3 Done issues there is no average.
export const OUTCOME_MIN_DONE = 3;
export function outcomeTotals(rows) {
  const blank = () => ({ done: 0, doneSpentUsd: 0, costPerDoneUsd: null, notDone: 0, notDoneSpentUsd: 0 });
  const out = { real: blank(), sample: blank() };
  for (const { ledger: l, done } of rows || []) {
    if (!l) continue;
    const sampleUsd = round(l.sampleSpendUsd || 0);
    const realUsd = Math.max(0, round((l.spentUsd || 0) - sampleUsd));
    for (const [t, usd] of [[out.real, realUsd], [out.sample, sampleUsd]]) {
      if (!(usd > 0)) continue;
      if (done === true) { t.done += 1; t.doneSpentUsd = round(t.doneSpentUsd + usd); }
      else { t.notDone += 1; t.notDoneSpentUsd = round(t.notDoneSpentUsd + usd); }
    }
  }
  for (const t of Object.values(out)) if (t.done >= OUTCOME_MIN_DONE) t.costPerDoneUsd = round(t.doneSpentUsd / t.done);
  return out;
}

// Spend a person confirmed: in the total, but no request, so the curve and the replay do not place it in time.
export const confirmedUsd = (events) => round((events || []).reduce((s, e) => s + (e?.kind === 'confirm' && Number.isFinite(e.amountUsd) ? e.amountUsd : 0), 0));

// What-if cap: walk the recorded spend events in order against a cap nobody set, and say
// where it would have been reached. Same exhausted rule as verdict(). Evidence for choosing
// the next budget, never a saving: with a lower cap the agent might have asked for more and
// a person might have approved it, and there is no control run.
// totalSpentUsd (optional) = the ledger's total: events are capped, so whatever they do not
// add up to landed before the oldest one given here. null = nothing to replay.
export function simulateCap(events, capUsd, totalSpentUsd = null) {
  const cap = toAmount(capUsd);
  const spends = (events || [])
    .filter((e) => e && e.kind === 'spend' && Number.isFinite(e.deltaUsd) && e.deltaUsd > 0)
    .sort((a, b) => String(a.at).localeCompare(String(b.at))); // stable: one batch shares a timestamp
  if (!Number.isFinite(cap) || cap <= 0 || !spends.length) return null;
  const recordedUsd = round(spends.reduce((s, e) => s + e.deltaUsd, 0));
  const gap = Number.isFinite(totalSpentUsd) ? totalSpentUsd - recordedUsd - confirmedUsd(events) : 0;
  const earlierUsd = gap > 1e-6 ? round(gap) : 0;
  const out = {
    capUsd: round(cap), events: spends.length, earlierUsd, totalUsd: round(earlierUsd + recordedUsd),
    reached: false, beforeRecord: false, eventIndex: null, at: null, reachedAtUsd: null, eventsAfter: null, afterUsd: null,
  };
  if (isExhausted(earlierUsd, cap)) return { ...out, reached: true, beforeRecord: true };
  let spent = earlierUsd;
  const i = spends.findIndex((e) => { spent = round(spent + e.deltaUsd); return isExhausted(spent, cap); });
  if (i < 0) return out;
  return { ...out, reached: true, eventIndex: i + 1, at: spends[i].at, reachedAtUsd: spent, eventsAfter: spends.length - i - 1, afterUsd: round(out.totalUsd - spent) };
}

// CSV export data: accepts ledgers or dashboard summary rows (title/status carried through when present).
// Formula injection: an issue title is text anyone can write, and a spreadsheet
// runs a cell that starts with = + - @ (also behind a tab, CR or space). Text
// cells that could are prefixed with ' so they stay text. Numbers are left alone:
// a negative remainingUsd must stay a number.
export const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^(\s*[=+\-@]|[\t\r\n])/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function exportCsv(rows) {
  const cols = ['issueKey', 'projectKey', 'title', 'status', 'budgetUsd', 'spentUsd', 'reservedUsd', 'unreservedUsd', 'remainingUsd', 'tokens', 'verdict', 'pctUsed', 'alert80', 'pendingIncreases', 'updatedAt', 'sampleSpendUsd', 'heldUsd'];
  const lines = [cols.join(',')];
  for (const r of rows || []) {
    const s = r && Array.isArray(r.events) && Array.isArray(r.increaseRequests) ? summary(r) : r; // ledger -> summary; summary row as-is
    lines.push(cols.map((c) => csvCell(c === 'title' ? (r.title ?? '') : c === 'status' ? (r.status ?? '') : s[c])).join(','));
  }
  return `${lines.join('\n')}\n`;
}
export const ledgersToCsv = exportCsv;

// --- One-click labelled sample (in-app seed, real ledger writes) -------------
// The same judge scenario as scripts/seed-sample.mjs, written by a resolver
// straight into KVS ledgers so a cold install needs no secret, script or
// terminal: issue 1 over budget with a +$1.00 SAMPLE request pending, issues
// 2-3 within budget. Every number is labelled SAMPLE (model, request/session
// ids, event.sample, sampleSpendUsd, summary.sampleSeeded). Seeding refuses a
// ledger with real (non-sample) spend, so it can never bury real money;
// clearSampleLedger removes exactly the sample layer and restores the
// pre-seed budget, so seed -> try the refusals -> approve -> clear/reset is
// a reversible loop on real issues.
export const SAMPLE_PLAN = [
  { role: 'over budget, increase pending', budgetUsd: 2, reserveUsd: 0.5, costsUsd: [0.31, 0.42, 0.28, 0.55, 0.37, 0.44], increaseUsd: 1 },
  { role: 'within budget', budgetUsd: 5, reserveUsd: 2, costsUsd: [0.24, 0.31, 0.28, 0.42, 0.35, 0.24], increaseUsd: 0 },
  { role: 'within budget', budgetUsd: 1, reserveUsd: 0.75, costsUsd: [0.18, 0.22, 0.22], increaseUsd: 0 },
  // The guided demo (src/demo.js): the agent said one cent, the provider billed $4.50.
  { role: 'under-reported', budgetUsd: 5, reserveUsd: 0.5, costsUsd: [0.01], increaseUsd: 0, verifiedUsd: 4.5 },
];
export const DEMO_PLAN = 3;
// The story takes about 40 minutes and ends when it is loaded: minutes before that moment.
const SAMPLE_START_MIN = 41;
const SAMPLE_STEP_MIN = 6;
export const SAMPLE_MODEL = 'claude-haiku-5-5 (SAMPLE)';
const sampleTokens = (costUsd) => Math.round(costUsd * (18000 + 6500 + 260000 + 42000));

export function seedSampleLedger(l, planIndex = 0, actor, at = now()) {
  if (isGenericIdentity(actor)) return { ok: false, reason: 'Seeding the sample needs a verified Jira account.', ...summary(l) };
  if (l.sampleSeed) return { ok: true, alreadySeeded: true, note: 'Sample data is already seeded on this issue; clear or reset it to seed again.', ...summary(l) };
  const realSpend = round((l.spentUsd || 0) - (l.sampleSpendUsd || 0) + heldUsd(l));
  if (realSpend > 0) {
    return { ok: false, reason: `${l.issueKey} already has ${fmtUsd(realSpend)} of real (non-sample) spend, so the sample was not seeded onto it. Pick an issue with no real spend yet.`, ...summary(l) };
  }
  // Only an untouched issue takes the sample: it must never re-budget an issue a
  // person configured, or sit beside a real hold or a real ask.
  if (isBudgetSet(l)) {
    return { ok: false, reason: `${l.issueKey} already has a ${fmtUsd(l.budgetUsd)} budget set by a person, so the sample was not seeded over it. Pick an issue with no Burnrate budget yet.`, ...summary(l) };
  }
  if ((l.increaseRequests || []).some((r) => r.status === 'pending') || (l.reservations || []).some((r) => r.status === 'open')) {
    return { ok: false, reason: `${l.issueKey} has a real request or reservation waiting, so the sample was not seeded onto it. Pick an untouched issue.`, ...summary(l) };
  }
  const plan = SAMPLE_PLAN[((planIndex % SAMPLE_PLAN.length) + SAMPLE_PLAN.length) % SAMPLE_PLAN.length];
  l.sampleSeed = {
    at, by: actor, planIndex: SAMPLE_PLAN.indexOf(plan),
    prevBudgetUsd: isBudgetSet(l) ? l.budgetUsd : 0, prevBudgetSet: isBudgetSet(l),
  };
  l.budgetUsd = plan.budgetUsd;
  l.budgetSet = true;
  l.proofBasis = 'sample'; // loaded by an admin and badged SAMPLE; the first real cost needs its own proof
  const ago = (min) => new Date(Date.parse(at) - min * 60000).toISOString();
  pushEvent(l, { at: ago(SAMPLE_START_MIN), kind: 'budget', who: actor, amountUsd: plan.budgetUsd, sample: true });
  pushEvent(l, { at: ago(SAMPLE_START_MIN - 2), kind: 'reserve', who: SAMPLE_AGENT, amountUsd: plan.reserveUsd, sample: true });
  let held = plan.reserveUsd;
  let sampleUnreserved = 0;
  const sessionId = `sample-session-${String(l.issueKey).toLowerCase()}`;
  let spent = l.spentUsd || 0;
  plan.costsUsd.forEach((costUsd, i) => {
    spent = round(spent + costUsd);
    const tokens = sampleTokens(costUsd);
    const unreservedUsd = Math.max(0, round(costUsd - held));
    held = Math.max(0, round(held - costUsd));
    sampleUnreserved = round(sampleUnreserved + unreservedUsd);
    l.tokens = (l.tokens || 0) + tokens;
    pushEvent(l, {
      at: ago(SAMPLE_START_MIN - 5 - i * SAMPLE_STEP_MIN), kind: 'spend', requestId: `sample-${String(l.issueKey).toLowerCase()}-req-${i + 1}`,
      sessionId, model: SAMPLE_MODEL, sample: true, deltaUsd: costUsd,
      unreservedUsd, unreserved: unreservedUsd > 0, deltaTokens: tokens, spentUsd: spent,
    });
    l.reqSeen = [...(l.reqSeen || []), dedupeKey(`sample-${String(l.issueKey).toLowerCase()}-req-${i + 1}`)].slice(-MAX_REQ);
  });
  if (held > 0) pushEvent(l, { at: ago(2), kind: 'release', who: SAMPLE_AGENT, amountUsd: held, sample: true });
  l.spentUsd = spent;
  const sampleTotal = round(plan.costsUsd.reduce((a, b) => a + b, 0));
  l.sampleSpendUsd = round((l.sampleSpendUsd || 0) + sampleTotal);
  l.unreservedUsd = round((l.unreservedUsd || 0) + sampleUnreserved);
  const sess = (l.sessions[sessionId] = l.sessions[sessionId] || { costUsd: 0, tokens: 0, model: SAMPLE_MODEL, at, src: 'logs' });
  sess.costUsd = round(sess.costUsd + sampleTotal);
  sess.tokens += plan.costsUsd.reduce((n, c) => n + sampleTokens(c), 0);
  sess.at = at;
  l.sessionSrc[sessionId] = 'logs';
  let request = null;
  if (plan.increaseUsd > 0) {
    const out = requestIncrease(l, plan.increaseUsd,
      `[SAMPLE] 12 of 14 files are migrated and 2 tests still fail. About ${fmtUsd(plan.increaseUsd)} more should finish it.`,
      SAMPLE_AGENT, { identityVerified: false, at });
    if (out.ok) { request = out.request; request.sample = true; }
  }
  if (plan.verifiedUsd) {
    l.verified = { usd: plan.verifiedUsd, requests: 38, through: at, source: 'sample', keyId: null, at, sample: true };
    pushEvent(l, { at, kind: 'provider', amountUsd: plan.verifiedUsd, reportedUsd: reportedUsd(l), source: 'sample', sample: true });
  }
  l.updatedAt = at;
  syncOverBudget(l, at);
  return { ok: true, seeded: true, role: plan.role, sampleSpendUsd: sampleTotal, request, ...summary(l) };
}

export function clearSampleLedger(l, actor, at = now()) {
  if (isGenericIdentity(actor)) return { ok: false, reason: 'Clearing the sample needs a verified Jira account.', ...summary(l) };
  if (l.sampleSeed?.demo) return { ok: false, reason: `${l.issueKey} belongs to the guided demo. Press Remove the demo in the Burnrate+ dashboard, which also takes the Done gate off again.`, ...summary(l) };
  if (!l.sampleSeed && !(l.sampleSpendUsd > 0)) return { ok: true, cleared: false, note: 'No sample data on this issue.', ...summary(l) };
  const seed = l.sampleSeed || {};
  const sampleUsd = round(l.sampleSpendUsd || 0);
  const sampleEvents = (l.events || []).filter((e) => e.sample === true || isSampleSpend(e));
  const sampleTokensTotal = sampleEvents.filter((e) => e.kind === 'spend').reduce((n, e) => n + (e.deltaTokens || 0), 0);
  // What people granted on SAMPLE requests, full or partial (read before the rows go).
  const sampleGrantedUsd = round((l.increaseRequests || []).filter((r) => r.sample === true && r.status === 'approved').reduce((n, r) => n + (r.approvedUsd || 0), 0));
  const sampleReqIds = new Set(sampleEvents.filter((e) => typeof e.requestId === 'string').map((e) => dedupeKey(e.requestId)));
  l.reqSeen = (l.reqSeen || []).filter((h) => !sampleReqIds.has(h));
  l.spentUsd = Math.max(0, round((l.spentUsd || 0) - sampleUsd));
  l.unreservedUsd = Math.max(0, round((l.unreservedUsd || 0) - sampleEvents.reduce((n, e) => n + (e.unreservedUsd || 0), 0)));
  l.tokens = Math.max(0, (l.tokens || 0) - sampleTokensTotal);
  l.sampleSpendUsd = 0;
  l.unticketedUsd = Math.min(l.unticketedUsd || 0, l.spentUsd);
  // A person's word about the sample goes with it; so does the sample's provider figure.
  if (l.proofBasis === 'sample' || (l.confirmations || []).at(-1)?.sample) l.proofBasis = null;
  l.confirmations = (l.confirmations || []).filter((c) => !c.sample);
  if (l.verified?.sample) l.verified = null;
  const sampleStops = (l.events || []).filter((e) => e.kind === 'stop' && e.sample === true).length;
  l.events = (l.events || []).filter((e) => !(e.sample === true || e.who === SAMPLE_AGENT || isSampleSpend(e)));
  // A stop recorded against sample money goes with the sample; a real stop stays.
  if (l.lastStop?.sample) {
    const ev = [...l.events].reverse().find((e) => e.kind === 'stop');
    l.lastStop = ev ? { at: ev.at, tool: ev.tool, spentUsd: ev.spentUsd, budgetUsd: ev.budgetUsd, verdict: ev.verdict || 'over', reason: ev.reason || 'over-budget', sample: false } : null;
  }
  l.stopCount = Math.max(0, (Number.isInteger(l.stopCount) ? l.stopCount : 0) - sampleStops);
  l.increaseRequests = (l.increaseRequests || []).filter((r) => !(r.sample === true || String(r.reason || '').startsWith('[SAMPLE]')));
  for (const sid of Object.keys(l.sessions || {})) if (sid.startsWith('sample-')) delete l.sessions[sid];
  for (const sid of Object.keys(l.sessionSrc || {})) if (sid.startsWith('sample-')) delete l.sessionSrc[sid];
  // Restore the pre-seed budget when the current one is still the seeded
  // budget plus exactly what was granted on SAMPLE requests (all of it, or a
  // part such as the cheapest unblock). A budget a human changed to something
  // else since seeding is theirs and stays.
  const plan = SAMPLE_PLAN[seed.planIndex ?? 0];
  const seededBudgets = plan ? [round(plan.budgetUsd + sampleGrantedUsd)] : [];
  let budgetRestored = false;
  if (l.sampleSeed && seededBudgets.includes(round(l.budgetUsd))) {
    l.budgetUsd = seed.prevBudgetSet ? (seed.prevBudgetUsd || 0) : 0;
    l.budgetSet = Boolean(seed.prevBudgetSet);
    budgetRestored = true;
  }
  l.sampleSeed = null;
  l.updatedAt = at;
  syncOverBudget(l, at);
  pushEvent(l, { at, kind: 'sample-clear', who: actor, amountUsd: sampleUsd, sample: false });
  return { ok: true, cleared: true, clearedSampleUsd: sampleUsd, budgetRestored, ...summary(l) };
}
