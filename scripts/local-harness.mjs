// DEV ONLY. Never part of the Forge bundle (Forge uploads src/ + built static/ only).
// Local recorded harness: a Node http server on 127.0.0.1 that mounts the REAL src/ingest.js, src/mcp.js and src/resolvers.js
// handlers (plus the validator logic) on a file-backed store (.build/local/). It serves the dist-shim UI builds and answers
// POST /invoke/<resolver> for shared/shim-bridge.js.
//
// WHAT IS FAKED: only the Atlassian edges, i.e. issue visibility, issue titles/status, the EDIT_ISSUES check, the webtrigger
// URLs, and the Atlassian MCP gateway: /atlassian stands in for it. There is no Forge runtime, no Jira and no Forge KVS (a
// JSON file instead). rovoMcpUrl stays null.
//
// The hook's reservation rule is on by default and only a reservation made through the Atlassian path counts, so register
// the stand-in too:  claude mcp add --transport http atlassian http://127.0.0.1:4747/atlassian --header "x-burnrate-secret: <secret>"
// Its reserve reply carries a ticket, which the hook redeems at /mcp/burnrate/ticket.
// Everything else (OTLP parsing, ledger accounting, MCP tools, increase/approve logic, validator) is the production code.
//
// Usage: node scripts/local-harness.mjs [--port 4747] [--reset]      (secret: env HARNESS_SECRET, default the one below, for project BURN; data dir: env HARNESS_DIR, default .build/local)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoFns } from '../src/demo.js';
import { createLedgerStore } from '../src/receipt.js';
import { gadgetFns, auditFns } from '../src/audit.js';
import { callTool } from '../src/mcp.js';
import { checkSecret, handleIngest, handleMcpRequest } from '../src/ingest.js';
import { resolverFns, validate } from '../src/resolvers.js';
import { normalizeSettings } from '../src/settings.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const PORT = Number(arg('port', 4747));
const SECRET = process.env.HARNESS_SECRET || 'br1.BURN.local-harness------------------------------';
const DIR = process.env.HARNESS_DIR || path.join(root, '.build', 'local');
const STORE = path.join(DIR, 'store.json');
const ISSUES = path.join(DIR, 'issues.json');
const LOG = path.join(DIR, 'requests.jsonl');
fs.mkdirSync(DIR, { recursive: true });
if (arg('reset', false)) for (const f of [STORE, ISSUES, LOG]) fs.rmSync(f, { force: true });

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1));
const issues = () => readJson(ISSUES, {}); // { KEY: {summary, status, visible, editable} }  <- the faked Jira edge

// Ledgers are signed and checked as on Forge; the key is a fixed local one.
const ledgers = createLedgerStore({
  read: async (k) => readJson(STORE, {})[k] || null,
  write: async (l) => { const s = readJson(STORE, {}); s[l.issueKey] = l; writeJson(STORE, s); },
  key: async () => 'local-harness-receipt-key',
});
const listLedgers = () => Promise.all(Object.keys(readJson(STORE, {})).map(ledgers.load));
// demoFns need a Jira workflow, which is not here: without deps.demo they answer "This is not available here."
const fns = { ...resolverFns, ...gadgetFns, ...auditFns, ...demoFns };
const deps = {
  load: ledgers.load,
  save: ledgers.save,
  listLedgers,
  listProjectLedgers: async (projectKey) => (await listLedgers()).filter((l) => l.projectKey === projectKey),
  getProjectCap: async (projectKey) => (process.env.HARNESS_CAP && projectKey === 'BURN' ? Number(process.env.HARNESS_CAP) : null),
  jira: {
    bulkFetch: async (keys) => keys.filter((k) => issues()[k]?.visible !== false && issues()[k]).map((k) => ({ key: k, summary: issues()[k].summary, status: issues()[k].status || 'To Do' })),
    canEdit: async (k) => issues()[k]?.editable !== false,
    canBrowse: async () => true,
    canAdmin: async () => true, // the one fixed local human is project admin (approves unverified MCP requests)
    canAdminProject: async () => true,
    listRecentIssues: async (limit = 10) => Object.keys(issues()).slice(-limit).reverse().map((key) => ({ key })), // sample-seed targets, newest first
  },
  // HARNESS_TICKETS=required starts the site as a new install does; unset is an existing install.
  getSettings: async () => normalizeSettings(process.env.HARNESS_TICKETS ? { tickets: process.env.HARNESS_TICKETS } : null),
  connect: { webTriggerUrl: async (k) => `http://127.0.0.1:${PORT}/${k === 'otel-ingest' ? 'ingest' : 'mcp'}`, appId: () => undefined },
};

let chain = Promise.resolve(); // serialise handlers: the file store is read-modify-write
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const send = (res, status, body, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const forgeReq = (req, body, prefix) => {
  const u = new URL(req.url, 'http://x');
  const headers = {}; for (const [k, v] of Object.entries(req.headers)) headers[k] = [].concat(v);
  const queryParameters = {}; for (const [k, v] of u.searchParams) (queryParameters[k] ||= []).push(v);
  return { method: req.method, headers, body, path: u.pathname, userPath: u.pathname.slice(prefix.length), queryParameters };
};
const log = (o) => fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');

function serveStatic(res, dir, rel) {
  const base = path.join(root, 'static', dir, 'dist-shim');
  const f = path.normalize(path.join(base, rel === '' || rel.endsWith('/') ? `${rel}index.html` : rel));
  if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, { error: 'not found (build with: npm --prefix static run build:shim)' });
  send(res, 200, fs.readFileSync(f), MIME[path.extname(f)] || 'application/octet-stream');
}

