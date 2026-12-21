// Pure webtrigger request handlers (OTLP ingest + MCP) — Forge request shape in, {statusCode, headers, body} out.
import crypto from 'node:crypto';
import { parseOtlp } from './otel.js';
import { applyPoints, summary } from './budget.js';
import { handleMcpBody, ISSUE_KEY_RE } from './mcp.js';

export const SECRET_HEADER = 'x-burnrate-secret';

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

// Shared secret from the Forge env var BURNRATE_SECRET (forge variables set --encrypt BURNRATE_SECRET <value>).
// Accepted as `x-burnrate-secret: <s>` or `Authorization: Bearer <s>`. Fails CLOSED when no secret is configured.
export function checkSecret(request, secret) {
  if (!secret) return { ok: false, status: 503, reason: 'BURNRATE_SECRET is not configured on this installation' };
  let given = header(request, SECRET_HEADER);
  const auth = header(request, 'authorization');
  if (!given && auth && /^Bearer /i.test(auth)) given = auth.slice(7).trim();
  if (!given) return { ok: false, status: 401, reason: `missing ${SECRET_HEADER} header` };
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(String(secret)).digest();
  return crypto.timingSafeEqual(a, b) ? { ok: true } : { ok: false, status: 401, reason: 'bad secret' };
}

// OTLP/HTTP JSON ingest. Issue key: resource/datapoint attribute burnrate.issue (OTEL_RESOURCE_ATTRIBUTES),
// falling back to a /ISSUE-KEY userPath suffix or ?issue= query parameter.
export async function handleIngest(request, deps, secret) {
  const auth = checkSecret(request, secret);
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
    if (!byIssue.has(k)) byIssue.set(k, []);
    byIssue.get(k).push(p);
  }
  const results = [];
  try {
    for (const [issueKey, pts] of byIssue) {
      const run = async (ledger) => { const applied = applyPoints(ledger, pts); return { value: { ...applied, ...summary(ledger) } }; };
      results.push(deps.transact ? await deps.transact(issueKey, run)
        : await (async () => { const l = await deps.load(issueKey); const v = await run(l); await deps.save(l); return v.value; })());
    }
  } catch (e) {
    // Lock contention / KVS outage: 503 so the OTel exporter retries the batch.
    // Dedupe (request_id / datapoint id) makes the retry safe even if an earlier
    // issue in this payload was already applied.
    return reply(503, { error: `ledger unavailable, retry (${String(e?.message || e)})` });
  }
  return reply(200, { ok: true, results });
}

export async function handleMcpRequest(request, deps, secret) {
  const auth = checkSecret(request, secret);
  if (!auth.ok) return reply(auth.status, { error: auth.reason });
  if (request.method === 'GET' || request.method === 'DELETE') return { statusCode: 405, headers: { Allow: ['POST'], 'Content-Type': ['application/json'] }, body: JSON.stringify({ error: 'stateless server: POST JSON-RPC only' }) };
  const { status, body } = await handleMcpBody(request.body, deps);
  return reply(status, body);
}
