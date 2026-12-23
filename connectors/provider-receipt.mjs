#!/usr/bin/env node
// Reads what your LLM gateway or provider billed, adds it up per Jira issue, signs the totals and sends them to Burnrate+.
// Run it where your gateway runs, on a schedule. Never on a machine an agent works on: whoever holds the key file can sign.
//
//   node provider-receipt.mjs new-key --key burnrate-provider.pem
//       writes a private key and prints the brk_... line a site admin pastes into Burnrate Setup
//   node provider-receipt.mjs send --key burnrate-provider.pem --url <mcp webtrigger URL> --source litellm --since 2026-12-01
//       [--map keys.json] [--shared-key <alias or id> --projects BURN,OPS [--tag issue_key]] [--dry-run]
//
// --source   reads                                                     needs                        how late the log is
//   litellm    GET /spend/logs/v2 on your LiteLLM proxy                  LITELLM_URL, LITELLM_KEY     about two minutes
//   anthropic  GET /v1/organizations/analytics/cost, by API key         ANTHROPIC_ADMIN_KEY          usually up to 4 hours
//   openai     GET /v1/organization/costs, by API key                   OPENAI_ADMIN_KEY             up to a day
//   file       --file rows.json: {"through": time, "rows": [{"key": "...", "usd": 1.2, "requests": 3, "tags": {"issue_key": "BURN-1"}}]}
//
// Which issue a cost belongs to:
//   a key per issue   the API key that paid: a LiteLLM key alias that is an issue key ("BURN-12"), or
//                     --map {"<api key id or alias>": "BURN-12"}. The agent picks neither, so this proves the split.
//   one shared key    --shared-key <alias> --projects BURN, or in the map {"<alias>": {"tag": "issue_key", "projects": ["BURN"]}}.
//                     Each request names its issue: LiteLLM keeps it from the header x-litellm-spend-logs-metadata
//                     {"issue_key": "BURN-12"}, which hooks/burnrate-gate.mjs sets, or from x-litellm-tags issue_key:BURN-12.
//                     The total is the gateway's, but the split is what the agent's machine said. Only the projects you list
//                     are believed. Anthropic and OpenAI report cost per API key only, so this needs litellm or file rows.
// Cost that belongs to no issue by these rules is sent as "unmapped", so it shows.
// Keep --since fixed: totals are "so far", counted from that day.
//
// No dependencies. Node 20 or later.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ISSUE = /^[A-Z][A-Z0-9_]+-\d+$/;
const PER_RECEIPT = 25; // Burnrate's own limit, src/provider.js
const round = (n) => Math.round(n * 1e8) / 1e8;
const DAY = 86400000;

// --- keys and signing ---------------------------------------------------------
export function newKey() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { pem: privateKey.export({ type: 'pkcs8', format: 'pem' }), publicKey: `brk_${publicKey.export({ format: 'jwk' }).x}` };
}
export function signReceipt(receipt, pem) {
  const text = Buffer.from(JSON.stringify(receipt)).toString('base64url');
  return { receipt: text, signature: crypto.sign(null, Buffer.from(text), crypto.createPrivateKey(pem)).toString('base64url') };
}

const DEFAULT_TAG = 'issue_key';
// A shared key's rule, checked before anything is read: a rule that names no project would believe any tag.
const sharedRule = (key, rule) => {
  const { tag = DEFAULT_TAG, projects } = rule;
  if (typeof tag !== 'string' || !tag || !Array.isArray(projects) || !projects.length || !projects.every((p) => /^[A-Z][A-Z0-9_]+$/.test(p))) throw new Error(`the shared key ${key} needs the project keys it may name, for example "projects": ["BURN"]`);
  return { tag, projects };
};
// The issue one row belongs to, or null.
function issueOf({ key, tags }, map) {
  const rule = Object.hasOwn(map, key ?? '') ? map[key] : key;
  const named = rule && typeof rule === 'object' ? tags?.[rule.tag] : rule;
  if (typeof named !== 'string' || !ISSUE.test(named)) return null;
  return typeof rule === 'object' && !rule.projects.includes(named.slice(0, named.lastIndexOf('-'))) ? null : named;
}
// LiteLLM keeps a request's own labels in two places. The metadata header wins; a tag is "name:value".
export function litellmTags(row) {
  let list = row.request_tags;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch { list = []; } }
  const tags = (Array.isArray(list) ? list : []).filter((t) => typeof t === 'string' && t.includes(':')).map((t) => [t.slice(0, t.indexOf(':')).trim(), t.slice(t.indexOf(':') + 1).trim()]);
  const meta = row.metadata?.spend_logs_metadata;
  return { ...Object.fromEntries(tags), ...(meta && typeof meta === 'object' ? meta : {}) };
}

