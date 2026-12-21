// Pure budget logic — no Forge imports, unit-tested locally (npm test).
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
export const GENERIC_IDENTITIES = ['agent', 'mcp-agent', 'rovo-mcp-user', 'human', 'unknown'];
const GENERIC_SET = new Set(GENERIC_IDENTITIES);
export function isGenericIdentity(who) {
  return typeof who !== 'string' || !who.trim() || GENERIC_SET.has(who.trim().toLowerCase());
}
export const isVerifiedIdentity = (who) => !isGenericIdentity(who);
// Legacy requests predate identityVerified: derive it from the recorded requester.
export function increaseIdentityVerified(req) {
  if (!req || isGenericIdentity(req.who)) return false;
  return req.identityVerified !== false;
}
const MAX_EVENTS = 200;
const MAX_SEEN = 300;
const MAX_REQ = 400;
const MAX_SESSIONS = 40;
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

export function emptyLedger(issueKey, budgetUsd = DEFAULT_BUDGET_USD) {
  return {
    issueKey,
    projectKey: projectKeyOf(issueKey),
    budgetUsd,
    spentUsd: 0,
    unreservedUsd: 0, // cumulative spend that landed with no open reservation covering it
    tokens: 0,
    reservations: [], // {id, amountUsd, remainingUsd, who, status: open|consumed|released, at}
    sessions: {}, // sessionId -> {costUsd, tokens, model, at}  (display only)
    acc: {}, // "session|metric|type" -> cumulative high-water mark (cumulative temporality only)
    reqSeen: [], // recent request_ids from api_request log events
    seen: [], // recent datapoint ids → exporter retries never double count
    events: [],
    increaseRequests: [],
    resSeq: 0, // monotonic counters for res-N / inc-N ids
    incSeq: 0,
    updatedAt: null,
    gateSeenAt: null, // set when workflow validator actually runs
    overBudgetAt: null, // set on the crossing into over-budget (drives one Jira comment), cleared when back within
    overBudgetCommentedAt: null,
  };
}

