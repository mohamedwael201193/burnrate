// The demo mirror's backend. It is the app's own code, run in the page instead of on Forge:
//   the resolvers the panel and dashboard call      src/resolvers.js
//   the Done validator                              src/resolvers.js validate
//   the agent's MCP endpoint and spend ingest       src/ingest.js
//   the PreToolUse hook Claude Code runs            hooks/burnrate-hook.mjs decide
//   the hook's ticket redemption after a reserve    hooks/burnrate-hook.mjs redeem
//   the reserve action of the Atlassian MCP path    src/resolvers.js runAction
//   the guided demo behind "Run the demo"           src/demo.js, with this page in place of Jira's API
//   the write queue around every ledger change      src/transact.js
// What is made up, and only this: the four tickets, the one person (allowed to do everything), the agent's own account, the storage (this
// browser tab), and the agent, which follows a fixed list of tool calls with fixed SAMPLE prices. No model runs.
// The hook runs with its defaults and the site requires spend tickets, so the agent reserves before it works and its cost
// counts only against a reservation bound to its session.
import { normalizeLedger, summary } from '../../../src/budget.js';
import { createLedgerStore } from '../../../src/receipt.js';
import { handleIngest, handleMcpRequest } from '../../../src/ingest.js';
import { notifyOverBudget, resolverFns, runAction, validate } from '../../../src/resolvers.js';
import { normalizeSettings } from '../../../src/settings.js';
import { demoFns } from '../../../src/demo.js';
import { createTransact } from '../../../src/transact.js';
import { decide, isOver, isWindDown, redeem, sessionTag } from '../../../hooks/burnrate-hook.mjs';

export const STORE_KEY = 'burnrate-mirror-v4'; // v3 state was signed the old way
export const PERSON = 'you-in-the-demo';
const AGENT = 'agent-account-in-the-demo'; // not the person's, or they could not confirm what it spent
const SECRET = `br1.BURN.${'mirror-page-only'.padEnd(43, '-')}`; // opens nothing: hook and ledger are in the same page
const HOST = 'https://mirror.invalid/mcp';
const MODEL = 'claude-haiku-5-5 (SAMPLE)';
const ASK_USD = 1;
const RESERVE_TOOL = 'mcp__atlassian__reserve-budget';
const SPARE_USD = 0.04; // reserved over the list price, so the last step does not use the reservation up

const ISSUES = {
  'BURN-1': { summary: 'Refactor billing module (AI)', status: 'In Progress', file: 'src/billing/invoice.ts' },
  'BURN-2': { summary: 'Migrate auth service (AI)', status: 'In Review', file: 'src/auth/session.ts' },
  'BURN-3': { summary: 'Generate API docs (AI)', status: 'To Do', file: 'docs/api.md' },
  'BURN-4': { summary: 'Write release notes (AI)', status: 'To Do', file: 'CHANGELOG.md' }, // left untouched: "Load sample" and first budget
};
export const STATUSES = ['To Do', 'In Progress', 'In Review', 'Done'];
// The agent's remaining work on a ticket. The price of a call lands on the ledger only if the hook lets it through.
export const toolsFor = (key) => [
  { tool: 'Edit', arg: ISSUES[key]?.file || 'src/billing/invoice.ts', did: 'File updated', costUsd: 0.06 },
  { tool: 'Bash', arg: 'npm test', did: 'Tests pass', costUsd: 0.05 },
];
export const SUBAGENT = { tool: 'Agent', arg: 'Review the whole change', did: 'Review finished', costUsd: 0.2 };

const copy = (x) => JSON.parse(JSON.stringify(x));
const forgeRequest = (url, init) => ({
  method: init.method, body: init.body, userPath: new URL(url).pathname.replace(/^\/mcp/, ''),
  headers: Object.fromEntries(Object.entries(init.headers).map(([k, v]) => [k, [v]])), queryParameters: {},
});