// rows: [{key, usd, requests, tags}] -> receipts of at most 25 issues. All but the last say `more`, so half a set never counts as all.
export function buildReceipts({ source, through, rows, map: given = {} }) {
  const map = Object.fromEntries(Object.entries(given).map(([k, r]) => [k, r && typeof r === 'object' ? sharedRule(k, r) : r]));
  const by = new Map();
  let unmapped = 0;
  for (const row of rows) {
    const { key, usd, requests = 0 } = row;
    if (!Number.isFinite(usd)) throw new Error(`a row for key ${key} has no amount`);
    const issueKey = issueOf(row, map);
    if (!issueKey) { unmapped += usd; continue; }
    const t = by.get(issueKey) || { usd: 0, requests: 0 };
    by.set(issueKey, { usd: t.usd + usd, requests: t.requests + requests });
  }
  const issues = [...by].sort(([a], [b]) => a.localeCompare(b)).map(([issueKey, t]) => ({ issueKey, usd: round(Math.max(0, t.usd)), requests: t.requests }));
  const out = [];
  for (let i = 0; i === 0 || i < issues.length; i += PER_RECEIPT) {
    out.push({ v: 1, source, through, issues: issues.slice(i, i + PER_RECEIPT), unmappedUsd: round(Math.max(0, unmapped)), ...(i + PER_RECEIPT < issues.length ? { more: true } : {}) });
  }
  return out;
}

// --- sources: each returns {through, rows} --------------------------------------
async function getJson(fetchImpl, url, headers) {
  const res = await fetchImpl(url, { headers });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`); // never the URL's query or a header
  return res.json();
}
const need = (env, name) => env[name] || (() => { throw new Error(`set ${name}`); })();
const stamp = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

export const SOURCES = {
  async litellm({ env, since, now, fetchImpl }) {
    const base = need(env, 'LITELLM_URL').replace(/\/+$/, '');
    const headers = { Authorization: `Bearer ${need(env, 'LITELLM_KEY')}` };
    const rows = [];
    // Day by day, and until an empty page: the advertised page count is capped.
    for (let from = since; from < now; from += DAY) {
      const to = Math.min(from + DAY, now) - 1000;
      for (let page = 1; ; page += 1) {
        const q = new URLSearchParams({ start_date: stamp(from), end_date: stamp(to), page: String(page), page_size: '1000' });
        const { data } = await getJson(fetchImpl, `${base}/spend/logs/v2?${q}`, headers);
        if (!Array.isArray(data)) throw new Error('LiteLLM answered without a data list');
        if (!data.length) break;
        for (const r of data) rows.push({ key: r.metadata?.user_api_key_alias ?? null, usd: Number(r.spend), requests: 1, tags: litellmTags(r) });
      }
    }
    return { through: new Date(now - 2 * 60000).toISOString(), rows }; // the proxy writes its log in batches
  },
  async anthropic({ env, since, now, fetchImpl }) {
    const headers = { 'x-api-key': need(env, 'ANTHROPIC_ADMIN_KEY'), 'anthropic-version': '2023-06-01', 'anthropic-beta': 'analytics-usage-cost-2026-08-24' };
    const rows = [];
    let through = null;
    for (let from = since; from < now; from += 31 * DAY) { // one request spans at most 31 days
      const q = new URLSearchParams({ starting_at: new Date(from).toISOString(), ending_at: new Date(Math.min(from + 31 * DAY, now)).toISOString() });
      q.append('group_by[]', 'api_key_id');
      for (let page = null; ;) {
        if (page) q.set('page', page);
        const out = await getJson(fetchImpl, `https://api.anthropic.com/v1/organizations/analytics/cost?${q}`, headers);
        for (const r of out.data || []) rows.push({ key: r.group?.api_key_id ?? null, usd: Number(r.cost?.amount) / 100, requests: r.cost?.requests ?? 0 }); // amounts are in cents
        if (out.data_refreshed_at) through = out.data_refreshed_at;
        page = out.next_page;
        if (!page) break;
      }
    }
    if (!through) throw new Error('Anthropic has no cost data for this period yet');
    return { through, rows };
  },
  async openai({ env, since, now, fetchImpl }) {
    const headers = { Authorization: `Bearer ${need(env, 'OPENAI_ADMIN_KEY')}` };
    const today = Math.floor(now / DAY) * DAY;
    const rows = [];
    const q = new URLSearchParams({ start_time: String(since / 1000), end_time: String(today / 1000), bucket_width: '1d', limit: '180' });
    q.append('group_by', 'api_key_id');
    for (let page = null; since < today;) {
      if (page) q.set('page', page);
      const out = await getJson(fetchImpl, `https://api.openai.com/v1/organization/costs?${q}`, headers);
      for (const bucket of out.data || []) for (const r of bucket.results || []) rows.push({ key: r.api_key_id ?? null, usd: Number(r.amount?.value), requests: 0 });
      page = out.has_more ? out.next_page : null;
      if (!page) break;
    }
    return { through: new Date(today).toISOString(), rows }; // whole days only
  },
  async file({ file }) {
    const { through, rows } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Number.isFinite(Date.parse(through)) || !Array.isArray(rows)) throw new Error('the file needs "through" (a time) and "rows" (a list)');
    return { through, rows };
  },
};

