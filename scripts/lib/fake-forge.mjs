// A stand-in for the Forge platform, so src/index.js itself can run offline: key-value storage with its conditional
// writes, custom entities and transactions, encrypted secrets, and the few Jira REST calls the app makes. Nothing here is Burnrate code.
// Import scripts/lib/forge-loader.mjs before src/index.js to have '@forge/api' and '@forge/kvs' resolve to this file.
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const wait = () => new Promise((r) => setImmediate(r)); // every storage call yields, so concurrent calls really interleave

export const forge = {
  secrets: new Map(), // kept by reset(): it empties one installation's data, and the app may hold its key in memory
  reset() {
    this.kv = new Map();
    this.entities = new Map(); // entity name -> Map, apart from the plain keys as on Forge
    this.beforeCommit = null; // awaited once by the next transaction, to stall one writer
    this.properties = new Map(); // issue key -> the `burnrate` issue property
    this.comments = [];
    this.user = null; // who asUser() is
    this.can = {}; // account -> the permissions it has
    this.hidden = new Set(); // issue keys Jira does not return to asUser()
    this.searches = []; // JQL sent to /search/jql
    this.found = []; // the keys it answers with
    this.propertyDown = false;
    this.down = false; // storage outage
    this.site = null; // a small Jira for the guided demo, see fakeSite()
    this.frozen = null; // a snapshot queries answer from, as if they had not caught up
  },
  freezeQueries() { this.frozen = copy([...this.kv]); },
};
forge.reset();
const up = async () => { await wait(); if (forge.down) throw new Error('storage is down'); };

export const WhereConditions = { beginsWith: (prefix) => prefix };
export const FilterConditions = { equalTo: (v) => (x) => x === v, notExists: () => (x) => x === undefined };
export class Filter {
  all = [];
  and(field, test) { this.all.push([field, test]); return this; }
  holds(record) { return this.all.every(([field, test]) => test(record?.[field])); }
}
const tableOf = (entityName) => {
  if (!entityName) return forge.kv;
  if (!forge.entities.has(entityName)) forge.entities.set(entityName, new Map());
  return forge.entities.get(entityName);
};
// Forge refuses an entity number that does not fit 32 bits: a time in milliseconds has to be kept in seconds.
const typed = (v) => { for (const [k, x] of Object.entries(v)) if (typeof x === 'number' && x !== (x | 0)) throw new Error(`INCORRECT_PROPERTY_TYPE: ${k}`); };
const put = async (table, k, v, options) => {
  await up();
  if (options?.keyPolicy === 'FAIL_IF_EXISTS' && table().has(k)) throw new Error('KEY_CONFLICT');
  if (table() !== forge.kv) typed(v);
  table().set(k, copy(v));
};
export const kvs = {
  async get(k) { await up(); return copy(forge.kv.get(k)); },
  set: (k, v, options) => put(() => forge.kv, k, v, options),
  entity: (name) => ({
    async get(k) { await up(); return copy(tableOf(name).get(k)); },
    set: (k, v, options) => put(() => tableOf(name), k, v, options),
  }),
  // All or nothing: every condition is looked at before anything is written.
  transact() {
    const steps = [];
    const t = {
      set(k, v, entity) { steps.push({ k, v, entity }); return t; },
      delete(k, entity) { steps.push({ k, entity, gone: true }); return t; },
      async execute() {
        const stall = forge.beforeCommit;
        forge.beforeCommit = null;
        await stall?.();
        await up();
        for (const { k, entity } of steps) if (entity?.conditions && !entity.conditions.holds(tableOf(entity.entityName).get(k))) throw new Error('CONDITION_NOT_MET');
        for (const { v, entity } of steps) if (entity && v) typed(v);
        for (const { k, v, entity, gone } of steps) { if (gone) tableOf(entity?.entityName).delete(k); else tableOf(entity?.entityName).set(k, copy(v)); }
      },
    };
    return t;
  },
  async delete(k) { await up(); forge.kv.delete(k); },
  async batchGet(keys) {
    await up();
    const has = keys.filter(({ key, entityName }) => tableOf(entityName).has(key));
    return {
      successfulKeys: has.map(({ key, entityName }) => ({ key, entityName, value: copy(tableOf(entityName).get(key)) })),
      failedKeys: keys.filter((k) => !has.includes(k)).map(({ key }) => ({ key, error: { code: 'KEY_NOT_FOUND' } })),
    };
  },
  async getSecret(k) { await up(); return forge.secrets.get(k); },
  async setSecret(k, v, options) {
    await up();
    if (options?.keyPolicy === 'FAIL_IF_EXISTS' && forge.secrets.has(k)) throw new Error('KEY_CONFLICT');
    forge.secrets.set(k, v);
  },
  query() {
    let prefix = '';
    const q = {
      where: (_, p) => { prefix = p; return q; }, limit: () => q, cursor: () => q,
      async getMany() {
        await up();
        return { results: (forge.frozen || [...forge.kv]).filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value: copy(value) })) };
      },
    };
    return q;
  },
};

