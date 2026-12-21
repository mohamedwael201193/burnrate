// Parse OTLP http/json metrics (as exported by Claude Code) into spend points.
// Metric names/attrs verified against a real capture: test/fixtures/otlp-real-cost.json
//   claude_code.cost.usage  (USD, attrs: session.id, model, ...)
//   claude_code.token.usage (tokens, attr type = input|output|cacheRead|cacheCreation)
// aggregationTemporality: 1 = DELTA (Claude Code default), 2 = CUMULATIVE.
export const COST = 'claude_code.cost.usage';
export const TOKENS = 'claude_code.token.usage';
export const API_REQUEST = 'claude_code.api_request';

function attrs(list = []) {
  const out = {};
  for (const a of list) {
    const v = a.value || {};
    out[a.key] = v.stringValue ?? v.intValue ?? v.doubleValue ?? v.boolValue ?? null;
  }
  return out;
}
const num = (dp) => Number(dp.asDouble ?? dp.asInt ?? 0);

// Log events (OTEL_LOGS_EXPORTER=otlp): one `claude_code.api_request` record per API call with cost_usd +
// request_id → exact, idempotent accounting (verified: test/fixtures/otlp-real-logs.json).
export function parseOtlpLogs(payload) {
  const points = [];
  for (const rl of payload?.resourceLogs || []) {
    const ra = attrs(rl.resource?.attributes);
    for (const sl of rl.scopeLogs || []) {
      for (const r of sl.logRecords || []) {
        const name = r.body?.stringValue;
        const a = attrs(r.attributes);
        if (name !== API_REQUEST && a['event.name'] !== 'api_request') continue;
        if (a.cost_usd == null) continue;
        points.push({
          source: 'logs',
          issueKey: a['jira.issue'] || ra['jira.issue'] || a['burnrate.issue'] || ra['burnrate.issue'] || null,
          sessionId: a['session.id'] || 'unknown',
          // Identity only from fields actually present: request_id, else the
          // timestamp+sequence pair. Neither -> null, and applyPoints counts
          // the spend without deduping (never a shared 'undefined|undefined').
          requestId: a.request_id || (a['event.timestamp'] != null && a['event.sequence'] != null
            ? `${a['event.timestamp']}|${a['event.sequence']}` : null),
          model: a.model || null,
          costUsd: Number(a.cost_usd) || 0,
          tokens: ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens'].reduce((t, k) => t + (Number(a[k]) || 0), 0),
        });
      }
    }
  }
  return points;
}

export function parseOtlpMetrics(payload) {
  const points = [];
  for (const rm of payload?.resourceMetrics || []) {
    const ra = attrs(rm.resource?.attributes);
    for (const sm of rm.scopeMetrics || []) {
      for (const m of sm.metrics || []) {
        if (m.name !== COST && m.name !== TOKENS) continue;
        const sum = m.sum || m.gauge;
        if (!sum) continue;
        // Missing temporality is treated as cumulative (OTLP UNSPECIFIED) — the never-double-counting choice.
        const temporality = sum.aggregationTemporality === 1 || sum.aggregationTemporality === 'AGGREGATION_TEMPORALITY_DELTA' ? 'delta' : 'cumulative';
        for (const dp of sum.dataPoints || []) {
          const a = attrs(dp.attributes);
          const issueKey = a['jira.issue'] || ra['jira.issue'] || a['burnrate.issue'] || ra['burnrate.issue'] || null;
          points.push({
            source: 'metrics',
            issueKey,
            sessionId: a['session.id'] || 'unknown',
            metric: m.name === COST ? 'cost' : 'tokens',
            type: m.name === TOKENS ? a.type || 'unknown' : '',
            model: a.model || null,
            temporality,
            value: num(dp),
            startNano: String(dp.startTimeUnixNano ?? ''),
            timeNano: String(dp.timeUnixNano ?? ''),
          });
        }
      }
    }
  }
  return { points };
}

// Either payload kind → points (logs are authoritative per session; see applyPoints).
export const parseOtlp = (payload) => ({ points: [...parseOtlpLogs(payload), ...parseOtlpMetrics(payload).points] });
