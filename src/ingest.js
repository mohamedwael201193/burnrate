// Pure webtrigger request handlers (OTLP ingest + MCP) — Forge request shape in, {statusCode, headers, body} out.
import { hashSecret, secretMatches, secretProject } from './secret.js';
import { parseOtlp } from './otel.js';
import { applyPoints, fmtUsd, projectKeyOf, recordStop, refusal, reportedUsd, summary, verdict } from './budget.js';
import { acceptReceipt } from './provider.js';
import { redeemTicket, sessionTag } from './ticket.js';
import { handleMcpBody, loadProjectCapInfo, ISSUE_KEY_RE } from './mcp.js';

export const SECRET_HEADER = 'x-burnrate-secret';
export const TICKET_HEADER = 'x-burnrate-ticket';
export const ACTOR_HEADER = 'x-burnrate-actor';

export const reply = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': ['application/json'] },
  body: obj === null ? '' : JSON.stringify(obj),
});

const header = (request, name) => {
  for (const [k, v] of Object.entries(request.headers || {})) {
    if (k.toLowerCase() === name) return Array.isArray(v) ? v[0] : v;
  }
  return undefined;
};

// The agent secret (src/secret.js), accepted as `x-burnrate-secret: <s>` or `Authorization: Bearer <s>`.
// `secret` is what stands behind it: a function (projectKey) -> stored SHA-256 or null (src/index.js), or one secret as text
// for the offline harnesses. -> { ok: true, projectKey } or { ok: false, status, reason }.
// Every refusal is the same 401, so nobody learns which projects have a secret. Storage that fails is a 503: retry.
export async function checkSecret(request, secret) {
  let given = header(request, SECRET_HEADER);
  const auth = header(request, 'authorization');
  if (!given && auth && /^Bearer /i.test(auth)) given = auth.slice(7).trim();
  if (!given) return { ok: false, status: 401, reason: `missing ${SECRET_HEADER} header` };
  const projectKey = secretProject(given);
  let hash = null;
  try { if (projectKey) hash = typeof secret === 'function' ? await secret(projectKey) : hashSecret(secret); }
  catch (e) { return { ok: false, status: 503, reason: `the agent secret could not be checked, retry (${String(e?.message || e)})` }; }
  return projectKey && secretMatches(String(given), hash) ? { ok: true, projectKey }
    : { ok: false, status: 401, reason: 'bad secret. A site admin makes one per project in Burnrate Setup, step 1' };
}
// Outside the secret's project nothing is read or written, and the answer does not depend on whether the issue exists.
export const outOfScope = (issueKey, projectKey) => (projectKeyOf(issueKey) === projectKey ? null
  : refusal('PROJECT_NOT_ALLOWED', `This secret is for project ${projectKey}, so it cannot be used for ${issueKey}.`));

