#!/usr/bin/env node
// Burnrate+ gate: holds the price of each model request before it is sent, the way a petrol pump authorises a card first.
//
//   source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude
//
// The hook next to this file can only stop the NEXT tool call, after the money is gone. The gate sits between Claude Code and
// the API on this machine (ANTHROPIC_BASE_URL, a documented Claude Code setting) and does this for every model request:
//   1. counts the prompt (count_tokens, free) and prices it at the most it can cost
//   2. reads what the Jira issue has left, minus requests still in flight
//   3. lowers max_tokens so that prompt + longest possible answer fits. The API never writes past max_tokens
//   4. if not even a short answer fits: sends nothing, asks a person in Jira, and waits for the approval
//   5. books the billed cost on the issue when the answer ends, under the API's own request ID. Claude Code reports the same
//      request a few seconds later with the same ID, and the ledger counts it once
//
// It needs no spend ticket of its own. It books under the session ID Claude Code puts on each request
// (x-claude-code-session-id), which is taken to be the one the hook redeems the reservation's ticket for (not measured here,
// see burnrate-hook.mjs). Where they differ, before the ticket is redeemed, or with no such header, the ledger holds the cost instead of counting it (HTTP 403), and the gate counts it as booked.
//
// What can still pass it: a prompt cache entry that Anthropic drops early (the re-read costs more than was held), web search
// results, another machine spending on the same issue at the same moment, and an agent that is
// started without it. Requests and keys go only to the API address you already use; nothing of them is stored or logged.
//
// Environment, all written by burnrate-setup.mjs: BURNRATE_MCP_URL, BURNRATE_SECRET, BURNRATE_ISSUE, OTEL_EXPORTER_OTLP_LOGS_ENDPOINT.
//   BURNRATE_GATE_WAIT    seconds to wait for a person before giving up, default 300
//   BURNRATE_GATE_LOG     optional file: one line of numbers per request (no text, no keys)
//   BURNRATE_MAX_ANSWER   longest single answer in tokens, default 32000
//   BURNRATE_PRICES       your own prices: JSON, or the path of a JSON file, {"model-id":{"in":4,"out":20,"read":0.2}} in USD
//                         per million tokens. Yours win over the table below. A key may end in * ("my-proxy/*", or "*" for all)
//
// A model that is in neither table: a Claude model of an unknown version is held at the dearest Claude price known here, and
// its cost is left for Claude Code's own report to book, so no guess is ever written on the issue. Anything else is not sent.
//
// Behind a gateway (ANTHROPIC_BASE_URL set to something else than the Anthropic API) each request also carries the issue key in
// x-litellm-spend-logs-metadata, so one shared gateway key can be split per issue (connectors/provider-receipt.mjs).
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing, read 23 December 2026. read = cache read.
export const PRICES = {
  'claude-fable-5-2': { in: 8, out: 40, read: 0.2 },
  'claude-fable-5-1': { in: 10, out: 50, read: 0.25 },
  'claude-fable-5': { in: 10, out: 50, read: 1 },
  'claude-mythos-5-2': { in: 8, out: 40, read: 0.2 },
  'claude-mythos-5-1': { in: 10, out: 50, read: 0.25 },
  'claude-mythos-5': { in: 10, out: 50, read: 1 },
  'claude-opus-5-6': { in: 4, out: 20, read: 0.2 },
  'claude-opus-5-5': { in: 4, out: 20, read: 0.2 },
  'claude-opus-5': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-8': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-7': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-6': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-5': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-1': { in: 15, out: 75, read: 1.5 },
  'claude-opus-4': { in: 15, out: 75, read: 1.5 },
  'claude-sonnet-5-6': { in: 2, out: 10, read: 0.1 },
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.1 },
  'claude-sonnet-5': { in: 2, out: 10, read: 0.2 },
  'claude-sonnet-4-6': { in: 3, out: 15, read: 0.3 },
  'claude-sonnet-4-5': { in: 3, out: 15, read: 0.3 },
  'claude-sonnet-4': { in: 3, out: 15, read: 0.3 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, read: 0.01, over: 100000, times: 5 }, // prompts past 100,000 tokens cost five times as much
  'claude-haiku-4-5': { in: 1, out: 5, read: 0.1 },
};
const M = 1e6;
const SEARCH_USD = 0.01;
export const MIN_ANSWER = 1500; // a shorter answer is money for nothing, so the request is not sent
const SPARE_USD = 0.0001; // an issue AT its budget counts as spent, so stay just under it