// Repair a stored ledger's shape (old versions, partial writes) so no reader crashes on it.
export function normalizeLedger(l, issueKey) {
  const base = emptyLedger(issueKey || l?.issueKey);
  if (!l || typeof l !== 'object') return base;
  const out = { ...base, ...l, issueKey: base.issueKey };
  for (const k of ['budgetUsd', 'spentUsd', 'unreservedUsd', 'tokens']) if (!Number.isFinite(out[k]) || out[k] < 0) out[k] = base[k];
  for (const k of ['reservations', 'reqSeen', 'seen', 'events', 'increaseRequests']) if (!Array.isArray(out[k])) out[k] = [];
  for (const k of ['sessions', 'acc']) if (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = {};
  out.projectKey = projectKeyOf(out.issueKey); // derived, never trusted from storage
  for (const k of ['overBudgetAt', 'overBudgetCommentedAt']) if (typeof out[k] !== 'string') out[k] = null;
  return out;
}

export const RESERVATION_TTL_MS = 2*60*60*1000;
export function expireReservations(l, at = now()) {
  let n=0; for (const x of l.reservations||[]) { const age = Date.parse(at) - Date.parse(x.at); if (x.status==='open' && !(age <= RESERVATION_TTL_MS)) { x.status='expired'; x.remainingUsd=0; n++; } }
  if(n) pushEvent(l,{at,kind:'expire',count:n}); return n;
}
export const reservedUsd = (l) => { expireReservations(l); return round((l.reservations || []).filter((r) => r.status === 'open').reduce((s, r) => s + (Number.isFinite(r.remainingUsd) ? r.remainingUsd : 0), 0)); };

export function verdict(l) { expireReservations(l);
  if (l.spentUsd > l.budgetUsd) return 'over';
  if (l.spentUsd + reservedUsd(l) > l.budgetUsd) return 'at-risk';
  return 'within';
}

// Track the crossing into over-budget so exactly one Jira comment can be posted per crossing.
// Back within budget (approve/setBudget) clears both stamps, so a later crossing comments again.
export function syncOverBudget(l, at = now()) {
  if (l.spentUsd > l.budgetUsd) {
    if (!l.overBudgetAt) { l.overBudgetAt = at; l.overBudgetCommentedAt = null; }
  } else if (l.overBudgetAt || l.overBudgetCommentedAt) {
    l.overBudgetAt = null; l.overBudgetCommentedAt = null;
  }
  return l.overBudgetAt;
}

// Burn-rate forecast from spend events: rate = event spend / elapsed days from the first
// spend event to `at` (window floored at 1h so a burst cannot imply an infinite rate).
// No spend events (or a zero rate) -> nulls, never a fabricated date. Already exhausted ->
// daysToExhaustion 0 and projectedExhaustionAt = at.
export function forecastFromEvents(events, remainingUsd, at = now()) {
  const spends = (events || []).filter((e) => e.kind === 'spend' && Number.isFinite(e.deltaUsd) && e.deltaUsd > 0 && Number.isFinite(Date.parse(e.at)));
  const none = { burnRateUsdPerDay: null, daysToExhaustion: null, projectedExhaustionAt: null, basedOnEvents: spends.length, windowDays: null };
  if (!spends.length) return none;
  const first = Math.min(...spends.map((e) => Date.parse(e.at)));
  const atMs = Number.isFinite(Date.parse(at)) ? Date.parse(at) : Date.now();
  const windowDays = Math.max((atMs - first) / 86400000, 1 / 24);
  const rate = spends.reduce((s, e) => s + e.deltaUsd, 0) / windowDays;
  if (!(rate > 0)) return none;
  const remaining = Number.isFinite(remainingUsd) ? remainingUsd : 0;
  const days = remaining <= 0 ? 0 : remaining / rate;
  return {
    burnRateUsdPerDay: round(rate),
    daysToExhaustion: round(days),
    projectedExhaustionAt: new Date(atMs + days * 86400000).toISOString(),
    basedOnEvents: spends.length,
    windowDays: round(windowDays),
  };
}
export function forecast(l, at = now()) {
  return forecastFromEvents(l.events, l.budgetUsd - l.spentUsd - reservedUsd(l), at);
}

export function summary(l, projectOpts = null) {
  expireReservations(l); // before reserved/remaining are computed, not after
  const reserved = reservedUsd(l);
  const pct = (n) => (l.budgetUsd > 0 ? round((n / l.budgetUsd) * 100) : null);
  return {
    issueKey: l.issueKey,
    projectKey: l.projectKey || projectKeyOf(l.issueKey),
    budgetUsd: round(l.budgetUsd),
    spentUsd: round(l.spentUsd),
    unreservedUsd: round(l.unreservedUsd || 0),
    unreservedSpend: (l.unreservedUsd || 0) > 0,
    reservedUsd: reserved,
    remainingUsd: round(l.budgetUsd - l.spentUsd - reserved),
    tokens: l.tokens,
    verdict: verdict(l),
    pctUsed: pct(l.spentUsd),
    committedPct: pct(l.spentUsd + reserved),
    // 80% alert: spent + reserved (committed) has reached 80% of budget.
    alert80: l.budgetUsd > 0 && l.spentUsd + reserved >= 0.8 * l.budgetUsd,
    forecast: forecast(l),
    overBudgetAt: l.overBudgetAt || null,
    sessions: Object.keys(l.sessions || {}).length,
    openReservations: (l.reservations || []).filter((r) => r.status === 'open').map((r) => ({ id: r.id, remainingUsd: r.remainingUsd })),
    doneGate: l.gateSeenAt ? 'attached' : 'not-attached',
    gateSeenAt: l.gateSeenAt || null,
    pendingIncreases: (l.increaseRequests || []).filter((r) => r.status === 'pending').length,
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
  return {
    projectKey,
    projectCapUsd: capUsd,
    projectSpentUsd: spentUsd,
    projectReservedUsd: reserved,
    projectCommittedUsd: round(spentUsd + reserved),
    projectRemainingUsd: round(capUsd - spentUsd - reserved),
    projectOverCap: spentUsd > capUsd + 1e-9,
    projectBudgetUsd: sum(all, (l) => l.budgetUsd || 0),
    projectOtherSpentUsd: sum(others, (l) => l.spentUsd || 0),
    projectOtherReservedUsd: sum(others, (l) => reservedUsd(l)),
    projectOtherCommittedUsd: sum(others, (l) => (l.spentUsd || 0) + reservedUsd(l)),
    projectOtherBudgetUsd: sum(others, (l) => l.budgetUsd || 0),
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
  const other = (otherVal, totalVal, cur) => Math.max(0, Number.isFinite(otherVal) ? otherVal : (Number.isFinite(totalVal) ? totalVal - cur : 0));
  const otherSpent = other(p.projectOtherSpentUsd, p.projectSpentUsd, curSpent);
  const otherReserved = other(p.projectOtherReservedUsd, p.projectReservedUsd, curReserved);
  const otherBudget = other(p.projectOtherBudgetUsd, p.projectBudgetUsd, l.budgetUsd || 0);
  const spentUsd = round(otherSpent + curSpent);
  const reserved = round(otherReserved + curReserved);
  const committedUsd = round(spentUsd + reserved);
  return {
    projectKey: p.projectKey || l.projectKey || projectKeyOf(l.issueKey),
    projectCapUsd: capUsd,
    projectSpentUsd: spentUsd,
    projectReservedUsd: reserved,
    projectCommittedUsd: committedUsd,
    projectRemainingUsd: round(capUsd - committedUsd),
    projectOverCap: spentUsd > capUsd + 1e-9,
    projectCommittedOverCap: committedUsd > capUsd + 1e-9,
    projectPctOfCap: capUsd > 0 ? round((committedUsd / capUsd) * 100) : null,
    projectBudgetUsd: round(otherBudget + (l.budgetUsd || 0)),
    projectOtherSpentUsd: round(otherSpent),
    projectOtherReservedUsd: round(otherReserved),
    projectOtherCommittedUsd: round(otherSpent + otherReserved),
    projectOtherBudgetUsd: round(otherBudget),
  };
}
function projectSummaryFields(p) {
  if (!p) return {};
  const { projectCapUsd, projectSpentUsd, projectReservedUsd, projectCommittedUsd, projectRemainingUsd,
    projectOverCap, projectCommittedOverCap, projectPctOfCap, projectBudgetUsd } = p;
  return { projectCapUsd, projectSpentUsd, projectReservedUsd, projectCommittedUsd, projectRemainingUsd,
    projectOverCap, projectCommittedOverCap, projectPctOfCap, projectBudgetUsd };
}
// Refuse a budget RAISE that would pass the project cap: either total project
// budgets would exceed it, or committed spend plus the raise would. Lowering (or
// staying) is always allowed, even while already over the cap.
function projectCapRefusal(l, opts, newBudgetUsd) {
  const p = normalizeProject(opts, l);
  if (!p || !(newBudgetUsd > l.budgetUsd + 1e-9)) return null;
  const allocation = round(p.projectOtherBudgetUsd + newBudgetUsd);
  if (allocation > p.projectCapUsd + 1e-9) {
    return { ok: false, reason: `Raising this budget to ${fmtUsd(newBudgetUsd)} would take total ${p.projectKey} project budgets to ${fmtUsd(allocation)}, beyond the ${fmtUsd(p.projectCapUsd)} project cap. A project admin must raise the project cap first.`, ...summary(l, opts) };
  }
  const delta = round(newBudgetUsd - l.budgetUsd);
  if (p.projectCommittedUsd + delta > p.projectCapUsd + 1e-9) {
    return { ok: false, reason: `Raising this budget by ${fmtUsd(delta)} would pass the ${fmtUsd(p.projectCapUsd)} ${p.projectKey} project cap (project spent + reserved is already ${fmtUsd(p.projectCommittedUsd)}). A project admin must raise the project cap first.`, ...summary(l, opts) };
  }
  return null;
}

const pushEvent = (l, e) => { l.events = [...(l.events || []), e].slice(-MAX_EVENTS); };

// Consume open reservations FIFO as real spend lands.
function consumeReservations(l, usd) {
  let left = usd;
  for (const r of l.reservations) {
    if (left <= 0) break;
    if (r.status !== 'open') continue;
    const take = Math.min(r.remainingUsd, left);
    r.remainingUsd = round(r.remainingUsd - take);
    left = round(left - take);
    if (r.remainingUsd <= 0) r.status = 'consumed';
  }
}

// points: output of parseOtlpMetrics(...).points for ONE issue.
// delta: value is added. cumulative: only growth over the per-(session,metric,type) high-water mark is added.
export function applyPoints(l, points, at = now()) {
  expireReservations(l, at);
  let dUsd = 0, dTok = 0, dups = 0, skipped = 0, mUsd = 0, mTok = 0, mModel = null, mUnreserved = 0, dUnreserved = 0;
  let reservedPool = reservedUsd(l); // spend beyond open reservations is flagged unreserved
  const flagUnreserved = (usd) => { const covered = Math.min(reservedPool, usd); reservedPool = round(reservedPool - covered); const un = round(usd - covered); dUnreserved = round(dUnreserved + un); return un; };
  l.reqSeen = l.reqSeen || [];
  for (const p of points) {
    const s = (l.sessions[p.sessionId] = l.sessions[p.sessionId] || { costUsd: 0, tokens: 0, model: null, at, src: p.source || 'metrics' });
    // A session is fed by ONE source (first seen wins) so enabling both exporters never double counts.
    if ((s.src || 'metrics') !== (p.source || 'metrics')) { skipped++; continue; }
    let incUsd = 0, incTok = 0;
    if (p.source === 'logs') {
      if (l.reqSeen.includes(p.requestId)) { dups++; continue; }
      l.reqSeen = [...l.reqSeen, p.requestId].slice(-MAX_REQ);
      incUsd = Number.isFinite(p.costUsd) ? Math.max(0, p.costUsd) : 0; // NaN must never poison spentUsd
      incTok = Number.isFinite(p.tokens) ? Math.max(0, p.tokens) : 0;
      // One spend event per api_request (exact, with request id).
      if (incUsd > 0 || incTok > 0) { const unreservedUsd = flagUnreserved(incUsd); pushEvent(l, { at, kind: 'spend', requestId: p.requestId, model: p.model || null, deltaUsd: round(incUsd), unreservedUsd, unreserved: unreservedUsd > 0, deltaTokens: incTok, spentUsd: round(l.spentUsd + dUsd + incUsd) }); }
    } else {
      const id = [p.sessionId, p.metric, p.type, p.startNano, p.timeNano, p.value].join('|');
      if (p.timeNano && (l.seen || []).includes(id)) { dups++; continue; }
      let inc;
      if (p.temporality === 'cumulative') {
        const k = `${p.sessionId}|${p.metric}|${p.type}`;
        const prev = l.acc[k] || 0;
        inc = Number.isFinite(p.value) ? Math.max(0, p.value - prev) : 0;
        if (Number.isFinite(p.value)) l.acc[k] = Math.max(prev, p.value);
      } else {
        inc = Number.isFinite(p.value) ? Math.max(0, p.value) : 0;
      }
      if (p.timeNano) l.seen = [...(l.seen || []), id].slice(-MAX_SEEN);
      if (p.metric === 'cost') { incUsd = inc; mUsd += inc; mUnreserved = round(mUnreserved + flagUnreserved(inc)); } else { incTok = inc; mTok += inc; }
      if (p.model && !mModel) mModel = p.model;
    }
    if (p.model) s.model = p.model;
    s.at = at;
    s.costUsd = round(s.costUsd + incUsd);
    s.tokens += incTok;
    dUsd += incUsd;
    dTok += incTok;
  }
  const keys = Object.keys(l.sessions);
  if (keys.length > MAX_SESSIONS) for (const k of keys.sort((a, b) => l.sessions[a].at.localeCompare(l.sessions[b].at)).slice(0, keys.length - MAX_SESSIONS)) delete l.sessions[k];
  dUsd = round(dUsd);
  l.spentUsd = round(l.spentUsd + dUsd);
  l.unreservedUsd = round((l.unreservedUsd || 0) + dUnreserved);
  l.tokens += dTok;
  l.updatedAt = at;
  if (dUsd > 0) consumeReservations(l, dUsd);
  // Metrics carry no per-request identity: one aggregated event per batch.
  if (mUsd > 0 || mTok > 0) pushEvent(l, { at, kind: 'spend', deltaUsd: round(mUsd), unreservedUsd: mUnreserved, unreserved: mUnreserved > 0, deltaTokens: mTok, spentUsd: l.spentUsd, model: mModel });
  const wasOver = Boolean(l.overBudgetAt);
  syncOverBudget(l, at);
  return { deltaUsd: dUsd, unreservedUsd: dUnreserved, deltaTokens: dTok, duplicates: dups, skippedOtherSource: skipped, crossedOverBudget: !wasOver && Boolean(l.overBudgetAt) };
}

// Strict amount: a finite number or a non-blank numeric string. null/''/whitespace/true/[] -> NaN (never coerced to 0/1).
const toAmount = (x) => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '') ? Number(x) : NaN);

export function reserve(l, amountUsd, who = 'agent', opts = null) { expireReservations(l);
  const amount = toAmount(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'amountUsd must be a positive number', ...summary(l, opts) };
  const project = normalizeProject(opts, l);
  if (project && amount > project.projectRemainingUsd + 1e-9) {
    return { ok: false, reason: `requested ${fmtUsd(amount)} but the ${project.projectKey} project cap allows only ${fmtUsd(Math.max(0, project.projectRemainingUsd))} more (project spent + reserved ${fmtUsd(project.projectCommittedUsd)} of the ${fmtUsd(project.projectCapUsd)} cap). Do not spend; a project admin must raise the project cap.`, ...summary(l, opts) };
  }
  const free = l.budgetUsd - l.spentUsd - reservedUsd(l);
  if (amount > free + 1e-9) {
    return { ok: false, reason: `requested ${fmtUsd(amount)} but only ${fmtUsd(Math.max(0, free))} is unreserved. Do not spend; call request_increase and wait for a human to approve.`, ...summary(l, opts) };
  }
  const r = { id: nextId(l, 'res', l.reservations), amountUsd: amount, remainingUsd: amount, who, status: 'open', at: now() };
  l.reservations = [...(l.reservations || []), r].slice(-100);
  l.updatedAt = r.at;
  pushEvent(l, { at: r.at, kind: 'reserve', who, amountUsd: amount, id: r.id });
  return { ok: true, reservationId: r.id, reservedNowUsd: amount, ...summary(l, opts) };
}

export function release(l, id, who = 'agent', opts = null) {
  expireReservations(l); // an expired reservation is already freed; releasing it must not double-count
  const r = (l.reservations || []).find((x) => x.id === id && x.status === 'open');
  if (!r) return { ok: false, reason: 'no open reservation with that id', ...summary(l, opts) };
  const freed = r.remainingUsd;
  r.status = 'released';
  r.remainingUsd = 0;
  l.updatedAt = now();
  pushEvent(l, { at: l.updatedAt, kind: 'release', who, amountUsd: freed, id });
  return { ok: true, releasedUsd: freed, ...summary(l, opts) };
}

export function requestIncrease(l, amountUsd, reason = '', who = 'agent', opts = null) {
  const amount = toAmount(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'amountUsd must be a positive number', ...summary(l, opts) };
  if (amount > MAX_INCREASE_USD) return { ok: false, reason: `one increase request is capped at ${fmtUsd(MAX_INCREASE_USD)}; ask for less, or a project admin can set a larger budget directly`, ...summary(l, opts) };
  // A generic label can never be a verified identity, whatever the caller claims;
  // a real accountId is verified unless the caller says it was not authenticated.
  const identityVerified = !isGenericIdentity(who) && opts?.identityVerified !== false;
  const req = { id: nextId(l, 'inc', l.increaseRequests), amountUsd: amount, reason: String(reason).slice(0, 500), who, identityVerified, status: 'pending', at: now() };
  l.increaseRequests = [...(l.increaseRequests || []), req].slice(-50);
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
  l.updatedAt = now();
  syncOverBudget(l, l.updatedAt); // lowering below spent is also an over-budget crossing
  pushEvent(l, { at: l.updatedAt, kind: 'budget', who, amountUsd: l.budgetUsd });
  return { ok: true, ...summary(l, opts) };
}

// Human-only path: wired to the issue panel / dashboard resolvers, deliberately NOT exposed over MCP.
// amountUsd (optional) = partial approval: grant less than requested (never more). Omitted = full amount.
// opts: { approverIsAdmin?: boolean, project?: projectCapInfo } — the resolver
// passes the real ADMINISTER_PROJECTS result; it is never taken from a payload.
export function approveIncrease(l, id, approver = 'human', amountUsd, opts = {}) {
  const req = (l.increaseRequests || []).find((r) => r.id === id && r.status === 'pending');
  if (!req) return { ok: false, reason: 'no pending request with that id', ...summary(l, opts) };
  if (isGenericIdentity(approver)) return { ok: false, reason: 'Approving needs a verified Jira account; a generic or missing identity cannot approve.', ...summary(l, opts) };
  // No self-approval: whoever asked (recorded accountId on the Rovo path) cannot be the approver.
  if (req.who === approver) return { ok: false, reason: 'You requested this increase, so another human must approve it.', ...summary(l, opts) };
  // Unverified requester (generic label / no accountId): the approver might be the
  // same person behind a fallback identity, so only a project admin may approve.
  const approverIsAdmin = opts?.approverIsAdmin === true || opts?.isAdmin === true || opts?.admin === true;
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
  if (l.budgetUsd + granted > MAX_BUDGET_USD) return { ok: false, reason: `approving would take the budget past the ${fmtUsd(MAX_BUDGET_USD)} cap`, ...summary(l, opts) };
  const capRefusal = projectCapRefusal(l, opts, round(l.budgetUsd + granted));
  if (capRefusal) return capRefusal;
  req.status = 'approved';
  req.approvedBy = approver;
  req.approvedUsd = granted;
  req.partial = granted < req.amountUsd;
  l.budgetUsd = round(l.budgetUsd + granted);
  l.updatedAt = now();
  syncOverBudget(l, l.updatedAt);
  pushEvent(l, { at: l.updatedAt, kind: 'approve', who: approver, amountUsd: granted, requestedUsd: req.amountUsd, partial: req.partial, requestIdentityVerified: increaseIdentityVerified(req), approverIsAdmin, id });
  return { ok: true, approved: req, grantedUsd: granted, partial: req.partial, ...summary(l, opts) };
}

// Human-only: refuse a pending increase. Budget is untouched; the request leaves the queue.
export function rejectIncrease(l, id, rejecter = 'human', reason = '') {
  const req = (l.increaseRequests || []).find((r) => r.id === id && r.status === 'pending');
  if (!req) return { ok: false, reason: 'no pending request with that id', ...summary(l) };
  req.status = 'rejected';
  req.rejectedBy = rejecter;
  if (reason) req.rejectReason = String(reason).slice(0, 500);
  l.updatedAt = now();
  pushEvent(l, { at: l.updatedAt, kind: 'reject', who: rejecter, amountUsd: req.amountUsd, id });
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
    const remainingUsd = capUsd === null ? null : round(capUsd - spentUsd - reserved);
    return {
      projectKey,
      capUsd,
      issues: rows.length,
      budgetUsd: round(rows.reduce((s, l) => s + l.budgetUsd, 0)),
      spentUsd,
      reservedUsd: reserved,
      remainingUsd,
      pctOfCap: capUsd > 0 ? round(((spentUsd + reserved) / capUsd) * 100) : null,
      alert80: capUsd > 0 && spentUsd + reserved >= 0.8 * capUsd,
      overCap: capUsd !== null && spentUsd > capUsd,
      pendingIncreases: rows.reduce((s, l) => s + (l.increaseRequests || []).filter((r) => r.status === 'pending').length, 0),
      forecast: capUsd === null
        ? { burnRateUsdPerDay: null, daysToExhaustion: null, projectedExhaustionAt: null, basedOnEvents: 0, windowDays: null }
        : forecastFromEvents(rows.flatMap((l) => l.events || []), remainingUsd, at),
    };
  });
}

// CSV export data: accepts ledgers or dashboard summary rows (title/status carried through when present).
const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function exportCsv(rows) {
  const cols = ['issueKey', 'projectKey', 'title', 'status', 'budgetUsd', 'spentUsd', 'reservedUsd', 'unreservedUsd', 'remainingUsd', 'tokens', 'verdict', 'pctUsed', 'alert80', 'pendingIncreases', 'updatedAt'];
  const lines = [cols.join(',')];
  for (const r of rows || []) {
    const s = r && Array.isArray(r.events) && Array.isArray(r.increaseRequests) ? summary(r) : r; // ledger -> summary; summary row as-is
    lines.push(cols.map((c) => csvCell(c === 'title' ? (r.title ?? '') : c === 'status' ? (r.status ?? '') : s[c])).join(','));
  }
  return `${lines.join('\n')}\n`;
}
export const ledgersToCsv = exportCsv;