export function createMirror(storage) {
  let state;
  let saveError = null;
  const listeners = new Set();
  const changed = () => {
    state.version += 1;
    try { storage.setItem(STORE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = String(e?.message || e); } // still works until reload
    for (const fn of listeners) fn();
  };
  const fresh = () => ({
    version: 0, ledgers: {}, caps: {}, claims: {}, secrets: {}, settings: { tickets: 'required' }, agent: {},
    issues: Object.fromEntries(Object.entries(ISSUES).map(([k, v]) => [k, { summary: v.summary, status: v.status, refusal: null, refusals: 0, comments: [] }])),
  });

  // ---- the edges Forge and Jira provide in production (see src/index.js) ----
  // Signed and checked as on Forge, with a key that protects nothing here: it is in the same page.
  const store = createLedgerStore({
    read: async (k) => (state.ledgers[k] ? copy(state.ledgers[k]) : null),
    write: async (l) => { state.ledgers[l.issueKey] = copy(l); changed(); },
    key: async () => 'mirror-page-only',
  });
  const { load, save } = store;
  const comment = async (k, text) => { if (!state.issues[k]) return false; state.issues[k].comments.push({ at: new Date().toISOString(), text }); changed(); return true; };
  const claimOverComment = async (k, at) => { const id = `${k}:${at}`; if (state.claims[id]) return false; state.claims[id] = true; return true; };
  const yes = async (k) => Boolean(state.issues[k]);
  const deps = {
    load, save, claimOverComment,
    transact: createTransact({ load, save, afterSave: (l) => notifyOverBudget({ jira: { comment }, claimOverComment }, l) }),
    listLedgers: async () => Promise.all(Object.keys(state.ledgers).map(load)),
    getProjectCap: async (p) => state.caps[p] ?? null,
    listProjectCaps: async () => copy(state.caps),
    setProjectCap: async (projectKey, capUsd, who) => {
      if (capUsd === null) delete state.caps[projectKey];
      else state.caps[projectKey] = { projectKey, capUsd, updatedAt: new Date().toISOString(), updatedBy: who || null };
      changed();
    },
    getSettings: async () => normalizeSettings(state.settings), // tickets required, as on a new install
    setSettings: async (record) => { state.settings = record; changed(); },
    jira: {
      bulkFetch: async (keys) => keys.filter((k) => state.issues[k]).map((k) => ({ key: k, summary: state.issues[k].summary, status: state.issues[k].status, statusCategory: state.issues[k].status === 'Done' ? 'done' : 'indeterminate' })),
      canBrowse: yes, canEdit: yes, canAdmin: yes, canAdminProject: async () => true, canSiteAdmin: async () => true, comment,
      listRecentIssues: async (n) => Object.keys(state.issues).slice(0, n).map((key) => ({ key })),
    },
    connect: { webTriggerUrl: async () => null, appId: () => undefined }, // no server behind this page, so Setup shows placeholders
    secretStore: {
      list: async () => Object.entries(state.secrets).map(([projectKey, { record }]) => ({ projectKey, record })),
      get: async (k) => state.secrets[k]?.record ?? null,
      reveal: async (k) => state.secrets[k]?.value ?? null,
      put: async (k, value, record) => { state.secrets[k] = { value, record }; changed(); },
      remove: async (k) => { delete state.secrets[k]; changed(); },
    },
    // The guided demo: the page keeps the ticket, and the validator on Done is always on here.
    gate: { state: async () => ({ attached: true, gated: true }), set: async () => ({ ok: true, attached: true, changed: false }) },
    demo: {
      projects: async () => [{ id: '1', key: 'BURN', name: 'Burnrate demo' }],
      issueTypes: async () => [{ id: '1', name: 'Task' }],
      createIssue: async ({ summary: title }) => {
        const key = `BURN-${1 + Math.max(...Object.keys(state.issues).map((k) => Number(k.split('-')[1])))}`;
        state.issues[key] = { summary: title, status: 'In Progress', refusal: null, refusals: 0, comments: [] };
        changed();
        return key;
      },
      moveToDone: async (key) => { const moved = await move(key, 'Done'); return { status: moved ? 204 : 400, moved, message: state.issues[key].refusal?.message ?? null, to: 'Done' }; },
      deleteIssue: async (key) => { delete state.issues[key]; delete state.agent[key]; changed(); return true; },
      removeLedger: async (key) => { delete state.ledgers[key]; changed(); },
      rememberGate: async () => {},
    },
  };
  const context = (issueKey) => ({ accountId: PERSON, extension: issueKey ? { issue: { key: issueKey } } : {} });
  // The hook and the exporter speak HTTP. Same requests, answered by the same handlers.
  const fetchImpl = async (url, init) => {
    const out = await handleMcpRequest(forgeRequest(url, init), deps, SECRET);
    return { ok: out.statusCode < 300, status: out.statusCode, json: async () => JSON.parse(out.body) };
  };
  const mcp = async (name, args) => {
    const res = await fetchImpl(HOST, { method: 'POST', headers: { 'x-burnrate-secret': SECRET }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    return (await res.json()).result.structuredContent;
  };
  const sessionId = (k) => `sample-session-${k.toLowerCase()}`;
  async function spend(issueKey, costUsd, n) {
    const attr = (key, v) => ({ key, value: typeof v === 'number' ? { doubleValue: v } : { stringValue: v } });
    const body = JSON.stringify({ resourceLogs: [{ resource: { attributes: [attr('burnrate.issue', issueKey)] }, scopeLogs: [{ logRecords: [{
      body: { stringValue: 'claude_code.api_request' },
      attributes: [attr('event.name', 'api_request'), attr('session.id', sessionId(issueKey)), attr('request_id', `sample-${issueKey.toLowerCase()}-live-${n}`),
        attr('model', MODEL), attr('cost_usd', costUsd), attr('input_tokens', Math.round(costUsd * 18000)), attr('output_tokens', Math.round(costUsd * 6500))],
    }] }] }] });
    const out = await handleIngest({ method: 'POST', body, headers: { 'x-burnrate-secret': [SECRET] } }, deps, SECRET);
    if (out.statusCode !== 200) throw new Error(`ingest answered ${out.statusCode}`);
  }

  // ---- the agent: a fixed list of calls, each put to the real hook ----
  const agentOf = (k) => (state.agent[k] ||= { next: 0, calls: 0, log: [] });
  const say = (k, entry) => { agentOf(k).log = [...agentOf(k).log, { ...entry, at: new Date().toISOString() }].slice(-40); changed(); };
  const hookEnv = (k) => ({ BURNRATE_MCP_URL: HOST, BURNRATE_SECRET: SECRET, BURNRATE_ISSUE: k, BURNRATE_ACTOR: AGENT });
  const hook = (k, toolName) => decide({ input: { hook_event_name: 'PreToolUse', tool_name: toolName, session_id: sessionId(k) }, env: hookEnv(k), fetchImpl });
  const cents = (usd) => Math.floor(usd * 100 + 1e-6) / 100;
  // The agent's first step: reserve through the Atlassian path, then let the hook's PostToolUse code bind the ticket to the
  // session. Nothing is reserved while the issue is over budget or unbudgeted: the hook's denial explains that.
  async function reserveFirst(issueKey, nextUsd, planUsd) {
    const b = summary(await load(issueKey));
    if (b.verdict === 'over' || b.verdict === 'unconfigured') return;
    const tag = sessionTag(sessionId(issueKey));
    const mine = b.openReservations.filter((r) => r.session === tag).reduce((n, r) => n + r.remainingUsd, 0);
    if (mine >= nextUsd - 1e-9 && !b.heldUsd) return;
    // Cost on hold is taken over by the new reservation's ticket, so it is reserved for too.
    const amountUsd = cents(Math.min(planUsd + SPARE_USD + b.heldUsd - mine, b.remainingUsd + b.heldUsd));
    if (!(amountUsd > 0) || (await hook(issueKey, RESERVE_TOOL)).action === 'deny') return;
    const a = agentOf(issueKey);
    a.holds = (a.holds || 0) + 1;
    const out = await runAction('reserve_budget', { issueKey, amountUsd, idempotencyKey: `${sessionId(issueKey)}-${a.holds}` }, deps, { principal: { accountId: AGENT } });
    if (!out.ok) { say(issueKey, { t: 'say', text: `Reservation refused. ${out.reason}` }); return; }
    const problem = await redeem({ input: { hook_event_name: 'PostToolUse', tool_name: RESERVE_TOOL, tool_response: out, session_id: sessionId(issueKey) }, env: hookEnv(issueKey), fetchImpl });
    say(issueKey, { t: 'reserved', tool: 'reserve-budget', arg: `${issueKey}, $${amountUsd.toFixed(2)}`, text: problem || 'Reserved. The hook bound it to this session.' });
  }
  async function call(issueKey, step) {
    const a = agentOf(issueKey);
    const d = await hook(issueKey, step.tool);
    if (d.action === 'deny') { say(issueKey, { t: 'denied', tool: step.tool, arg: step.arg, text: d.reason }); return false; }
    a.calls += 1;
    await spend(issueKey, step.costUsd, a.calls);
    say(issueKey, { t: 'ran', tool: step.tool, arg: step.arg, text: step.did, costUsd: step.costUsd, context: d.context || null });
    return true;
  }
  // A denied agent asks once, then waits.
  async function ask(issueKey, left) {
    const b = await mcp('get_budget', { issueKey });
    if (b.pendingIncreases > 0) say(issueKey, { t: 'say', text: 'Stopped. My request for more budget is waiting for a person in Jira.' });
    else {
      const r = await mcp('request_increase', { issueKey, amountUsd: ASK_USD, reason: `[SAMPLE] ${left}` });
      say(issueKey, { t: 'say', text: r.ok ? `Stopped. I asked for $${ASK_USD.toFixed(2)} more and will wait for a person in Jira.` : `Stopped. ${r.reason}` });
    }
  }
  // Work until the hook says no or the list is finished.
  async function runAgent(issueKey) {
    const list = toolsFor(issueKey);
    const a = agentOf(issueKey);
    while (a.next < list.length) {
      await reserveFirst(issueKey, list[a.next].costUsd, list.slice(a.next).reduce((n, s) => n + s.costUsd, 0));
      if (await call(issueKey, list[a.next])) { a.next += 1; continue; }
      await ask(issueKey, `${list.length - a.next} of ${list.length} steps left on this ticket`);
      return;
    }
    say(issueKey, { t: 'say', text: 'Finished. Nothing left to run on this ticket.' });
    // The last call can cost more than was left to reserve. The rest is held, and only a person's approval makes room.
    const b = summary(await load(issueKey));
    if (b.heldUsd > 0 && b.verdict === 'over') await ask(issueKey, 'the last step cost more than the reservation covered');
  }
  // A subagent is work like any other. From the wind-down on it is denied, so nothing is reserved for it.
  async function trySubagent(issueKey) {
    const b = summary(await load(issueKey));
    if (!isOver(b) && !isWindDown(b)) await reserveFirst(issueKey, SUBAGENT.costUsd, SUBAGENT.costUsd);
    return call(issueKey, SUBAGENT);
  }

  // ---- Jira's side: a transition, with the validator on Done ----
  async function move(issueKey, status) {
    const it = state.issues[issueKey];
    if (status === 'Done') {
      const out = await validate({ issue: { key: issueKey } }, deps);
      if (out.result === false) { it.refusal = { at: new Date().toISOString(), message: out.errorMessage }; it.refusals += 1; changed(); return false; }
    }
    it.status = status;
    it.refusal = null;
    changed();
    return true;
  }

  async function start() {
    state = fresh();
    await resolverFns.seedSampleData({ payload: { issueKeys: ['BURN-1', 'BURN-2', 'BURN-3'] }, context: context() }, deps);
    changed();
  }
  const ready = (async () => {
    let kept = null;
    try { kept = JSON.parse(storage.getItem(STORE_KEY)); } catch { /* start fresh */ }
    if (kept?.issues && kept?.ledgers) state = kept; else await start();
  })();

  return {
    ready,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    version: () => state?.version ?? -1,
    async invoke(name, payloadJson, issueKey) {
      await ready;
      const fns = { ...resolverFns, ...demoFns };
      const fn = Object.hasOwn(fns, name) ? fns[name] : null;
      if (!fn) throw new Error(`no resolver ${name}`);
      return JSON.stringify((await fn({ payload: JSON.parse(payloadJson) ?? undefined, context: context(issueKey) }, deps)) ?? null);
    },
    move,
    runAgent,
    trySubagent,
    reset: start,
    // Everything the page needs to draw one ticket, read from the same ledger the panel reads.
    look(issueKey) {
      const l = normalizeLedger(state.ledgers[issueKey] ? copy(state.ledgers[issueKey]) : null, issueKey);
      const a = state.agent[issueKey] || { next: 0, log: [] };
      return {
        ...copy(state.issues[issueKey]), issueKey, budget: summary(l), log: a.log, saveError,
        requests: (l.events || []).filter((e) => e.kind === 'spend').length,
        approvedUsd: (l.events || []).filter((e) => e.kind === 'approve').reduce((n, e) => n + (e.amountUsd || 0), 0),
        finished: a.next >= toolsFor(issueKey).length,
        nextTool: toolsFor(issueKey)[a.next] || null,
        request: copy((l.increaseRequests || []).find((r) => r.status === 'pending') || null),
        approval: copy((l.events || []).filter((e) => e.kind === 'approve').sort((p, q) => (p.at < q.at ? -1 : 1)).at(-1) || null),
      };
    },
    issues: () => Object.entries(state.issues).map(([key, i]) => ({ key, summary: i.summary, status: i.status })),
  };
}
