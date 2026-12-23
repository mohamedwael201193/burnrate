#!/usr/bin/env node
// One-click SAMPLE data for a fresh Burnrate+ install, so the dashboard, issue panel,
// Done validator and PreToolUse hook can be tried before any real agent spend exists.
//
//   export BURNRATE_MCP_URL="<fallback MCP webtrigger URL from the Setup tab>"
//   export BURNRATE_INGEST_URL="<OTel ingest webtrigger URL from the Setup tab>"
//   export BURNRATE_SECRET="<agent secret of the project, from the Setup tab>"
//   node scripts/seed-sample.mjs            # seed BURN-1, BURN-2, BURN-3
//   node scripts/seed-sample.mjs --dry-run  # print the plan, touch nothing
//   node scripts/seed-sample.mjs --issues PROJ-1,PROJ-2,PROJ-3
//
// It uses ONLY the public agent surfaces a real session uses: spend arrives as OTLP
// claude_code.api_request log events on the ingest webtrigger, reservations and the
// increase request go through the fallback MCP endpoint. No budget is set by this script
// (only a human in the panel can do that): set the budgets below in the panel first.
// This is THE one judge scenario — identical numbers in README, JUDGES, landing, replay:
//
//   issue 1  budget $2.00, spent $2.37, +$1.00 increase pending   verdict OVER
//            (hook stops the agent; Done is refused until a human approves)
//   issue 2  budget $5.00, spent $1.84, remaining $3.16          verdict within
//   issue 3  budget $1.00, spent $0.62, remaining $0.38          verdict within
//
// Everything is labelled SAMPLE where a human will see it: the model name on every spend
// event is "claude-haiku-5-5 (SAMPLE)", session/request ids start with "sample-", and the
// increase request reason starts with "[SAMPLE]". This is illustrative data with realistic
// numbers, not real spend. Do not seed it onto issues with real work you care about:
// the spend is added to whatever is already on the ledger.
//
// Safe to re-run: request ids are deterministic, so the ingest dedupe drops repeats, and
// the reservation / increase steps check the current state first. A second run changes
// nothing and reports the state it found.

import { isMainModule } from '../hooks/burnrate-hook.mjs';

export const SAMPLE_MODEL = 'claude-haiku-5-5 (SAMPLE)';

export const PLAN = [
  {
    role: 'over budget, increase pending',
    budgetUsd: 2,
    costsUsd: [0.31, 0.42, 0.28, 0.55, 0.37, 0.44], // sums to $2.37
    reserveUsd: 0,
    increaseUsd: 1,
  },
  {
    role: 'within budget',
    budgetUsd: 5,
    costsUsd: [0.24, 0.31, 0.28, 0.42, 0.35, 0.24], // sums to $1.84
    reserveUsd: 0,
    increaseUsd: 0,
  },
  {
    role: 'within budget',
    budgetUsd: 1,
    costsUsd: [0.18, 0.22, 0.22], // sums to $0.62
    reserveUsd: 0,
    increaseUsd: 0,
  },
];

const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
const sum = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
const fmt = (n) => `${Number(n) < 0 ? '-' : ''}$${Math.abs(Number(n) || 0).toFixed(2)}`;

// Realistic token mix for a cached agent session, scaled by each request's cost.
export function tokensFor(costUsd) {
  return {
    input: Math.round(costUsd * 18000),
    output: Math.round(costUsd * 6500),
    cacheRead: Math.round(costUsd * 260000),
    cacheCreation: Math.round(costUsd * 42000),
  };
}

const attr = (key, value) => ({
  key,
  value: typeof value === 'number' && Number.isInteger(value)
    ? { intValue: String(value) }
    : typeof value === 'number'
      ? { doubleValue: value }
      : { stringValue: String(value) },
});