// One model has many spellings: anthropic/claude-opus-5-6, us.anthropic.claude-opus-4-5-20251101-v1:0, claude-opus-4@20250514,
// claude-opus-5-6[1m], claude-opus-4.5. This is the name in the table.
export const plainModel = (model) => String(model || '').toLowerCase().replace(/\[.*\]$/, '')
  .replace(/^(?:[\w.-]+\/)*(?:[a-z]+\.)?(?:anthropic\.)?(?=claude-)/, '')
  .replace(/-v\d+(?::\d+)?$/, '').replace(/[-@]\d{8}$/, '').replace(/[-@](?:latest|default)$/, '').replace(/(\d)\.(?=\d)/g, '$1-');
const DEAREST = Object.values(PRICES).reduce((a, p) => ({ in: Math.max(a.in, p.in), out: Math.max(a.out, p.out), read: Math.max(a.read, p.read) }));
const CLAUDE = /^claude-(?:[a-z]+-\d|\d)/;

// The table a person wrote. A mistake in it stops the gate at the start: a price nobody can read must not become a guess.
export function readPrices(text) {
  if (!String(text || '').trim()) return {};
  const where = /^\s*[{[]/.test(text) ? 'BURNRATE_PRICES' : text.trim();
  let table;
  try { table = JSON.parse(where === 'BURNRATE_PRICES' ? text : fs.readFileSync(where, 'utf8')); } catch (e) { throw new Error(`${where} could not be read as JSON (${e.code || 'not valid'})`); }
  if (!table || typeof table !== 'object' || Array.isArray(table)) throw new Error(`${where} must be an object of model prices`);
  return Object.fromEntries(Object.entries(table).map(([id, p]) => {
    const { in: i, out, read = i } = p || {}; // no cache price given: a cached token costs what a fresh one does
    if (![i, out, read].every((n) => Number.isFinite(n) && n >= 0)) throw new Error(`${where}: ${id} needs "in" and "out" in USD per million tokens`);
    return [id.toLowerCase(), { in: i, out, read }];
  }));
}

// Yours first (exact, then the longest match ending in *), then the table, then the ceiling for a Claude model it does not list.
export function priceOf(model, extra = {}) {
  const raw = String(model || '').toLowerCase().replace(/\[.*\]$/, '');
  const id = plainModel(model);
  for (const k of [raw, id]) if (Object.hasOwn(extra, k)) return extra[k];
  const wild = Object.keys(extra).filter((k) => k.endsWith('*') && [raw, id].some((x) => x && x.startsWith(k.slice(0, -1)))).sort((a, b) => b.length - a.length)[0];
  if (wild) return extra[wild];
  if (Object.hasOwn(PRICES, id)) return PRICES[id];
  return CLAUDE.test(id) ? { ...DEAREST, guess: true } : null;
}
// Fast mode costs twice as much, and keeping a request inside the US a tenth more.
const rate = (p, promptTokens, { speed, inference_geo: geo }) => (p.over && promptTokens > p.over ? p.times : 1) * (speed === 'fast' ? 2 : 1) * (geo === 'us' ? 1.1 : 1) / M;

// What a finished answer cost, from the API's own usage block.
export function costOf(usage = {}, p) {
  const n = (v) => Number(v) || 0;
  const wrote = n(usage.cache_creation_input_tokens);
  const hour = n(usage.cache_creation?.ephemeral_1h_input_tokens);
  const prompt = n(usage.input_tokens) + wrote + n(usage.cache_read_input_tokens);
  const r = rate(p, prompt, usage);
  return r * (n(usage.input_tokens) * p.in + (wrote - hour) * p.in * 1.25 + hour * p.in * 2 + n(usage.cache_read_input_tokens) * p.read + n(usage.output_tokens) * p.out)
    + n(usage.server_tool_use?.web_search_requests) * SEARCH_USD;
}

// The most a prompt can cost. cached = tokens this gate saw go into the prompt cache moments ago, for the same opening.
export function promptCeiling({ tokens, cached = 0, body, p }) {
  const text = JSON.stringify([body.system, body.tools, body.messages, body.cache_control]);
  const write = text.includes('"ttl":"1h"') ? 2 : text.includes('"cache_control":{') || body.cache_control ? 1.25 : 1;
  const search = (body.tools || []).filter((t) => /^web_search/.test(t.type || '')).reduce((s, t) => s + (t.max_uses || 10) * SEARCH_USD, 0);
  const known = Math.min(cached, tokens);
  return rate(p, tokens, body) * (known * p.read + (tokens - known) * p.in * write) + search;
}

// The rule. Returns { send: false } or the longest answer the issue can pay for and the amount to hold.
export function authorise({ leftUsd, promptUsd, askedTokens, outUsd, maxAnswer = 32000 }) {
  const affordable = Math.floor((leftUsd - SPARE_USD - promptUsd) / outUsd);
  const wanted = Math.min(askedTokens || maxAnswer, maxAnswer);
  if (affordable < Math.min(MIN_ANSWER, wanted)) return { send: false, needUsd: promptUsd + Math.min(MIN_ANSWER, wanted) * outUsd };
  const maxTokens = Math.min(wanted, affordable);
  return { send: true, maxTokens, holdUsd: promptUsd + maxTokens * outUsd, cut: maxTokens < wanted };
}

// Whether a new request starts with a conversation the cache already holds.
// Claude Code sends the same message as a list when it marks it for the cache and as plain text later; the API reads both alike.
const bare = (v) => JSON.stringify(v, (k, x) => (k === 'cache_control' ? undefined : k === 'content' && typeof x === 'string' ? [{ type: 'text', text: x }] : x));
const hash = (v) => crypto.createHash('sha256').update(bare(v) || '').digest('base64url').slice(0, 16);
export class Prefixes {
  constructor(clock = Date.now) { this.seen = new Map(); this.clock = clock; }
  // Tools loaded later (defer_loading) sit after the cached opening, so they do not change it.
  marks(body) { return { key: [body.model, hash([body.system, (body.tools || []).filter((t) => !t.defer_loading)]), hash(body.messages?.[0])].join('|'), turns: (body.messages || []).map(hash) }; }
  cached(marks) {
    const e = this.seen.get(marks.key);
    if (!e || this.clock() > e.until || e.turns.length > marks.turns.length || e.turns.some((t, i) => t !== marks.turns[i])) return 0;
    return e.tokens;
  }
  learn(marks, usage, hourly) {
    const tokens = (Number(usage.cache_read_input_tokens) || 0) + (Number(usage.cache_creation_input_tokens) || 0);
    if (tokens) this.seen.set(marks.key, { turns: marks.turns, tokens, until: this.clock() + (hourly ? 55 : 4.5) * 60000 });
  }
}

const cents = (n) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

export function createGate({ env, fetchImpl = fetch, clock = Date.now, pollMs = 3000 }) {
  const issue = env.BURNRATE_ISSUE;
  const upstream = String(env.BURNRATE_UPSTREAM || 'https://api.anthropic.com').replace(/\/+$/, '');
  const mcp = String(env.BURNRATE_MCP_URL || '').replace(/\/+$/, '');
  const ingest = env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT;
  const extra = readPrices(env.BURNRATE_PRICES);
  const direct = new URL(upstream).hostname === 'api.anthropic.com';
  const maxAnswer = Number(env.BURNRATE_MAX_ANSWER) || 32000;
  const reportMs = 15000;
  const waitMs = 1000 * (env.BURNRATE_GATE_WAIT === undefined ? 300 : Number(env.BURNRATE_GATE_WAIT) || 0);
  const secret = { 'Content-Type': 'application/json', Accept: 'application/json', 'x-burnrate-secret': env.BURNRATE_SECRET };
  const log = (o) => { try { if (env.BURNRATE_GATE_LOG) fs.appendFileSync(env.BURNRATE_GATE_LOG, `${JSON.stringify({ at: new Date(clock()).toISOString(), ...o })}\n`); } catch { /* a log never decides anything */ } };
  const prefixes = new Prefixes(clock);
  const open = new Set(); // { usd }: requests in flight, and costs the issue has not confirmed yet
  const total = { requests: 0, usd: 0, stops: 0, last: null, news: null };
  let booked = 0; // what this gate has put on the issue, to tell it from what Claude Code reported by itself
  let freed = []; // requests waiting for another one to finish
  const free = (h) => { open.delete(h); const w = freed; freed = []; w.forEach((f) => f()); };

  const post = async (url, body, ms = 8000) => {
    const r = await fetchImpl(url, { method: 'POST', headers: secret, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
    if (!r.ok) {
      const held = r.status === 403 && Array.isArray((await r.json().catch(() => null))?.results);
      throw Object.assign(new Error(`HTTP ${r.status}`), { held });
    }
    return r.json().catch(() => ({}));
  };
  const tool = async (name, args) => {
    const rpc = await post(mcp, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { issueKey: issue, ...args } } });
    const out = JSON.parse(rpc?.result?.content?.[0]?.text || 'null');
    if (!out || rpc.error) throw new Error('no budget in the answer');
    return out;
  };
  // What the issue can still pay: its budget minus what is spent, and the same for its project's cap when there is one.
  const left = async () => {
    const b = await tool('get_budget');
    if (b.issueKey !== issue || !Number.isFinite(b.spentUsd)) throw new Error('that was not this issue\'s budget');
    // Cost held for want of a ticket, or billed by the provider and never reported, may have been spent: not again.
    const own = b.budgetSet ? b.budgetUsd - b.spentUsd - (Number(b.heldUsd) || 0) - (Number(b.gapUsd) || 0) : 0;
    const cap = Number.isFinite(b.projectCapUsd) ? b.projectCapUsd - b.projectSpentUsd - (Number(b.projectHeldUsd) || 0) : Infinity;
    // A request held at a guessed price is let go once cost that is not this gate's has reached the issue since it was sent, and
    // Claude Code has had time to send its report (every 5 seconds). No such report: it stays held.
    const others = b.spentUsd + (Number(b.heldUsd) || 0) - booked;
    for (const h of [...open]) if (h.guessedAt && clock() - h.guessedAt >= reportMs && others > h.others + 1e-9) free(h);
    return { usd: Math.min(own, cap), others, pending: b.pendingIncreases || 0, budgetUsd: b.budgetUsd };
  };
  const held = () => [...open].reduce((s, h) => s + h.usd, 0);

  // Books a finished request. Kept in `open` until the issue has it, so the next request cannot spend the same money.
  const book = async (h, { id, session, model, usage, usd }) => {
    h.usd = usd;
    const a = (key, v) => ({ key, value: { stringValue: String(v) } });
    const n = (v) => Number(v) || 0;
    const attributes = [a('event.name', 'api_request'), a('session.id', session), a('model', model), a('cost_usd', usd), a('input_tokens', n(usage.input_tokens)), a('output_tokens', n(usage.output_tokens)),
      a('cache_read_tokens', n(usage.cache_read_input_tokens)), a('cache_creation_tokens', n(usage.cache_creation_input_tokens)), ...(id ? [a('request_id', id)] : [])];
    const payload = { resourceLogs: [{ resource: { attributes: [a('burnrate.issue', issue)] }, scopeLogs: [{ logRecords: [{ body: { stringValue: 'claude_code.api_request' }, attributes }] }] }] };
    for (let i = 0; i < 4; i += 1) {
      try { await post(ingest, payload); booked += usd; free(h); return true; } catch (e) {
        // 403 with the ledger's results: the cost is recorded there, as held. left() subtracts it, so holding it here
        // too would count it twice, and sending it again changes nothing. A 403 without them is somebody else's.
        if (e.held) { log({ kind: 'held', usd }); booked += usd; free(h); return true; }
        await sleep(500 * 2 ** i);
      }
    }
    h.done = true;
    log({ kind: 'not-booked', usd }); // stays held here, so it still counts against this session
    return false;
  };

  const countPrompt = async (body, headers, url) => {
    const { max_tokens: _m, stream: _s, metadata: _d, ...rest } = body;
    try {
      const r = await fetchImpl(`${upstream}/v1/messages/count_tokens${new URL(url, 'http://x').search}`, { method: 'POST', headers, body: JSON.stringify(rest), signal: AbortSignal.timeout(10000) });
      const n = (await r.json()).input_tokens;
      if (r.ok && n > 0) return Math.ceil(n * 1.01) + 50; // the count is an estimate
    } catch { /* fall through */ }
    return Math.ceil(Buffer.byteLength(JSON.stringify(rest)) / 2); // about twice what code or prose comes to
  };

  let turn = Promise.resolve(); // one decision at a time: two requests must not see the same money
  const inTurn = (fn) => { const p = turn.then(fn, fn); turn = p.catch(() => {}); return p; };

  // Resolves to { send: true, maxTokens, hold } or { send: false, message }.
  async function admit(body, headers, url, gone) {
    const p = priceOf(body.model, extra);
    if (!p) return { send: false, message: `Burnrate does not know the price of ${body.model}, so the request was not sent. Put its price in BURNRATE_PRICES.` };
    const marks = prefixes.marks(body);
    const tokens = await countPrompt(body, headers, url);
    const cached = prefixes.cached(marks);
    const promptUsd = promptCeiling({ tokens, cached, body, p });
    const outUsd = p.out * rate(p, tokens, body);
    const until = clock() + waitMs;
    const giveUp = Math.max(until, clock() + 2 * reportMs);
    let asked = null;
    for (;;) {
      if (gone()) return { send: false, message: 'gone' };
      let b;
      const verdict = await inTurn(async () => {
        b = await left();
        const d = authorise({ leftUsd: b.usd - held(), promptUsd, askedTokens: body.max_tokens, outUsd, maxAnswer });
        if (d.send) { d.hold = { usd: d.holdUsd, others: b.others }; open.add(d.hold); }
        return d;
      });
      if (verdict.send) {
        total.last = { nextAnswerTokens: verdict.maxTokens, outUsd };
        if (asked !== null) total.news = b.usd; // the hook tells the agent once, at its next tool call
        return { ...verdict, p, marks, tokens, cached, waited: asked !== null };
      }
      if (open.size && authorise({ leftUsd: b.usd, promptUsd, askedTokens: body.max_tokens, outUsd, maxAnswer }).send) { // only another request is in the way
        if (clock() >= giveUp && [...open].every((h) => h.done)) return { send: false, message: `Burnrate: the cost of earlier requests has not reached ${issue} (${cents(held())} still held on this machine), so this one was not sent. Check that cost reporting is on: source .claude/burnrate.env` };
        await Promise.race([new Promise((r) => { freed.push(r); }), sleep(pollMs)]);
        continue;
      }
      const why = `${issue} has ${cents(Math.max(0, b.usd))} left and the next request can cost ${cents(verdict.needUsd)} or more`;
      if (asked === null) {
        total.stops += 1;
        const each = total.requests ? total.usd / total.requests : 0;
        asked = Math.ceil(100 * Math.max(10 * each, verdict.needUsd - Math.max(0, b.usd) + 8000 * outUsd)) / 100;
        log({ kind: 'stop', leftUsd: b.usd, needUsd: verdict.needUsd, askedUsd: b.pending ? 0 : asked });
        if (!b.pending) await tool('request_increase', { amountUsd: asked, reason: `Stopped before sending: ${why}.${each ? ` The last ${total.requests} requests cost ${cents(each)} each on average; this is about ten more.` : ''}` }).catch(() => {});
      }
      if (clock() >= until) return { send: false, message: `Burnrate: ${why}, so it was not sent. A person has been asked in Jira. After they approve, go on with: node hooks/burnrate-gate.mjs claude --continue` };
      await sleep(pollMs);
    }
  }

  const refuse = (res, message) => {
    const body = JSON.stringify({ type: 'error', error: { type: 'billing_error', message } });
    res.writeHead(402, { 'Content-Type': 'application/json', 'x-should-retry': 'false' });
    res.end(body);
  };
  const DROP = new Set(['host', 'connection', 'content-length', 'accept-encoding', 'transfer-encoding', 'content-encoding', 'keep-alive']);
  const clean = (h) => Object.fromEntries(Object.entries(h).filter(([k]) => !DROP.has(k)));

  async function handle(req, res) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let raw = Buffer.concat(chunks);
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/burnrate/gate') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ issue, waits: waitMs > 0, moreUsd: total.news, outUsd: total.last?.outUsd ?? null, requests: total.requests, usd: total.usd })); total.news = null; return; }
    if (!path.startsWith('/v1/') && path !== '/') { res.writeHead(404); res.end(); return; }
    const headers = clean(req.headers);
    const paid = req.method === 'POST' && path === '/v1/messages';
    const free1 = req.method === 'GET' || req.method === 'HEAD' || path === '/v1/messages/count_tokens';
    if (!paid && !free1) { refuse(res, `Burnrate cannot price ${req.method} ${path}, so it was not sent.`); return; }
    const stop = new AbortController();
    let left1 = false;
    res.on('close', () => { if (!res.writableFinished) { left1 = true; stop.abort(); } });
    let ok = null;
    let body = null;
    if (paid) {
      try { body = JSON.parse(raw); } catch { refuse(res, 'Burnrate could not read the request, so it was not sent.'); return; }
      try { ok = await admit(body, headers, req.url, () => left1); } catch (e) { ok = { send: false, message: `Burnrate could not read the budget of ${issue} (${String(e?.message || e)}), so the request was not sent.` }; }
      if (!ok.send) { if (!left1) refuse(res, ok.message); return; }
      body.max_tokens = ok.maxTokens;
      if (body.thinking?.budget_tokens >= ok.maxTokens) body.thinking.budget_tokens = Math.max(1024, ok.maxTokens - 400);
      raw = Buffer.from(JSON.stringify(body));
      if (!direct) { // the gate's word, not the agent's: whatever the client put there for the issue is replaced
        let given = null;
        try { given = JSON.parse(headers['x-litellm-spend-logs-metadata']); } catch { /* none, or not JSON */ }
        headers['x-litellm-spend-logs-metadata'] = JSON.stringify({ ...(given && typeof given === 'object' && !Array.isArray(given) ? given : {}), issue_key: issue });
      }
    }
    let up;
    try {
      up = await fetchImpl(upstream + req.url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : raw, signal: stop.signal });
    } catch (e) {
      if (ok) free(ok.hold);
      if (!left1) { res.writeHead(502, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: `Burnrate gate: the API did not answer (${String(e?.cause?.code || e?.message || e)})` } })); }
      return;
    }
    res.writeHead(up.status, clean(Object.fromEntries(up.headers)));
    let usage = null;
    let written = 0; // characters of the answer, only used if the client hangs up before the bill arrives
    let line = '';
    const dec = new TextDecoder();
    const see = (o) => { if (o?.type === 'message_start') usage = { ...o.message?.usage }; else if (o?.type === 'message_delta' && o.usage) usage = { ...usage, ...o.usage }; else if (o?.type === 'content_block_delta') written += Object.values(o.delta || {}).join('').length; };
    const stream = /event-stream/.test(up.headers.get('content-type') || '');
    let whole = '';
    try {
      for await (const c of up.body || []) {
        res.write(c);
        if (!paid || !up.ok) continue;
        const t = dec.decode(c, { stream: true });
        if (!stream) { whole += t; continue; }
        line += t;
        const ls = line.split('\n');
        line = ls.pop();
        for (const l of ls) if (l.startsWith('data:')) { try { see(JSON.parse(l.slice(5))); } catch { /* not JSON */ } }
      }
    } catch { /* the client or the API hung up */ }
    if (paid && !stream && up.ok) { try { usage = JSON.parse(whole).usage; } catch { /* no bill in it */ } }
    if (!ok) { res.end(); return; }
    if (!up.ok || !usage) { free(ok.hold); res.end(); return; }
    if (left1) usage = { ...usage, output_tokens: Math.max(Number(usage.output_tokens) || 0, Math.ceil(written / 2)) };
    const usd = costOf(usage, ok.p);
    if (ok.p.guess) { // hold it at the ceiling and book nothing: left() lets it go when the real cost is on the issue
      Object.assign(ok.hold, { usd, guessedAt: clock(), done: true });
      log({ kind: 'unknown-price', model: body.model, heldUsd: usd });
      freed.splice(0).forEach((f) => f()); // it may hold less now
      res.end();
      return;
    }
    total.requests += 1;
    total.usd += usd;
    prefixes.learn(ok.marks, usage, JSON.stringify([body.system, body.tools, body.messages]).includes('"ttl":"1h"'));
    log({ kind: 'request', model: body.model, counted: ok.tokens, cachedAssumed: ok.cached, heldUsd: ok.holdUsd, maxAnswer: ok.maxTokens, cut: ok.cut, usd, output: usage.output_tokens, read: usage.cache_read_input_tokens, wrote: usage.cache_creation_input_tokens, input: usage.input_tokens, overHeld: usd > ok.holdUsd + 1e-9 });
    const booked = book(ok.hold, { id: up.headers.get('request-id'), session: req.headers['x-claude-code-session-id'] || 'gate', model: body.model, usage, usd });
    await Promise.race([booked, sleep(2500)]); // the last bytes wait for the ledger, so the next tool call sees this cost
    res.end();
  }

  const server = http.createServer((q, r) => { handle(q, r).catch(() => { if (!r.headersSent) refuse(r, 'Burnrate gate failed, so the request was not sent.'); else r.end(); }); });
  server.requestTimeout = 0;
  return { server, total, idle: () => open.size === 0 };
}

