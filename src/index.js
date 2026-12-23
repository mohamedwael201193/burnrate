import api, { route, webTrigger, getAppContext, privacy } from '@forge/api';
import { kvs, Filter, FilterConditions, WhereConditions } from '@forge/kvs';
import ResolverModule from '@forge/resolver';
const Resolver = ResolverModule.default || ResolverModule;
import { createTransact, createKvsLock, createMutex } from './transact.js';
import { createLedgerStore, createReceiptKey, RECEIPT_KEY } from './receipt.js';
import { createProjectStore } from './project.js';
import { createPublisher } from './property.js';
import { auditFns, gadgetFns } from './audit.js';
import { askForBudget, checkTicketBudget } from './automation.js';
import { handleIngest, handleMcpRequest } from './ingest.js';
import { resolverFns, runAction, budgetAdmin, validate as validateTransition, notifyOverBudget, SAMPLE_TARGET_JQL } from './resolvers.js';
import { SECRET_HASHES, secretHashKeyOf, secretKeyOf } from './secret.js';
import { createReader } from './storage.js';
import { runPrivacyCycle } from './privacy.js';
import { demoFns, removeGates } from './demo.js';
import { createJiraAdmin } from './jira-admin.js';
import { createGate, validatorKey } from './workflow.js';
import { glanceOf } from './glance.js';
import { SETTINGS_KEY, normalizeSettings } from './settings.js';
import { PROVIDER_COVERAGE, PROVIDER_KEY, coverageOf } from './provider.js';

const { read, readMany } = createReader(kvs); // null when the key does not exist, never a 404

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

// The app writes and reads its copy of the figures on the Jira issue. Fail-soft on write: false, never a throw.
const setProperty = async (issueKey, value) => {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/burnrate`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
    if (!res.ok) console.log('issue property write failed, HTTP', res.status); // requestJira does not throw on 4xx/5xx
    return res.ok;
  } catch (e) {
    console.log('issue property write failed', String(e));
    return false;
  }
};
const propertyReader = (as) => async (issueKey) => {
  const res = await as().requestJira(route`/rest/api/3/issue/${issueKey}/properties/burnrate`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Jira issue property returned HTTP ${res.status}`);
  return (await res.json())?.value ?? null;
};

