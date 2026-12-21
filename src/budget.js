// Pure budget logic — no Forge imports, unit-tested locally (npm test).
export const DEFAULT_BUDGET_USD = 5;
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
    budgetUsd,
    spentUsd: 0,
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
  };
}

export const RESERVATION_TTL_MS = 2*60*60*1000;
export function expireReservations(l, at = now()) {
  let n=0; for (const x of l.reservations||[]) if (x.status==='open' && Date.parse(at)-Date.parse(x.at)>RESERVATION_TTL_MS) { x.status='expired'; x.remainingUsd=0; n++; }
  if(n) pushEvent(l,{at,kind:'expire',count:n}); return n;
}
export const reservedUsd = (l) => round((l.reservations || []).filter((r) => r.status === 'open').reduce((s, r) => s + r.remainingUsd, 0));

export function verdict(l) { expireReservations(l);
  if (l.spentUsd > l.budgetUsd) return 'over';
  if (l.spentUsd + reservedUsd(l) > l.budgetUsd) return 'at-risk';
  return 'within';
}

export function summary(l) {
  const reserved = reservedUsd(l);
  return {
    issueKey: l.issueKey,
    budgetUsd: round(l.budgetUsd),
    spentUsd: round(l.spentUsd),
    reservedUsd: reserved,
    remainingUsd: round(l.budgetUsd - l.spentUsd - reserved),
    tokens: l.tokens,
    verdict: verdict(l),
    sessions: Object.keys(l.sessions || {}).length,
    openReservations: (l.reservations || []).filter((r) => r.status === 'open').map((r) => ({ id: r.id, remainingUsd: r.remainingUsd })),
    doneGate: l.gateSeenAt ? 'attached' : 'not-attached',
    gateSeenAt: l.gateSeenAt || null,
    pendingIncreases: (l.increaseRequests || []).filter((r) => r.status === 'pending').length,
    updatedAt: l.updatedAt,
  };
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
  let dUsd = 0, dTok = 0, dups = 0, skipped = 0, mUsd = 0, mTok = 0, mModel = null;
  l.reqSeen = l.reqSeen || [];
  for (const p of points) {
    const s = (l.sessions[p.sessionId] = l.sessions[p.sessionId] || { costUsd: 0, tokens: 0, model: null, at, src: p.source || 'metrics' });
    // A session is fed by ONE source (first seen wins) so enabling both exporters never double counts.
    if ((s.src || 'metrics') !== (p.source || 'metrics')) { skipped++; continue; }
    let incUsd = 0, incTok = 0;
    if (p.source === 'logs') {
      if (l.reqSeen.includes(p.requestId)) { dups++; continue; }
      l.reqSeen = [...l.reqSeen, p.requestId].slice(-MAX_REQ);
      incUsd = Math.max(0, p.costUsd);
      incTok = Math.max(0, p.tokens);
      // One spend event per api_request (exact, with request id).
      if (incUsd > 0 || incTok > 0) pushEvent(l, { at, kind: 'spend', requestId: p.requestId, model: p.model || null, deltaUsd: round(incUsd), deltaTokens: incTok, spentUsd: round(l.spentUsd + dUsd + incUsd) });
    } else {
      const id = [p.sessionId, p.metric, p.type, p.startNano, p.timeNano, p.value].join('|');
      if (p.timeNano && (l.seen || []).includes(id)) { dups++; continue; }
      let inc;
      if (p.temporality === 'cumulative') {
        const k = `${p.sessionId}|${p.metric}|${p.type}`;
        const prev = l.acc[k] || 0;
        inc = Math.max(0, p.value - prev);
        l.acc[k] = Math.max(prev, p.value);
      } else {
        inc = Math.max(0, p.value);
      }
      if (p.timeNano) l.seen = [...(l.seen || []), id].slice(-MAX_SEEN);
      if (p.metric === 'cost') { incUsd = inc; mUsd += inc; } else { incTok = inc; mTok += inc; }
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
  l.tokens += dTok;
  l.updatedAt = at;
  if (dUsd > 0) consumeReservations(l, dUsd);
  // Metrics carry no per-request identity: one aggregated event per batch.
  if (mUsd > 0 || mTok > 0) pushEvent(l, { at, kind: 'spend', deltaUsd: round(mUsd), deltaTokens: mTok, spentUsd: l.spentUsd, model: mModel });
  return { deltaUsd: dUsd, deltaTokens: dTok, duplicates: dups, skippedOtherSource: skipped };
}

// Strict amount: a finite number or a non-blank numeric string. null/''/whitespace/true/[] -> NaN (never coerced to 0/1).
const toAmount = (x) => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '') ? Number(x) : NaN);