export function missing(env) {
  return ['BURNRATE_MCP_URL', 'BURNRATE_SECRET', 'BURNRATE_ISSUE', 'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT'].filter((k) => !env[k]);
}

async function main([cmd, ...args]) {
  const { env } = process;
  const no = missing(env);
  if (no.length) throw new Error(`${no.join(', ')} not set. Run: source .claude/burnrate.env`);
  if (!cmd) throw new Error('say what to start, for example: node hooks/burnrate-gate.mjs claude');
  const gate = createGate({ env: { ...env, BURNRATE_UPSTREAM: env.BURNRATE_UPSTREAM || env.ANTHROPIC_BASE_URL } });
  await new Promise((r) => { gate.server.listen(0, '127.0.0.1', r); });
  const url = `http://127.0.0.1:${gate.server.address().port}`;
  const child = spawn(cmd, args, { stdio: 'inherit', env: { ...env, ANTHROPIC_BASE_URL: url, BURNRATE_GATE_URL: url } });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { if (s === 'SIGTERM') child.kill(s); });
  const code = await new Promise((r) => { child.on('error', (e) => { console.error(`Burnrate gate: could not start ${cmd} (${e.code})`); r(127); }); child.on('close', (c, sig) => r(sig ? 1 : c)); });
  for (let i = 0; i < 40 && !gate.idle(); i += 1) await sleep(100); // let the last cost reach the issue
  process.exit(code);
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch((e) => { console.error(`Burnrate gate: ${e?.message || e}`); process.exit(1); });
}