http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => serial(async () => {
    const body = Buffer.concat(chunks).toString('utf8');
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    try {
      if (p === '/ingest' || p.startsWith('/ingest/')) {
        const out = await handleIngest(forgeReq(req, body, '/ingest'), deps, SECRET);
        let note; try { note = JSON.parse(out.body); } catch { /* */ }
        log({ kind: 'ingest', status: out.statusCode, results: note?.results?.map((r) => ({ issueKey: r.issueKey, deltaUsd: r.deltaUsd, spentUsd: r.spentUsd })) });
        return send(res, out.statusCode, out.body);
      }
      if (p === '/mcp' || p.startsWith('/mcp/')) { // /mcp/burnrate/stop = hook stop record
        const out = await handleMcpRequest(forgeReq(req, body, '/mcp'), deps, SECRET);
        let rpc; try { rpc = JSON.parse(body); } catch { /* */ }
        log({ kind: 'mcp', status: out.statusCode, method: rpc?.method, tool: rpc?.params?.name, args: rpc?.params?.arguments });
        return send(res, out.statusCode, out.body);
      }
      if (p === '/atlassian') { // same protocol and secret as /mcp, but a tool call counts as the Atlassian path
        const auth = await checkSecret(forgeReq(req, body, '/atlassian'), SECRET);
        let rpc; try { rpc = JSON.parse(body); } catch { /* */ }
        const call = auth.ok && rpc?.method === 'tools/call'; // answered here only: passing it on too would run the tool twice
        const out = call ? null : await handleMcpRequest(forgeReq(req, body, '/atlassian'), deps, SECRET);
        log({ kind: 'atlassian', status: out?.statusCode ?? 200, method: rpc?.method, tool: rpc?.params?.name, args: rpc?.params?.arguments });
        if (!call) return send(res, out.statusCode, out.body);
        const result = await callTool(rpc.params?.name, rpc.params?.arguments || {}, deps, 'local-human', { via: 'atlassian', identityVerified: true });
        return send(res, 200, { jsonrpc: '2.0', id: rpc.id, ...(result ? { result } : { error: { code: -32602, message: `Unknown tool: ${rpc.params?.name}` } }) });
      }
      if (p.startsWith('/invoke/')) {
        const name = decodeURIComponent(p.slice(8));
        const fn = fns[name];
        if (!fn) return send(res, 404, { error: `no resolver ${name}` });
        const { payload, issueKey } = body ? JSON.parse(body) : {};
        // Same request shape Forge gives a resolver: { payload, context }. The human is one fixed fake account.
        const out = await fn({ payload, context: { accountId: 'local-human', extension: issueKey ? { issue: { key: issueKey } } : {} } }, deps);
        log({ kind: 'invoke', name, issueKey, ok: out?.ok });
        return send(res, 200, out ?? null);
      }
      if (p === '/validate' && req.method === 'POST') return send(res, 200, await validate(JSON.parse(body || '{}'), deps));
      if (p === '/harness/issues') {
        if (req.method === 'POST') { const i = issues(); const b = JSON.parse(body); i[b.key] = { visible: true, editable: true, status: 'To Do', ...i[b.key], ...b.issue }; writeJson(ISSUES, i); }
        return send(res, 200, issues());
      }
      if (p === '/harness/ledgers') return send(res, 200, readJson(STORE, {}));
      if (p === '/harness/log') return send(res, 200, fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '', 'text/plain');
      const m = p.match(/^\/(panel|dashboard|gadget|audit|audit-config|automation-check|automation-ask)(\/.*)?$/);
      if (m) {
        if (!m[2]) { res.writeHead(302, { Location: `/${m[1]}/${u.search}` }); return res.end(); }
        return serveStatic(res, m[1] === 'panel' ? 'issue-panel' : m[1], m[2].slice(1));
      }
      if (p === '/') return send(res, 200, '<!doctype html><meta charset=utf-8><title>Burnrate local harness</title><body style="font:16px system-ui;background:#101010;color:#f4f4f5;padding:24px"><p>Local harness (not Forge). <a style="color:#6DB1FF" href="/dashboard/">Dashboard</a> · <a style="color:#6DB1FF" href="/panel/?issue=BURN-1">Panel BURN-1</a></p>', 'text/html');
      send(res, 404, { error: 'not found' });
    } catch (e) { send(res, 500, { error: String(e?.message || e) }); }
  }));
}).listen(PORT, '127.0.0.1', () => console.log(`burnrate local harness on http://127.0.0.1:${PORT} (secret: ${SECRET === 'br1.BURN.local-harness------------------------------' ? 'default' : 'from HARNESS_SECRET'}; store ${path.relative(root, STORE)})`));