// OTLP/HTTP JSON ingest. Issue key: resource/datapoint attribute burnrate.issue (OTEL_RESOURCE_ATTRIBUTES),
// falling back to a /ISSUE-KEY userPath suffix or ?issue= query parameter.
export async function handleIngest(request, deps, secret) {
  const auth = await checkSecret(request, secret);
  if (!auth.ok) return reply(auth.status, { error: auth.reason });
  if (request.method && request.method !== 'POST') return reply(405, { error: 'POST OTLP http/json metrics here' });
  let payload;
  try { payload = JSON.parse(request.body || '{}'); } catch (e) { return reply(400, { error: 'body is not JSON (set OTEL_EXPORTER_OTLP_METRICS_PROTOCOL=http/json)' }); }
  const { points } = parseOtlp(payload);
  if (points.length > 5000) return reply(413, { error: 'too many datapoints in one payload (max 5000); shorten the export interval' });
  if (!points.length) return reply(200, { ok: true, note: 'no claude_code.api_request log events or cost/token metric datapoints in payload' });
  const fallback = (request.userPath || '').replace(/^\//, '').split('/')[0] || request.queryParameters?.issue?.[0] || null;
  const byIssue = new Map();
  for (const p of points) {
    const k = p.issueKey || fallback;
    if (!k) return reply(400, { error: 'no issue key: set OTEL_RESOURCE_ATTRIBUTES=jira.issue=BURN-1 (or burnrate.issue)' });
    if (!ISSUE_KEY_RE.test(k)) return reply(400, { error: `invalid issue key ${JSON.stringify(k)}` });
    const no = outOfScope(k, auth.projectKey); // before anything in the payload is applied
    if (no) return reply(403, { error: no.reason, ...no });
    if (!byIssue.has(k)) byIssue.set(k, []);
    byIssue.get(k).push(p);
  }
  // Read before anything is written: without the policy, cost cannot be sorted into spent and held.
  let policy = {};
  try { if (typeof deps.getSettings === 'function') { const s = await deps.getSettings(); policy = { ticketsRequired: s?.ticketsRequired === true, maxPointUsd: s?.maxPointUsd }; } }
  catch (e) { return reply(503, { error: `settings unavailable, retry (${String(e?.message || e)})` }); }
  const ticket = String(header(request, TICKET_HEADER) || '').trim();
  const actor = String(header(request, ACTOR_HEADER) || '').trim();
  const results = [];
  try {
    for (const [issueKey, pts] of byIssue) {
      for (const p of pts) p.sessionTag = p.sessionId && p.sessionId !== 'unknown' ? sessionTag(p.sessionId) : null;
      const run = async (ledger) => {
        const at = new Date().toISOString();
        let refusedCode = null;
        if (ticket) {
          // One ticket binds one session: the first in the payload. Any other is reusing it.
          const first = pts.find((p) => p.sessionTag);
          const redeemed = redeemTicket(ledger, { ticket, sessionId: first?.sessionId, actor }, at);
          if (!redeemed.ok) refusedCode = redeemed.code;
          else if (pts.some((p) => p.sessionTag !== first.sessionTag)) refusedCode = 'TICKET_REUSED';
        }
        const applied = applyPoints(ledger, pts, at, { ...policy, refusedCode });
        // heldUsd here is what this payload added, like deltaUsd; the rows in `held` are the issue's total.
        return { value: { ...applied, ...summary(ledger), heldUsd: applied.heldUsd } };
      };
      results.push(deps.transact ? await deps.transact(issueKey, run)
        : await (async () => { const l = await deps.load(issueKey); const v = await run(l); await deps.save(l); return v.value; })());
    }
  } catch (e) {
    // Lock contention / KVS outage: 503 so the OTel exporter retries the batch.
    // Dedupe (request_id / datapoint id) makes the retry safe even if an earlier
    // issue in this payload was already applied.
    return reply(503, { error: `ledger unavailable, retry (${String(e?.message || e)})` });
  }
  // 403 (which OTLP exporters do not retry) only when nothing at all got in and something was turned away.
  const code = results.flatMap((r) => r.refused)[0]?.code;
  if (code && !results.some((r) => r.accepted > 0)) {
    return reply(403, { error: `reported cost was held, not counted as spend: ${code}`, code, results });
  }
  return reply(200, { ok: true, results });
}

// Ticket redemption on its own, before any cost is reported: POST {issueKey, ticket, sessionId, actor} to
// <mcp webtrigger URL>/burnrate/ticket, with the same agent secret as the stop record.
export const TICKET_PATH = 'burnrate/ticket';
export async function handleTicket(request, deps, secret) {
  const auth = await checkSecret(request, secret);
  if (!auth.ok) return reply(auth.status, { error: auth.reason });
  if (request.method && request.method !== 'POST') return reply(405, { error: 'POST {issueKey, ticket, sessionId, actor} here' });
  let payload;
  try { payload = JSON.parse(request.body || '{}'); } catch { return reply(400, { error: 'body is not JSON' }); }
  const issueKey = payload?.issueKey;
  if (typeof issueKey !== 'string' || !ISSUE_KEY_RE.test(issueKey)) return reply(400, { ...refusal('INVALID_ISSUE_KEY', 'issueKey must look like BURN-1') });
  const no = outOfScope(issueKey, auth.projectKey);
  if (no) return reply(403, no);
  const run = async (l) => ({ value: redeemTicket(l, { ticket: payload.ticket, sessionId: payload.sessionId, actor: payload.actor }) });
  try {
    const value = deps.transact ? await deps.transact(issueKey, run)
      : await (async () => { const l = await deps.load(issueKey); const r = await run(l); await deps.save(l); return r.value; })();
    return reply(value.ok ? 200 : 403, value);
  } catch (e) {
    return reply(503, { error: `ledger unavailable, retry (${String(e?.message || e)})` });
  }
}

// Hook stop record: POST {issueKey, tool} to <mcp webtrigger URL>/burnrate/stop
// (Forge userPath on the existing mcp-endpoint webtrigger — no new module, no
// new env var, no reinstall). Same agent secret as MCP/ingest. The hook sends
// only the tool name; spent/budget are stamped from the ledger, and a stop is
// recorded only while the issue really is over budget, unconfigured, or over
// its project cap — a within-budget POST records nothing.
export const STOP_PATH = 'burnrate/stop';
export async function handleStop(request, deps, secret) {
  const auth = await checkSecret(request, secret);
  if (!auth.ok) return reply(auth.status, { error: auth.reason });
  if (request.method && request.method !== 'POST') return reply(405, { error: 'POST {issueKey, tool} here' });
  let payload;
  try { payload = JSON.parse(request.body || '{}'); } catch { return reply(400, { error: 'body is not JSON' }); }
  const issueKey = payload?.issueKey;
  if (typeof issueKey !== 'string' || !ISSUE_KEY_RE.test(issueKey)) return reply(400, { error: 'issueKey must look like BURN-1' });
  const no = outOfScope(issueKey, auth.projectKey);
  if (no) return reply(403, { error: no.reason, ...no });
  const run = async (l) => {
    const { project } = await loadProjectCapInfo(deps, issueKey, l);
    const v = verdict(l);
    const projectOver = Boolean(project && (project.projectOverCap || project.projectCommittedUsd > project.projectCapUsd + 1e-9));
    if (v !== 'over' && v !== 'unconfigured' && !projectOver) {
      return { value: { ok: true, recorded: false, reason: `${issueKey} is within budget, so no stop was recorded.`, ...summary(l, project) } };
    }
    const reason = v === 'unconfigured' ? 'unconfigured' : v === 'over' ? 'over-budget' : 'project-cap';
    const out = recordStop(l, { tool: payload?.tool, reason });
    return { value: { ok: true, recorded: out.recorded, deduped: out.deduped, stop: out.stop, ...summary(l, project) } };
  };
  try {
    const value = deps.transact ? await deps.transact(issueKey, run)
      : await (async () => { const l = await deps.load(issueKey); const r = await run(l); await deps.save(l); return r.value; })();
    return reply(200, value);
  } catch (e) {
    return reply(503, { error: `ledger unavailable, retry (${String(e?.message || e)})` });
  }
}

// Provider receipt: POST {receipt, signature} to <mcp webtrigger URL>/burnrate/receipt. Its signature is what lets it in; the
// agent secret is not asked for and would not help, because agents' machines hold it.
export const RECEIPT_PATH = 'burnrate/receipt';
export async function handleReceipt(request, deps) {
  if (request.method && request.method !== 'POST') return reply(405, { error: 'POST {receipt, signature} here' });
  if (!deps.provider) return reply(503, { ok: false, code: 'NO_PROVIDER_KEY', reason: 'Provider receipts are not available here.' });
  let body;
  try { body = JSON.parse(request.body || '{}'); } catch { return reply(400, { ok: false, code: 'BAD_RECEIPT', reason: 'body is not JSON' }); }
  // Said on the issue once per discrepancy. It may already be Done: the log can arrive after the work was closed.
  const say = async (issueKey) => {
    try {
      const l = await deps.load(issueKey);
      await deps.jira?.comment?.(issueKey, `Burnrate: agents reported ${fmtUsd(reportedUsd(l))} on ${issueKey}, and the provider's signed usage receipt shows ${fmtUsd(l.verified.usd)}. Done is refused until a person counts the difference: open the Burnrate panel on ${issueKey} and choose Confirm spend.`);
    } catch { /* a comment never fails a receipt */ }
  };
  try {
    const { status, body: out } = await acceptReceipt(body, deps, { say });
    return reply(status, out);
  } catch (e) {
    return reply(503, { ok: false, code: 'RETRY', reason: `ledger unavailable, retry (${String(e?.message || e)})` });
  }
}

export async function handleMcpRequest(request, deps, secret) {
  // burnrate/stop userPath on the same webtrigger: the hook's denial record.
  const userPath = String(request.userPath || '').replace(/^\/+|\/+$/g, '');
  if (userPath === STOP_PATH) return handleStop(request, deps, secret);
  if (userPath === RECEIPT_PATH) return handleReceipt(request, deps);
  if (userPath === TICKET_PATH) return handleTicket(request, deps, secret);
  const auth = await checkSecret(request, secret);
  if (!auth.ok) return reply(auth.status, { error: auth.reason });
  if (request.method === 'GET' || request.method === 'DELETE') return { statusCode: 405, headers: { Allow: ['POST'], 'Content-Type': ['application/json'] }, body: JSON.stringify({ error: 'stateless server: POST JSON-RPC only' }) };
  const { status, body } = await handleMcpBody(request.body, deps, auth.projectKey);
  return reply(status, body);
}