export async function send(receipts, { url, pem, fetchImpl = fetch }) {
  const target = `${url.replace(/\/+$/, '')}/burnrate/receipt`;
  const answers = [];
  for (const receipt of receipts) { // in order, and stop at the first failure: the next run sends full totals again
    const res = await fetchImpl(target, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(signReceipt(receipt, pem)) });
    const body = await res.json().catch(() => ({}));
    answers.push({ status: res.status, ...body });
    if (!res.ok) break;
  }
  return answers;
}

async function main() {
  const { positionals: [command], values: v } = parseArgs({ allowPositionals: true, options: { key: { type: 'string' }, url: { type: 'string' }, source: { type: 'string' }, since: { type: 'string' }, map: { type: 'string' }, 'shared-key': { type: 'string' }, projects: { type: 'string' }, tag: { type: 'string' }, file: { type: 'string' }, 'dry-run': { type: 'boolean' } } });
  if (command === 'new-key' && v.key) {
    const made = newKey();
    fs.writeFileSync(v.key, made.pem, { mode: 0o600, flag: 'wx' }); // never over an existing key
    console.log(`Private key: ${v.key}. Keep it on this server.\nPaste this into Burnrate Setup, Provider receipts:\n${made.publicKey}`);
    return 0;
  }
  const source = Object.hasOwn(SOURCES, v.source || '') ? SOURCES[v.source] : null;
  const since = Date.parse(`${v.since}T00:00:00Z`);
  if (command !== 'send' || !source || !v.key || (!v.url && !v['dry-run']) || (v.source === 'file' ? !v.file : !Number.isFinite(since))) {
    console.error('usage: provider-receipt.mjs new-key --key <file>\n       provider-receipt.mjs send --key <file> --url <mcp webtrigger URL> --source litellm|anthropic|openai --since YYYY-MM-DD [--map keys.json] [--shared-key <alias> --projects BURN,OPS] [--dry-run]\n       provider-receipt.mjs send --key <file> --url <mcp webtrigger URL> --source file --file rows.json');
    return 2;
  }
  const map = v.map ? JSON.parse(fs.readFileSync(v.map, 'utf8')) : {};
  if (v['shared-key']) {
    if (v.source === 'anthropic' || v.source === 'openai') throw new Error(`${v.source} reports cost per API key only, so one shared key cannot be split. Give each issue its own key, or put a gateway in front`);
    map[v['shared-key']] = sharedRule(v['shared-key'], { tag: v.tag, projects: String(v.projects || '').split(',').map((p) => p.trim()).filter(Boolean) });
  }
  const log = await source({ env: process.env, since, now: Date.now(), file: v.file, fetchImpl: fetch });
  const receipts = buildReceipts({ source: v.source, ...log, map });
  if (v['dry-run']) { console.log(JSON.stringify(receipts, null, 2)); return 0; }
  const answers = await send(receipts, { url: v.url, pem: fs.readFileSync(v.key, 'utf8') });
  for (const a of answers) console.log(`${a.status} ${a.ok ? `accepted, read up to ${a.through}, changed: ${a.changed?.join(', ') || 'nothing'}` : `${a.code}: ${a.reason}`}`);
  if (receipts[0].unmappedUsd > 0) console.log(`$${receipts[0].unmappedUsd.toFixed(2)} belongs to no issue: its API key is not mapped, or a shared key's request named no issue in the projects listed.`);
  return answers.every((a) => a.ok) ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`provider-receipt: ${e.message}`); process.exitCode = 1; });
}
