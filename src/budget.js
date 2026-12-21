// Pure budget logic — no Forge imports, unit-tested locally (npm test).
export const DEFAULT_BUDGET_USD = 5;
const MAX_EVENTS = 50;
const MAX_SEEN = 300;
const MAX_REQ = 400;
const MAX_SESSIONS = 40;
const round = (n) => Math.round(n * 1e8) / 1e8;
const now = () => new Date().toISOString();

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
    updatedAt: null,
  };
}

export const reservedUsd = (l) => round((l.reservations || []).filter((r) => r.status === 'open').reduce((s, r) => s + r.remainingUsd, 0));

export function verdict(l) {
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
  let dUsd = 0, dTok = 0, dups = 0, skipped = 0;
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
      if (p.metric === 'cost') incUsd = inc; else incTok = inc;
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
  if (dUsd > 0 || dTok > 0) pushEvent(l, { at, kind: 'spend', deltaUsd: dUsd, deltaTokens: dTok, spentUsd: l.spentUsd, model: points.find((p) => p.model)?.model || null });
  return { deltaUsd: dUsd, deltaTokens: dTok, duplicates: dups, skippedOtherSource: skipped };
}

export function reserve(l, amountUsd, who = 'agent') {
  const amount = Number(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'amountUsd must be a positive number', ...summary(l) };
  const free = l.budgetUsd - l.spentUsd - reservedUsd(l);
  if (amount > free + 1e-9) {
    return { ok: false, reason: `requested $${amount.toFixed(2)} but only $${Math.max(0, free).toFixed(2)} is unreserved. Do not spend; call request_increase and wait for a human to approve.`, ...summary(l) };
  }
  const r = { id: `res-${(l.reservations || []).length + 1}`, amountUsd: amount, remainingUsd: amount, who, status: 'open', at: now() };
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
  const amount = Number(amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'amountUsd must be a positive number', ...summary(l) };
  const req = { id: `inc-${(l.increaseRequests || []).length + 1}`, amountUsd: amount, reason: String(reason).slice(0, 500), who, status: 'pending', at: now() };
  l.increaseRequests = [...(l.increaseRequests || []), req].slice(-50);
  pushEvent(l, { at: req.at, kind: 'increase-request', who, amountUsd: amount, id: req.id });
  l.updatedAt = req.at;
  return { ok: true, request: req, note: 'A human approves this in the Burnrate panel on the issue. Agents cannot approve their own increase.', ...summary(l) };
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
