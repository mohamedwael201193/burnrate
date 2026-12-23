// DEV ONLY. Records REAL Claude Code (haiku) sessions against the local harness (scripts/local-harness.mjs must be running).
// Spend arrives through the real OTLP exporter of the claude CLI; budget tools through the harness MCP endpoint.
// Not Forge: the harness fakes only Jira (titles, visibility, permissions). Writes docs/evidence/local-recording.json.
// Usage: node scripts/record-local.mjs [--port 4747]      (run one at a time; ~ $0.1-0.3 total)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--port');
const PORT = i > 0 ? Number(process.argv[i + 1]) : 4747;
const H = `http://127.0.0.1:${PORT}`;
const SECRET = process.env.HARNESS_SECRET || 'br1.BURN.local-harness------------------------------';
const CLAUDE = process.env.CLAUDE_BIN || '/home/hatch/.local/bin/claude';
const WORK = '/var/tmp/burnwork'; // clean cwd: only copies of the files the sessions are asked about
fs.mkdirSync(path.join(WORK, 'src'), { recursive: true });
for (const f of ['budget.js', 'ingest.js', 'mcp.js']) fs.copyFileSync(path.join(root, 'src', f), path.join(WORK, 'src', f));
fs.writeFileSync(path.join(WORK, 'mcp.json'), JSON.stringify({ mcpServers: { burnrate: { type: 'http', url: `${H}/mcp`, headers: { 'x-burnrate-secret': SECRET } } } }));

const post = async (p, body) => (await fetch(H + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const get = async (p) => (await fetch(H + p)).json();

// Titles describe what the sessions on that issue are really asked to do (the title is a faked Jira edge).
const ISSUES = {
  'BURN-1': { summary: 'Explain when verdict() in budget.js returns over', status: 'In Progress', budgetUsd: 0.003 },
  'BURN-2': { summary: 'List the exported functions of ingest.js and budget.js', status: 'In Review', budgetUsd: 0.01 },
  'BURN-3': { summary: 'List the tools the MCP server in mcp.js exposes', status: 'To Do', budgetUsd: 0.02 },
};
const T = (k) => `You work on Jira issue ${k}.`;
const SESSIONS = [
  { issue: 'BURN-1', mcp: true, prompt: `${T('BURN-1')} First call the burnrate get_budget tool for BURN-1, then call reserve_budget for BURN-1 with amountUsd 0.002. Then read ./src/budget.js and explain in two short sentences when verdict() returns 'over'.` },
  { issue: 'BURN-1', mcp: true, prompt: `${T('BURN-1')} Call the burnrate get_budget tool for BURN-1. If the verdict is "over", call request_increase for BURN-1 with amountUsd 0.05 and a one-sentence reason you write yourself. Do nothing else; reply with the verdict you saw and whether you filed a request.` },
  { issue: 'BURN-2', mcp: false, prompt: `${T('BURN-2')} Read ./src/ingest.js and list the names of its exported functions, one per line. No other text.` },
  { issue: 'BURN-3', mcp: true, prompt: `${T('BURN-3')} Call the burnrate get_budget tool for BURN-3, then reserve_budget for BURN-3 with amountUsd 0.005. Read ./src/mcp.js and list the names of the MCP tools it defines. Finally call release_budget for BURN-3 with the reservation id you got.` },
  { issue: 'BURN-2', mcp: false, prompt: `${T('BURN-2')} Read ./src/budget.js and say in one sentence what the exported function fmtUsd does.` },
];

function run(s) {
  return new Promise((resolve) => {
    const args = ['-p', s.prompt, '--model', 'haiku', '--output-format', 'json', '--max-turns', '8', '--max-budget-usd', '0.15', '--no-session-persistence', '--disable-slash-commands', '--strict-mcp-config', '--permission-mode', 'dontAsk',
      '--allowedTools', s.mcp ? 'Read mcp__burnrate' : 'Read'];
    if (s.mcp) args.push('--mcp-config', path.join(WORK, 'mcp.json'));
    const env = {
      ...process.env, TMPDIR: '/var/tmp',
      CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_METRICS_EXPORTER: 'otlp', OTEL_LOGS_EXPORTER: 'otlp', OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
      OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: `${H}/ingest`, OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: `${H}/ingest`,
      OTEL_EXPORTER_OTLP_HEADERS: `x-burnrate-secret=${SECRET}`, OTEL_RESOURCE_ATTRIBUTES: `burnrate.issue=${s.issue}`,
      OTEL_METRIC_EXPORT_INTERVAL: '2000', OTEL_LOGS_EXPORT_INTERVAL: '1000',
    };
    const p = spawn(CLAUDE, args, { cwd: WORK, env, stdio: ['pipe', 'pipe', 'pipe'] });
    p.stdin.end();
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    const t = setTimeout(() => p.kill('SIGTERM'), 150000);
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out, err }); });
  });
}

