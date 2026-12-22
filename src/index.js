import api, { route, webTrigger, getAppContext, privacy } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import ResolverModule from '@forge/resolver';
const Resolver = ResolverModule.default || ResolverModule;
import { emptyLedger, summary, normalizeLedger } from './budget.js';
import { createTransact, createKvsLock } from './transact.js';
import { handleIngest, handleMcpRequest } from './ingest.js';
import { resolverFns, runAction, budgetAdmin, validate as validateTransition, notifyOverBudget, SAMPLE_TARGET_JQL } from './resolvers.js';
import { INSTALL_SECRET_KEY, INSTALL_SECRET_HASH_KEY } from './secret.js';
import { createReader } from './storage.js';
import { runPrivacyCycle } from './privacy.js';
import { SETTINGS_KEY, normalizeSettings } from './settings.js';

const { read } = createReader(kvs); // null when the key does not exist, never a 404

const key = (issueKey) => `ledger:${issueKey}`;
const lockKey = (issueKey) => `lock:ledger:${issueKey}`;
const projectCapKey = (projectKey) => `project-cap:${projectKey}`;

// Post a Jira comment as the app (ADF body, REST v3). Fail-soft: returns false on any
// failure and never throws, so a comment can never break a budget action or ingest.
async function jiraComment(issueKey, text) {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: String(text).slice(0, 2000) }] }] } }),
    });
    if (!res.ok) { console.log('Burnrate comment failed, HTTP', res.status); return false; }
    return true;
  } catch (e) {
    console.log('Burnrate comment failed', String(e));
    return false;
  }
}
// Atomic once-per-crossing claim for the over-budget comment (create-if-absent, no ttl).
async function claimOverComment(issueKey, overBudgetAt) {
  try {
    await kvs.set(`over-comment:${issueKey}:${overBudgetAt}`, { at: new Date().toISOString() }, { keyPolicy: 'FAIL_IF_EXISTS' });
    return true;
  } catch { return false; } // already claimed (or KVS down: skip rather than spam)
}

// Every ledger mutation goes through transact (src/transact.js): in-process chain plus a
// cross-instance KVS lock via the conditional FAIL_IF_EXISTS write, so concurrent Forge
// instances (ingest + MCP + panel + validator on one issue) cannot lose each other's
// updates. Residual limits are documented in transact.js. The issue-property mirror is
// best-effort and runs after the lock is released, never inside the critical section.
async function mirror(ledger) {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${ledger.issueKey}/properties/burnrate`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(summary(ledger)),
    });
    if (!res.ok) console.log('issue property mirror failed, HTTP', res.status); // requestJira does not throw on 4xx/5xx
  } catch (e) {
    console.log('issue property mirror failed', String(e));
  }
  // Over-budget crossing comment (once per crossing via the KVS claim; fail-soft).
  await notifyOverBudget({ jira: { comment: jiraComment }, claimOverComment }, ledger);
}
const loadLedger = async (issueKey) => normalizeLedger(await read(key(issueKey)), issueKey);
const saveLedger = async (ledger) => { await kvs.set(key(ledger.issueKey), ledger); };
// All ledgers (cursor paged) + project caps. Wired into the MCP deps below as well
// as the resolver deps: reserve_budget enforces the project cap and get_budget
// reports it, on the secret-authenticated MCP path too, not only in the panel.
async function listLedgers(max = 1000) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith('ledger:')).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const r of page.results) if (r.value) out.push(normalizeLedger(r.value, r.value.issueKey || String(r.key).slice('ledger:'.length)));
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}
// Project caps in KVS under project-cap:<KEY> -> {projectKey, capUsd, updatedAt, updatedBy}.
const getProjectCap = async (projectKey) => read(projectCapKey(projectKey));
const deps = {
  load: loadLedger,
  listLedgers,
  getProjectCap,
  jira: { comment: jiraComment }, // request_increase (MCP/Rovo) + validator over-budget comments
  claimOverComment,
  // read() throws on a real failure, so an unreadable record is never taken for "no record".
  getSettings: async () => normalizeSettings(await read(SETTINGS_KEY)),
  setSettings: (record) => kvs.set(SETTINGS_KEY, record),
  // Non-transactional save (fallback paths only): durable write + mirror.
  async save(ledger) { await saveLedger(ledger); await mirror(ledger); },
  transact: createTransact({
    load: loadLedger,
    save: saveLedger,
    afterSave: mirror,
    // Atomic create-if-absent lock with logical expiry (no KVS ttl: ghost keys).
    ...createKvsLock({
      get: read,
      set: (k, v, o) => kvs.set(k, v, o),
      del: (k) => kvs.delete(k),
      lockKey,
    }),
  }),
};

// Jira's own answer for the calling user: {PERMISSION: {havePermission}}. Non-2xx -> {} (fail closed).
const permissionsOf = async (path) => {
  const res = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  return res.ok ? (await res.json())?.permissions || {} : {};
};
const issuePermissions = (issueKey, names) => permissionsOf(route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=${names}`);
const hasPermission = async (issueKey, name) => (await issuePermissions(issueKey, name))[name]?.havePermission === true;
const ADMIN = 'ADMINISTER_PROJECTS,BROWSE_PROJECTS,ADMINISTER';