export function reserve(l, amountUsd, who = 'agent') { expireReservations(l);
  const amount = toAmount(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'amountUsd must be a positive number', ...summary(l) };
  const free = l.budgetUsd - l.spentUsd - reservedUsd(l);
  if (amount > free + 1e-9) {
    return { ok: false, reason: `requested ${fmtUsd(amount)} but only ${fmtUsd(Math.max(0, free))} is unreserved. Do not spend; call request_increase and wait for a human to approve.`, ...summary(l) };
  }
  const r = { id: nextId(l, 'res', l.reservations), amountUsd: amount, remainingUsd: amount, who, status: 'open', at: now() };
  l.reservations = [...(l.reservations || []), r].slice(-100);
  l.updatedAt = r.at;
  pushEvent(l, { at: r.at, kind: 'reserve', who, amountUsd: amount, id: r.id });
  return { ok: true, reservationId: r.id, reservedNowUsd: amount, ...summary(l) };
}

export function release(l, id, who = 'agent') {
  const r = (l.reservations || []).find((x) => x.id === id && x.status === 'open');
  if (!r) return { ok: false, reason: 'no open reservation with that id', ...summary(l) };
  const freed = r.remainingUsd;
  r.status = 'released';
  r.remainingUsd = 0;
  l.updatedAt = now();
  pushEvent(l, { at: l.updatedAt, kind: 'release', who, amountUsd: freed, id });
  return { ok: true, releasedUsd: freed, ...summary(l) };
}

export function requestIncrease(l, amountUsd, reason = '', who = 'agent') {
  const amount = toAmount(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'amountUsd must be a positive number', ...summary(l) };
  const req = { id: nextId(l, 'inc', l.increaseRequests), amountUsd: amount, reason: String(reason).slice(0, 500), who, status: 'pending', at: now() };
  l.increaseRequests = [...(l.increaseRequests || []), req].slice(-50);
  pushEvent(l, { at: req.at, kind: 'increase-request', who, amountUsd: amount, id: req.id });
  l.updatedAt = req.at;
  return { ok: true, request: req, note: 'A human approves this in the Burnrate panel on the issue. Agents cannot approve their own increase.', ...summary(l) };
}

// Human-only: set the budget and record who did it (wired to the panel resolver, not MCP).
export function setBudget(l, budgetUsd, who = 'human') {
  const v = toAmount(budgetUsd);
  if (!Number.isFinite(v) || v < 0) return { ok: false, reason: 'budget must be a number >= 0', ...summary(l) };
  l.budgetUsd = round(v);
  l.updatedAt = now();
  pushEvent(l, { at: l.updatedAt, kind: 'budget', who, amountUsd: l.budgetUsd });
  return { ok: true, ...summary(l) };
}

// Human-only path: wired to the issue panel resolver, deliberately NOT exposed over MCP.
export function approveIncrease(l, id, approver = 'human') {
  const req = (l.increaseRequests || []).find((r) => r.id === id && r.status === 'pending');
  if (!req) return { ok: false, reason: 'no pending request with that id', ...summary(l) };
  req.status = 'approved';
  req.approvedBy = approver;
  l.budgetUsd = round(l.budgetUsd + req.amountUsd);
  l.updatedAt = now();
  pushEvent(l, { at: l.updatedAt, kind: 'approve', who: approver, amountUsd: req.amountUsd, id });
  return { ok: true, approved: req, ...summary(l) };
}
