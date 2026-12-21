import api, { route, webTrigger, getAppContext } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import ResolverModule from '@forge/resolver';
const Resolver = ResolverModule.default || ResolverModule;
import { emptyLedger, summary } from './budget.js';
import { handleIngest, handleMcpRequest } from './ingest.js';
import { resolverFns, runAction, validate as validateTransition } from './resolvers.js';

const key = (issueKey) => `ledger:${issueKey}`;

// NOTE: read-modify-write on one KVS key per issue. Concurrent writers to the same issue can lose an update;
// acceptable for one agent session per ticket (documented limitation).
const locks=new Map();
export function withIssueLock(k,fn){ const prev=locks.get(k)||Promise.resolve(); const run=prev.then(fn,fn); locks.set(k,run.catch(()=>{})); return run; }
const deps = {
  transact(issueKey, fn){ return withIssueLock(issueKey, async()=>{ const l=await this.load(issueKey); const out=await fn(l); if(out?.save!==false) await this.save(l); return out?.value??out; }); },
  async load(issueKey) {
    return (await kvs.get(key(issueKey))) || emptyLedger(issueKey);
  },
  async save(ledger) {
    await kvs.set(key(ledger.issueKey), ledger);
    // Mirror the verdict to the `burnrate` issue property: auditable in Jira and JQL-searchable (jira:entityProperty).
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
  },
};

// Does the calling Jira user hold `permission` on the issue? Non-2xx -> false (fail closed).
async function hasPermission(issueKey, permission) {
  const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=${permission}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return false;
  return (await res.json())?.permissions?.[permission]?.havePermission === true;
}

// Dashboard/resolver deps: all ledgers (cursor paged) and Jira calls made AS THE CALLING USER.
const resolverDeps = {
  ...deps,
  async listLedgers() {
    const out = [];
    let cursor;
    do {
      let q = kvs.query().where('key', WhereConditions.beginsWith('ledger:')).limit(100);
      if (cursor) q = q.cursor(cursor);
      const page = await q.getMany();
      for (const r of page.results) if (r.value) out.push(r.value);
      cursor = page.nextCursor;
    } while (cursor && out.length < 1000);
    return out;
  },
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
      return (data.issues || []).map((i) => ({ key: i.key, summary: i.fields?.summary, status: i.fields?.status?.name }));
    },
    canEdit: (issueKey) => hasPermission(issueKey, 'EDIT_ISSUES'),
    canAdmin: (issueKey) => hasPermission(issueKey, 'ADMINISTER_PROJECTS'),
    canBrowse: (issueKey) => hasPermission(issueKey, 'BROWSE_PROJECTS'),
  },
  connect: { webTriggerUrl: (k) => webTrigger.getUrl(k), appId: () => getAppContext().appAri.appId },
};

// Shared secret: `forge variables set --encrypt BURNRATE_SECRET <value> -e <env>`.
const secret = () => process.env.BURNRATE_SECRET;

// --- Webtrigger 1: Claude Code OTel exporter POSTs OTLP http/json here.
export const ingest = (request) => handleIngest(request, deps, secret());

// --- Webtrigger 2: MCP Streamable-HTTP (stateless JSON-RPC) for `claude mcp add --transport http`.
// No Jira user here: this path is authorised by the shared secret only (per-issue Jira permissions cannot apply).
export const mcp = (request) => handleMcpRequest(request, deps, secret());

// --- rovo:mcp actions (Rovo/Atlassian MCP path; same tool logic).
// Calling Jira user must pass Browse (reads) / Edit (writes) on the issue; see runAction.
const viaAction = (name) => (payload, context) => runAction(name, {...payload, context: context||payload?.context}, resolverDeps);
export const getBudget = viaAction('get_budget');
export const reserveBudget = viaAction('reserve_budget');
export const releaseBudget = viaAction('release_budget');
export const requestIncreaseAction = viaAction('request_increase');
export const spendReport = viaAction('spend_report');

export const validate = (args) => validateTransition(args, deps);

// --- Resolver shared by the issue panel and the dashboard (Custom UI).
const resolver = new Resolver();
for (const [name, fn] of Object.entries(resolverFns)) resolver.define(name, (req) => fn(req, resolverDeps));
export const panelResolver = resolver.getDefinitions();