const startedAt = new Date().toISOString();
for (const [k, v] of Object.entries(ISSUES)) {
  await post('/harness/issues', { key: k, issue: { summary: v.summary, status: v.status } });
  const out = await post('/invoke/setBudget', { payload: { budgetUsd: v.budgetUsd }, issueKey: k }); // the real resolver (+ budget event)
  console.log(k, 'budget', out.budgetUsd);
}
const sessions = [];
for (const [n, s] of SESSIONS.entries()) {
  const r = await run(s);
  let j = {}; try { j = JSON.parse(r.out); } catch { /* keep empty */ }
  const rec = { n: n + 1, issue: s.issue, mcp: s.mcp, prompt: s.prompt, exitCode: r.code, claudeReportedCostUsd: j.total_cost_usd ?? null, numTurns: j.num_turns ?? null, isError: j.is_error ?? null, result: String(j.result ?? r.err).slice(0, 400) };
  sessions.push(rec);
  const l = (await get('/harness/ledgers'))[s.issue];
  console.log(`session ${rec.n} ${s.issue} exit=${r.code} claude_cost=${rec.claudeReportedCostUsd} turns=${rec.numTurns} -> ledger spent=${l?.spentUsd} budget=${l?.budgetUsd}`);
  await new Promise((r2) => setTimeout(r2, 3000));
}
const ledgers = await get('/harness/ledgers');
const strip = (l) => ({ issueKey: l.issueKey, budgetUsd: l.budgetUsd, spentUsd: l.spentUsd, tokens: l.tokens, reservations: l.reservations, increaseRequests: l.increaseRequests, events: l.events });
const verdicts = {};
for (const k of Object.keys(ISSUES)) verdicts[k] = await post('/validate', { issue: { key: k } });
const log = (await (await fetch(`${H}/harness/log`)).text()).trim().split('\n').filter(Boolean).map((x) => JSON.parse(x));
fs.writeFileSync(path.join(root, 'docs/evidence/local-recording.json'), JSON.stringify({
  header: {
    what: 'Real Claude Code (haiku) sessions recorded against the LOCAL HARNESS (scripts/local-harness.mjs). NOT from Forge, not a live Jira site.',
    how: 'scripts/record-local.mjs started 5 `claude -p --model haiku` sessions with the OpenTelemetry env pointing at the harness /ingest (real OTLP http/json: api_request logs + cost/token metrics) and, for 3 of them, the harness /mcp endpoint as an MCP server. Budgets were set through the real setBudget resolver. The harness runs the production src/ingest.js, src/mcp.js and src/resolvers.js; only Jira (issue titles/status, visibility, EDIT_ISSUES) is faked.',
    recordedAt: startedAt, finishedAt: new Date().toISOString(), claudeVersion: '2.1.353', model: 'haiku', forge: false,
    redaction: 'No emails, account ids or org ids are recorded; the human is the fixed fake account "local-human".',
  },
  issues: ISSUES, sessions, ledgers: Object.fromEntries(Object.values(ledgers).map((l) => [l.issueKey, strip(l)])),
  doneGate: verdicts, harnessRequestLog: log,
}, null, 1));
console.log('wrote docs/evidence/local-recording.json');