// Dashboard/resolver deps: all ledgers (cursor paged) and Jira calls made AS THE CALLING USER.
const resolverDeps = {
  ...deps, // includes listLedgers + getProjectCap
  jira: {
    // Only issues the user can browse come back; anything else is simply absent. Errors throw (caller fails closed).
    async bulkFetch(keys) {
      const res = await api.asUser().requestJira(route`/rest/api/3/issue/bulkfetch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ issueIdsOrKeys: keys, fields: ['summary', 'status'] }),
      });
      if (!res.ok) throw new Error(`Jira bulkfetch returned HTTP ${res.status}`);
      const data = await res.json();
      return (data.issues || []).map((i) => ({ key: i.key, summary: i.fields?.summary, status: i.fields?.status?.name, statusCategory: i.fields?.status?.statusCategory?.key }));
    },
    canEdit: (issueKey) => hasPermission(issueKey, 'EDIT_ISSUES'),
    canAdmin: async (issueKey) => budgetAdmin(await issuePermissions(issueKey, ADMIN)),
    canAdminProject: async (projectKey) => budgetAdmin(await permissionsOf(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=${ADMIN}`)),
    canBrowse: (issueKey) => hasPermission(issueKey, 'BROWSE_PROJECTS'),
    comment: jiraComment,
  },
  async setProjectCap(projectKey, capUsd, who) {
    if (capUsd === null) { await kvs.delete(projectCapKey(projectKey)); return; }
    await kvs.set(projectCapKey(projectKey), { projectKey, capUsd, updatedAt: new Date().toISOString(), updatedBy: who || null });
  },
  async listProjectCaps() {
    const out = {};
    let cursor;
    do {
      let q = kvs.query().where('key', WhereConditions.beginsWith('project-cap:')).limit(100);
      if (cursor) q = q.cursor(cursor);
      const page = await q.getMany();
      for (const r of page.results) if (r.value) out[String(r.key).slice('project-cap:'.length)] = r.value;
      cursor = page.nextCursor;
    } while (cursor);
    return out;
  },
  connect: { webTriggerUrl: (k) => webTrigger.getUrl(k), appId: () => getAppContext().appAri.appId },
};
// Per-install secret: plaintext only in KVS secret storage (encrypted at
// rest), hash record in plain KVS. See src/secret.js.
resolverDeps.jira.canSiteAdmin = async () => (await permissionsOf(route`/rest/api/3/mypermissions?permissions=ADMINISTER`)).ADMINISTER?.havePermission === true;
// Newest browsable issues first, as the calling user: sample-seed targets
// (a judge who just created an issue seeds that one, not an old ticket).
// /search/jql refuses unbounded JQL, and a bare ORDER BY is unbounded, so the
// query carries a restriction (ten years) that still matches every recent issue.
resolverDeps.jira.listRecentIssues = async (limit = 10) => {
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ jql: SAMPLE_TARGET_JQL, maxResults: Math.min(50, Math.max(1, limit)), fields: ['summary'] }),
  });
  if (!res.ok) throw new Error(`Jira issue search returned HTTP ${res.status}`);
  const data = await res.json();
  return (data.issues || []).map((i) => ({ key: i.key, summary: i.fields?.summary }));
};
const secretStore = {
  getRecord: () => read(INSTALL_SECRET_HASH_KEY),
  getSecretValue: async () => (await kvs.getSecret(INSTALL_SECRET_KEY)) ?? null,
  async put(secret, record) {
    await kvs.setSecret(INSTALL_SECRET_KEY, secret);
    await kvs.set(INSTALL_SECRET_HASH_KEY, record);
  },
  envConfigured: () => Boolean(process.env.BURNRATE_SECRET),
};
resolverDeps.secretStore = secretStore;