// One OTLP http/json logs payload, same shape Claude Code exports (see src/otel.js).
export function buildIngestPayload(issueKey, plan) {
  const sessionId = `sample-session-${issueKey.toLowerCase()}`;
  const baseNano = BigInt(Date.now()) * 1000000n;
  return {
    resourceLogs: [{
      resource: {
        attributes: [
          attr('service.name', 'claude-code'),
          attr('burnrate.issue', issueKey),
          attr('burnrate.sample', 'true'),
        ],
      },
      scopeLogs: [{
        scope: { name: 'com.anthropic.claude_code.events' },
        logRecords: plan.costsUsd.map((costUsd, i) => {
          const t = tokensFor(costUsd);
          return {
            timeUnixNano: String(baseNano + BigInt(i) * 60000000000n),
            body: { stringValue: 'claude_code.api_request' },
            attributes: [
              attr('event.name', 'api_request'),
              attr('burnrate.issue', issueKey),
              attr('session.id', sessionId),
              attr('request_id', `sample-${issueKey.toLowerCase()}-req-${i + 1}`),
              attr('model', SAMPLE_MODEL),
              attr('cost_usd', costUsd),
              attr('input_tokens', t.input),
              attr('output_tokens', t.output),
              attr('cache_read_tokens', t.cacheRead),
              attr('cache_creation_tokens', t.cacheCreation),
            ],
          };
        }),
      }],
    }],
  };
}

async function postJson(fetchImpl, url, secret, body, what) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-burnrate-secret': secret },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new Error(`${what} request failed (${e?.name === 'AbortError' ? 'no answer within 15s' : String(e?.message || e)})`);
  } finally { clearTimeout(timer); }
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* reported below */ }
  if (!res.ok) throw new Error(`${what} answered HTTP ${res.status}: ${text.slice(0, 200)}`);
  return json;
}

async function mcpTool(fetchImpl, url, secret, name, args) {
  const rpc = await postJson(fetchImpl, url, secret, {
    jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args },
  }, `MCP ${name}`);
  const text = rpc?.result?.content?.find?.((c) => c.type === 'text')?.text;
  let out = null;
  try { out = JSON.parse(text); } catch { /* reported below */ }
  if (!out) throw new Error(`MCP ${name} reply had no JSON result`);
  return { out, isError: Boolean(rpc.result.isError) };
}