// Every ledger mutation goes through transact (src/transact.js): in-process chain plus a
// cross-instance lock and a revision checked by the write itself, so concurrent Forge
// instances (ingest + MCP + panel + validator on one issue) cannot lose each other's
// updates. The issue-property mirror is
// best-effort and runs after the lock is released, never inside the critical section.
async function mirror(ledger) {
  try { await publisher.afterChange(ledger); } catch (e) { console.log('issue property sync failed', String(e)); } // the hourly sync repairs it
  // Over-budget crossing comment (once per crossing via the KVS claim; fail-soft).
  await notifyOverBudget({ jira: { comment: jiraComment }, claimOverComment }, ledger);
}
// Reads check a ledger's signature and writes sign it (src/receipt.js). The key never leaves this file.
const receiptKey = createReceiptKey({
  getSecret: async () => (await kvs.getSecret(RECEIPT_KEY)) ?? null,
  createSecret: (value) => kvs.setSecret(RECEIPT_KEY, value, { keyPolicy: 'FAIL_IF_EXISTS' }),
});
// The two custom entities of manifest.yml. Forge applies a condition on them inside the write itself.
const REVISION = 'ledger-revision';
const LOCK = 'write-lock';
const only = (entityName, field, value) => ({ entityName, conditions: new Filter().and(field, value === null ? FilterConditions.notExists() : FilterConditions.equalTo(value)) });
const store = createLedgerStore({
  read: (issueKey) => read(key(issueKey)),
  revision: async (issueKey) => (await read(key(issueKey), REVISION))?.seq ?? null,
  // The record and its counter in one transaction, and only while the counter is the one this ledger was read with.
  write: (l, { from, to }) => kvs.transact().set(key(l.issueKey), l).set(key(l.issueKey), { seq: to }, only(REVISION, 'seq', from)).execute(),
  key: receiptKey,
});
const loadLedger = store.load;
const saveLedger = store.save;
// Ledgers under a key prefix (cursor paged): all of them, or one project's.
async function queryLedgers(prefix, max = Infinity) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    const revisions = await readMany(page.results.map((r) => r.key), REVISION);
    for (const r of page.results) if (r.value) out.push(await store.openRow(r.value, String(r.key).slice('ledger:'.length), revisions.get(r.key)?.seq ?? null));
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}
// Wired into the MCP deps below as well as the resolver deps: reserve_budget enforces the project cap and get_budget
// reports it, on the backup MCP path too, not only in the panel.
const listLedgers = (max = 1000) => queryLedgers('ledger:', max);
// Small records under a key prefix: [[rest of the key, value]].
async function rowsUnder(prefix) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const r of page.results) if (r.value) out.push([String(r.key).slice(prefix.length), r.value]);
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}
const kvsLock = (lockKeyOf) => createKvsLock({
  get: (k) => read(k, LOCK),
  create: (k, v) => kvs.entity(LOCK).set(k, v, { keyPolicy: 'FAIL_IF_EXISTS' }),
  replace: (k, v, token) => kvs.transact().set(k, v, only(LOCK, 'token', token)).execute(),
  remove: (k, token) => kvs.transact().delete(k, only(LOCK, 'token', token)).execute(),
  lockKey: lockKeyOf,
});
const project = createProjectStore({
  get: read,
  set: (k, v) => kvs.set(k, v),
  query: (projectKey) => queryLedgers(`ledger:${projectKey}-`),
  load: loadLedger,
  lock: createMutex(kvsLock((projectKey) => `lock:project:${projectKey}`)),
});
const receiptLock = createMutex(kvsLock(() => 'lock:provider-receipt'));
// Project caps in KVS under project-cap:<KEY> -> {projectKey, capUsd, updatedAt, updatedBy}.
const getProjectCap = async (projectKey) => read(projectCapKey(projectKey));
const deps = {
  load: loadLedger,
  listLedgers,
  getProjectCap,
  listProjectLedgers: project.listProjectLedgers,
  withProjectLock: project.withProjectLock,
  // request_increase (MCP/Rovo) + validator over-budget comments; reconcile_status reads the issue property
  jira: { comment: jiraComment, getProperty: propertyReader(() => api.asApp()) },
  claimOverComment,
  // read() throws on a real failure, so an unreadable record is never taken for "no record".
  getSettings: async () => normalizeSettings(await read(SETTINGS_KEY)),
  setSettings: (record) => kvs.set(SETTINGS_KEY, record),
  // How far the provider's signed log has been read (src/provider.js). Throws when storage does.
  async getProviderCoverage() {
    const rows = await readMany([PROVIDER_KEY, PROVIDER_COVERAGE]);
    return coverageOf(rows.get(PROVIDER_KEY), rows.get(PROVIDER_COVERAGE));
  },
  provider: {
    getKey: () => read(PROVIDER_KEY),
    getCoverage: () => read(PROVIDER_COVERAGE),
    setKey: (record) => (record ? kvs.set(PROVIDER_KEY, record) : kvs.delete(PROVIDER_KEY)),
    setCoverage: (stored) => kvs.set(PROVIDER_COVERAGE, stored),
    lock: (fn) => receiptLock('provider', fn),
  },
  // Non-transactional save (fallback paths only): durable write + mirror.
  async save(ledger) { await saveLedger(ledger); await mirror(ledger); },
  transact: createTransact({
    load: loadLedger,
    save: saveLedger,
    afterSave: mirror,
    ...kvsLock(lockKey),
  }),
};
const publisher = createPublisher({ deps, setProperty, getMarks: readMany, setMark: (k, v) => kvs.set(k, v) });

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
    getProperty: propertyReader(() => api.asUser()),
    // Keys matching a query, as the calling user (the Confluence macro's sprint filter).
    async searchKeys(jql, max = 1000) {
      const keys = [];
      let nextPageToken;
      do {
        const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ jql, maxResults: 100, fields: ['summary'], ...(nextPageToken ? { nextPageToken } : {}) }),
        });
        if (!res.ok) throw new Error(`Jira search returned HTTP ${res.status}`);
        const data = await res.json();
        keys.push(...(data.issues || []).map((i) => i.key));
        nextPageToken = data.nextPageToken;
      } while (nextPageToken && keys.length < max);
      return keys;
    },
  },
  syncProject: (projectKey) => publisher.syncProject(projectKey),
  ensureProperty: (l) => publisher.ensure(l),
  async setProjectCap(projectKey, capUsd, who) {
    if (capUsd === null) { await kvs.delete(projectCapKey(projectKey)); return; }
    await kvs.set(projectCapKey(projectKey), { projectKey, capUsd, updatedAt: new Date().toISOString(), updatedBy: who || null });
  },
  async listProjectCaps() {
    return Object.fromEntries(await rowsUnder('project-cap:'));
  },
  connect: { webTriggerUrl: (k) => webTrigger.getUrl(k), appId: () => getAppContext().appAri.appId },
};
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
// One agent secret per project: plaintext only in encrypted secret storage, hash in plain KVS. See src/secret.js.
const secretStore = {
  list: async () => (await rowsUnder(SECRET_HASHES)).map(([projectKey, record]) => ({ projectKey, record })),
  get: (projectKey) => read(secretHashKeyOf(projectKey)),
  reveal: async (projectKey) => (await kvs.getSecret(secretKeyOf(projectKey))) ?? null,
  async put(projectKey, secret, record) {
    await kvs.setSecret(secretKeyOf(projectKey), secret);
    await kvs.set(secretHashKeyOf(projectKey), record);
  },
  async remove(projectKey) {
    await kvs.delete(secretHashKeyOf(projectKey)); // first: this is what the webtriggers check
    await kvs.deleteSecret(secretKeyOf(projectKey));
  },
};
resolverDeps.secretStore = secretStore;

