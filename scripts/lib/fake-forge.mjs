// A stand-in for the Forge platform, so src/index.js itself can run offline: key-value storage with its conditional
// write, encrypted secrets, and the few Jira REST calls the app makes. Nothing here is Burnrate code.
// Import scripts/lib/forge-loader.mjs before src/index.js to have '@forge/api' and '@forge/kvs' resolve to this file.
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const wait = () => new Promise((r) => setImmediate(r)); // every storage call yields, so concurrent calls really interleave

export const forge = {
  secrets: new Map(), // kept by reset(): it empties one installation's data, and the app may hold its key in memory
  reset() {
    this.kv = new Map();
    this.properties = new Map(); // issue key -> the `burnrate` issue property
    this.comments = [];
    this.user = null; // who asUser() is
    this.can = {}; // account -> the permissions it has
    this.hidden = new Set(); // issue keys Jira does not return to asUser()
    this.searches = []; // JQL sent to /search/jql
    this.found = []; // the keys it answers with
    this.propertyDown = false;
    this.down = false; // storage outage
    this.frozen = null; // a snapshot queries answer from, as if they had not caught up
  },
  freezeQueries() { this.frozen = copy([...this.kv]); },
};
forge.reset();
const up = async () => { await wait(); if (forge.down) throw new Error('storage is down'); };

export const WhereConditions = { beginsWith: (prefix) => prefix };
export const kvs = {
  async get(k) { await up(); return copy(forge.kv.get(k)); },
  async set(k, v, options) {
    await up();
    if (options?.keyPolicy === 'FAIL_IF_EXISTS' && forge.kv.has(k)) throw new Error('KEY_CONFLICT');
    forge.kv.set(k, copy(v));
  },
  async delete(k) { await up(); forge.kv.delete(k); },
  async batchGet(keys) {
    await up();
    const has = keys.filter(({ key }) => forge.kv.has(key));
    return {
      successfulKeys: has.map(({ key }) => ({ key, value: copy(forge.kv.get(key)) })),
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
export const route = (parts, ...values) => String.raw({ raw: parts }, ...values.map((v) => encodeURIComponent(v)));
export const webTrigger = { getUrl: async (k) => `https://example.invalid/${k}` };
export const getAppContext = () => ({ appAri: { appId: 'offline' } });
export const privacy = { reportPersonalData: async () => [] };
export default { asApp: () => ({ requestJira }), asUser: () => ({ requestJira }) };