export async function seedSample({ env = {}, issues, fetchImpl = fetch, log = console.log } = {}) {
  const mcpUrl = String(env.BURNRATE_MCP_URL || '').trim();
  const ingestUrl = String(env.BURNRATE_INGEST_URL || '').trim();
  const secret = String(env.BURNRATE_SECRET || '').trim();
  const missing = [
    !mcpUrl && 'BURNRATE_MCP_URL',
    !ingestUrl && 'BURNRATE_INGEST_URL',
    !secret && 'BURNRATE_SECRET',
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(`missing ${missing.join(', ')}. Set them from the Burnrate Setup tab in Jira, e.g.:\n`
      + '  export BURNRATE_MCP_URL="<fallback MCP webtrigger URL>"\n'
      + '  export BURNRATE_INGEST_URL="<OTel ingest webtrigger URL>"\n'
      + '  export BURNRATE_SECRET="<agent secret of the project, from the Setup tab>"\n'
      + '  node scripts/seed-sample.mjs');
  }
  for (const [name, url] of [['BURNRATE_MCP_URL', mcpUrl], ['BURNRATE_INGEST_URL', ingestUrl]]) {
    if (!/^https:\/\//i.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])([:/]|$)/i.test(url)) {
      throw new Error(`${name} must be https (the secret is sent to it); plain http is only allowed for localhost`);
    }
  }
  for (const k of issues) {
    if (!ISSUE_KEY_RE.test(k)) throw new Error(`issue key ${JSON.stringify(k)} does not look like BURN-1`);
  }

  log('Burnrate+ SAMPLE seed — illustrative data with realistic numbers, not real spend.');
  log('  The issues must already exist in Jira; seeding a key with no issue creates a ledger nobody can see.');
  const results = [];
  for (const [i, issueKey] of issues.entries()) {
    const plan = PLAN[i % PLAN.length];
    const target = sum(plan.costsUsd);
    const before = (await mcpTool(fetchImpl, mcpUrl, secret, 'get_budget', { issueKey })).out;
    if (before.spentUsd > 0.01 && before.spentUsd < target - 0.005) {
      log(`  ${issueKey}: already has ${fmt(before.spentUsd)} spent; SAMPLE spend is added on top, so totals will differ from the plan.`);
    }
    if (before.budgetUsd !== plan.budgetUsd) {
      log(`  ${issueKey}: budget is ${fmt(before.budgetUsd)}, not the ${fmt(plan.budgetUsd)} judge scenario — set it in the Burnrate panel (human-only) for verdicts to match the docs.`);
    }

    const ingest = await postJson(fetchImpl, ingestUrl, secret, buildIngestPayload(issueKey, plan), 'ingest');
    const applied = ingest?.results?.find((r) => r.issueKey === issueKey);
    const added = applied ? applied.deltaUsd : 0;

    let state = (await mcpTool(fetchImpl, mcpUrl, secret, 'get_budget', { issueKey })).out;
    if (plan.reserveUsd > 0 && state.reservedUsd < plan.reserveUsd - 0.001 && state.remainingUsd >= plan.reserveUsd - state.reservedUsd - 0.001) {
      const amount = Math.round((plan.reserveUsd - state.reservedUsd) * 100) / 100;
      const r = await mcpTool(fetchImpl, mcpUrl, secret, 'reserve_budget', { issueKey, amountUsd: amount });
      if (!r.out.ok) log(`  ${issueKey}: reservation refused (${r.out.reason || 'no reason given'})`);
      state = (await mcpTool(fetchImpl, mcpUrl, secret, 'get_budget', { issueKey })).out;
    }
    if (plan.increaseUsd > 0 && !(state.pendingIncreases > 0)) {
      const r = await mcpTool(fetchImpl, mcpUrl, secret, 'request_increase', {
        issueKey,
        amountUsd: plan.increaseUsd,
        reason: `[SAMPLE] Seeded demo data: this issue is ${fmt(state.spentUsd)} spent against a ${fmt(state.budgetUsd)} budget `
          + `and the agent is asking for ${fmt(plan.increaseUsd)} more. Approve it in the panel to see Done unblock, or ignore it — this is sample data, not real spend.`,
      });
      if (!r.out.ok) log(`  ${issueKey}: increase request refused (${r.out.reason || 'no reason given'})`);
      state = (await mcpTool(fetchImpl, mcpUrl, secret, 'get_budget', { issueKey })).out;
    }

    log(`  ${issueKey} (${plan.role}): spent ${fmt(state.spentUsd)} / ${fmt(state.budgetUsd)}, reserved ${fmt(state.reservedUsd)}, `
      + `remaining ${fmt(state.remainingUsd)}, verdict ${state.verdict}`
      + `${state.pendingIncreases ? `, ${state.pendingIncreases} increase request pending` : ''}`
      + `${added > 0 ? ` [added ${fmt(added)} SAMPLE spend]` : ' [already seeded, nothing added]'}`);
    results.push({ issueKey, role: plan.role, addedUsd: added, state });
  }
  log('Done. Open the Burnrate dashboard, or the panel on the over-budget issue. If the Burnrate validator is attached to Done (panel shows "Done gate: attached"), Done is refused there until a human approves the SAMPLE increase; if it shows "not attached", an admin must attach the validator first.');
  return results;
}

export function planLines(issues) {
  return issues.map((issueKey, i) => {
    const plan = PLAN[i % PLAN.length];
    const tokens = plan.costsUsd.reduce((n, c) => {
      const t = tokensFor(c);
      return n + t.input + t.output + t.cacheRead + t.cacheCreation;
    }, 0);
    return `${issueKey} (${plan.role}): ${plan.costsUsd.length} SAMPLE api_request events, spent ${fmt(sum(plan.costsUsd))} / ${fmt(plan.budgetUsd)} (set budget in panel), `
      + `${tokens.toLocaleString('en-US')} tokens`
      + `${plan.reserveUsd ? `, then reserve ${fmt(plan.reserveUsd)}` : ''}`
      + `${plan.increaseUsd ? `, then request +${fmt(plan.increaseUsd)} increase [SAMPLE]` : ''}`;
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const flag = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const issues = String(flag('--issues') || process.env.BURNRATE_SAMPLE_ISSUES || 'BURN-1,BURN-2,BURN-3')
    .split(',').map((s) => s.trim()).filter(Boolean);
  if (argv.includes('--dry-run')) {
    console.log('Burnrate+ SAMPLE seed plan (dry run — nothing was sent):');
    for (const line of planLines(issues)) console.log(`  ${line}`);
    console.log('Run without --dry-run, with BURNRATE_MCP_URL, BURNRATE_INGEST_URL and BURNRATE_SECRET set, to seed it.');
    return;
  }
  await seedSample({ env: process.env, issues });
}

if (isMainModule(process.argv[1], import.meta.url)) {
  main().catch((e) => {
    console.error(`seed-sample: ${e.message}`);
    process.exit(1);
  });
}