// The Done gate and the guided demo (src/workflow.js, src/demo.js). Jira is asked as the calling user.
const GATES_KEY = 'gates'; // project ids whose gate this app attached
const gateFor = (as) => createGate({
  request: (path, init) => as().requestJira(path, init), route,
  key: () => { const { appAri, environmentAri } = getAppContext(); return validatorKey(appAri.appId, environmentAri.environmentId); },
});
resolverDeps.gate = gateFor(() => api.asUser());
resolverDeps.demo = {
  ...createJiraAdmin({ request: (path, init) => api.asUser().requestJira(path, init), route }),
  // A site admin often has no Delete permission. src/demo.js only gets here with a ticket the demo made, for a project admin.
  async deleteIssue(issueKey) {
    for (const as of [api.asUser(), api.asApp()]) if (await createJiraAdmin({ request: (path, init) => as.requestJira(path, init), route }).deleteIssue(issueKey)) return true;
    return false;
  },
  removeLedger: (issueKey) => kvs.transact().delete(key(issueKey)).delete(key(issueKey), { entityName: REVISION }).execute(),
  async rememberGate(projectId, on) {
    const rest = ((await read(GATES_KEY)) || []).filter((id) => id !== projectId);
    await kvs.set(GATES_KEY, on ? [...rest, projectId] : rest);
  },
};
export async function beforeUninstall() {
  const admin = createJiraAdmin({ request: (path, init) => api.asApp().requestJira(path, init), route });
  const out = await removeGates({ gates: (await read(GATES_KEY)) || [], issueTypes: async (id) => (await admin.issueTypes(id)).map((t) => t.id), gate: gateFor(() => api.asApp()) });
  console.log('Burnrate before uninstall', JSON.stringify(out)); // counts only
}

// What a presented agent secret is checked against: the hash stored for the project it names. No hash: refused.
const secret = async (projectKey) => (await secretStore.get(projectKey))?.hash ?? null;

// --- Webtrigger 1: Claude Code OTel exporter POSTs OTLP http/json here.
export const ingest = (request) => handleIngest(request, deps, secret);

// --- Webtrigger 2: the hook's endpoint, not a second MCP product. The hook, a plain process with no Jira sign-in, reads the
// budget, records a stop and redeems a ticket here, and the gateway job posts its receipts. rovo:mcp below is where agents reserve.
// No Jira user here, so no permissions to check: the secret opens one project and nothing outside it (src/secret.js), and the
// replies carry no account IDs.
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
export const reconcileStatus = viaAction('reconcile_status');

// --- Jira Automation actions: run as the person whose connection the rule uses (src/automation.js).
export const automationCheck = (payload, context) => checkTicketBudget(payload, resolverDeps, context);
export const automationAsk = (payload, context) => askForBudget(payload, resolverDeps, context);

export const validate = (args) => validateTransition(args, deps);

// --- Weekly, per installation: report stored account IDs to Atlassian and erase the closed ones (src/privacy.js).
const PRIVACY_RUN_KEY = 'privacy-last-run';
export async function privacyCycle() {
  const out = await runPrivacyCycle({
    ledgers: () => listLedgers(Infinity),
    transact: deps.transact,
    async records() {
      const caps = Object.entries(await resolverDeps.listProjectCaps()).map(([k, value]) => ({ key: projectCapKey(k), value }));
      const secrets = (await secretStore.list()).map(({ projectKey, record }) => ({ key: secretHashKeyOf(projectKey), value: record }));
      const settings = await read(SETTINGS_KEY);
      const providerKey = await read(PROVIDER_KEY);
      return [...caps, ...(providerKey ? [{ key: PROVIDER_KEY, value: providerKey }] : []), ...secrets, ...(settings ? [{ key: SETTINGS_KEY, value: settings }] : [])];
    },
    saveRecord: (k, value) => kvs.set(k, value),
    report: (accounts) => privacy.reportPersonalData(accounts),
    lastRun: () => read(PRIVACY_RUN_KEY),
    saveRun: (at) => kvs.set(PRIVACY_RUN_KEY, at),
  });
  console.log('Burnrate privacy cycle', JSON.stringify(out)); // counts only, never an account ID
}

// --- Hourly: write the JQL properties that time or a failed write left out of date (src/property.js).
export async function propertySync() {
  console.log('Burnrate property sync', JSON.stringify(await publisher.syncAll(await listLedgers(Infinity)))); // counts only
}

// --- Resolver shared by the issue panel and the dashboard (Custom UI).
const resolver = new Resolver();
for (const [name, fn] of Object.entries({ ...resolverFns, ...demoFns })) resolver.define(name, (req) => fn(req, resolverDeps));
export const panelResolver = resolver.getDefinitions();

// The badge beside "Burnrate" in the issue's right-hand column, before anybody opens anything (src/glance.js).
export const issueGlance = (payload) => glanceOf(payload, resolverDeps);

// The dashboard gadget and the Confluence macro each get their own resolver with one read-only function (src/audit.js).
const readOnly = (fns) => {
  const r = new Resolver();
  for (const [name, fn] of Object.entries(fns)) r.define(name, (req) => fn(req, resolverDeps));
  return r.getDefinitions();
};
export const gadgetResolver = readOnly(gadgetFns);
export const auditResolver = readOnly(auditFns);