// Shared secret: the in-app per-install secret (Setup tab, hash in KVS) and/or
// the legacy BURNRATE_SECRET Forge variable. Either is accepted; neither
// configured fails closed (503 with the Setup instruction).
const secret = async () => {
  let record = null;
  try { record = await read(INSTALL_SECRET_HASH_KEY); } catch { record = null; }
  return {
    hashes: record?.hash ? [record.hash] : [],
    secrets: process.env.BURNRATE_SECRET ? [process.env.BURNRATE_SECRET] : [],
  };
};

// --- Webtrigger 1: Claude Code OTel exporter POSTs OTLP http/json here.
export const ingest = (request) => handleIngest(request, deps, secret);

// --- Webtrigger 2: MCP Streamable-HTTP (stateless JSON-RPC) for `claude mcp add --transport http`.
// No Jira user here: this path is authorised by the shared secret only (per-issue Jira permissions cannot apply).
export const mcp = (request) => handleMcpRequest(request, deps, secret);

// --- rovo:mcp actions (Rovo/Atlassian MCP path; same tool logic).
// Calling Jira user must pass Browse (reads) / Edit (writes) on the issue; see runAction.
// Identity comes from the Forge context argument only (payload inputs are LLM-extracted).
const viaAction = (name) => (payload, context) => runAction(name, payload, resolverDeps, context); // principal.accountId read in resolvers.js
export const getBudget = viaAction('get_budget');
export const reserveBudget = viaAction('reserve_budget');
export const releaseBudget = viaAction('release_budget');
export const requestIncreaseAction = viaAction('request_increase');
export const spendReport = viaAction('spend_report');

export const validate = (args) => validateTransition(args, deps);

// --- Weekly, per installation: report stored account IDs to Atlassian and erase the closed ones (src/privacy.js).
const PRIVACY_RUN_KEY = 'privacy-last-run';
export async function privacyCycle() {
  const out = await runPrivacyCycle({
    ledgers: () => listLedgers(Infinity),
    transact: deps.transact,
    async records() {
      const caps = Object.entries(await resolverDeps.listProjectCaps()).map(([k, value]) => ({ key: projectCapKey(k), value }));
      const secretRecord = await read(INSTALL_SECRET_HASH_KEY);
      const settings = await read(SETTINGS_KEY);
      return [...caps, ...(secretRecord ? [{ key: INSTALL_SECRET_HASH_KEY, value: secretRecord }] : []), ...(settings ? [{ key: SETTINGS_KEY, value: settings }] : [])];
    },
    saveRecord: (k, value) => kvs.set(k, value),
    report: (accounts) => privacy.reportPersonalData(accounts),
    lastRun: () => read(PRIVACY_RUN_KEY),
    saveRun: (at) => kvs.set(PRIVACY_RUN_KEY, at),
  });
  console.log('Burnrate privacy cycle', JSON.stringify(out)); // counts only, never an account ID
}

// --- Resolver shared by the issue panel and the dashboard (Custom UI).
const resolver = new Resolver();
for (const [name, fn] of Object.entries(resolverFns)) resolver.define(name, (req) => fn(req, resolverDeps));
export const panelResolver = resolver.getDefinitions();