const answer = (status, body) => ({ ok: status < 300, status, json: async () => copy(body) });
async function requestJira(path, { method = 'GET', body } = {}) {
  await wait();
  const sent = body ? JSON.parse(body) : null;
  const key = /\/issue\/([A-Z][A-Z0-9_]+-\d+)\//.exec(path)?.[1];
  if (forge.site) { const out = await forge.site({ path, method, sent, key, user: forge.user, answer }); if (out) return out; }
  if (path.includes('/properties/burnrate')) {
    if (forge.propertyDown) return answer(500, {});
    if (method === 'PUT') { forge.properties.set(key, sent); return answer(200, {}); }
    return forge.properties.has(key) ? answer(200, { value: forge.properties.get(key) }) : answer(404, {});
  }
  if (path.endsWith('/comment')) { forge.comments.push({ key, text: sent.body.content[0].content[0].text }); return answer(201, {}); }
  if (path.includes('/mypermissions')) {
    const has = forge.can[forge.user] || [];
    return answer(200, { permissions: Object.fromEntries(has.map((p) => [p, { havePermission: true }])) });
  }
  if (path.endsWith('/issue/bulkfetch')) return answer(200, { issues: sent.issueIdsOrKeys.filter((k) => !forge.hidden.has(k)).map((k) => ({ key: k, fields: { summary: k, status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } } })) });
  if (path.endsWith('/search/jql')) { forge.searches.push(sent.jql); return answer(200, { issues: forge.found.map((key) => ({ key, fields: {} })) }); }
  return answer(404, {});
}
// A small Jira with one project, for the guided demo: forge.site = fakeSite({validate}). It keeps a workflow, runs the
// validators attached to a transition the way Jira does (one that does not answer refuses), and creates and deletes issues.
export function fakeSite({ validate, shared = 0, editable = true, otherRule = null } = {}) {
  const s = {
    next: 100, issues: new Map(), updates: 0,
    workflow: {
      id: 'wf-1', name: 'BURN workflow', isEditable: editable, version: { id: 'v', versionNumber: 1 },
      statuses: [{ statusReference: 'todo', properties: {} }, { statusReference: 'done', properties: {} }],
      transitions: [
        { id: '1', type: 'INITIAL', name: 'Create', toStatusReference: 'todo', links: [], validators: [] },
        { id: '11', type: 'GLOBAL', name: 'To Do', toStatusReference: 'todo', links: [], validators: [] },
        { id: '41', type: 'GLOBAL', name: 'Done', toStatusReference: 'done', links: [], validators: otherRule ? [otherRule] : [] },
      ],
    },
  };
  const statuses = [{ id: '1', name: 'To Do', statusCategory: 'TODO', statusReference: 'todo' }, { id: '3', name: 'Done', statusCategory: 'DONE', statusReference: 'done' }];
  const door = () => s.workflow.transitions.find((t) => t.id === '41');
  const site = async ({ path, method, sent, key, answer: a }) => {
    const id = /\/issue\/([A-Z][A-Z0-9_]+-\d+)$/.exec(path)?.[1];
    if (path.includes('/project/search')) return a(200, { values: [{ id: '10000', key: 'BURN', name: 'Burn' }] });
    if (path.endsWith('/issuetypes')) return a(200, { issueTypes: [{ id: '10001', name: 'Task' }, { id: '10002', name: 'Sub-task', subtask: true }] });
    if (path.endsWith('/projectUsages')) return a(200, { projects: { values: [{ id: '10000' }, ...Array.from({ length: shared }, (_, i) => ({ id: String(i + 1) }))] } });
    if (path.endsWith('/workflows/update')) {
      const w = sent.workflows[0];
      if (w.version.versionNumber !== s.workflow.version.versionNumber) return a(409, { errorMessages: ['The workflow was changed by somebody else.'] });
      s.updates += 1;
      s.workflow = { ...s.workflow, ...w, version: { id: 'v', versionNumber: w.version.versionNumber + 1 } };
      return a(200, {});
    }
    if (path.endsWith('/rest/api/3/workflows')) return a(200, { workflows: [s.workflow], statuses });
    if (path.endsWith('/rest/api/3/issue') && method === 'POST') { const made = `BURN-${s.next++}`; s.issues.set(made, { fields: sent.fields, status: 'To Do' }); return a(201, { key: made }); }
    if (id && method === 'DELETE') return a(s.issues.delete(id) ? 204 : 404, {});
    if (path.endsWith('/transitions') && method === 'GET') return a(200, { transitions: [{ id: '41', name: 'Done', to: { name: 'Done', statusCategory: { key: 'done' } } }] });
    if (path.endsWith('/transitions')) {
      for (const v of door().validators.filter((x) => x.parameters?.key?.includes('burnrate-validator'))) {
        void v;
        const out = await validate({ issue: { key } });
        if (!out.result) return a(400, { errorMessages: [out.errorMessage], errors: {} });
      }
      s.issues.get(key).status = 'Done';
      return a(204, {});
    }
    return null;
  };
  return Object.assign(site, { state: s, door });
}

export const route = (parts, ...values) => String.raw({ raw: parts }, ...values.map((v) => encodeURIComponent(v)));
export const webTrigger = { getUrl: async (k) => `https://example.invalid/${k}` };
export const getAppContext = () => ({ appAri: { appId: 'offline' }, environmentAri: { environmentId: 'offline-env' } });
export const privacy = { reportPersonalData: async () => [] };
export default { asApp: () => ({ requestJira }), asUser: () => ({ requestJira }) };
