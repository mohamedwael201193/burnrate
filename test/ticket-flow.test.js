// Tickets end to end: the rovo:mcp action, the MCP endpoint, the ticket and ingest webtriggers and the real write
// queue over an in-memory store.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { emptyLedger, exportCsv, normalizeLedger, summary } from '../src/budget.js';
import { handleIngest, handleMcpRequest } from '../src/ingest.js';
import { TOOLS } from '../src/mcp.js';
import { getConnectInfo, getDashboard, getLedger, getSiteSettings, resolverFns, rotateInstallSecret, runAction, setSiteSettings, validate } from '../src/resolvers.js';
import { accountsIn } from '../src/privacy.js';
import { normalizeSettings } from '../src/settings.js';
import { createTransact } from '../src/transact.js';
import { sealedStore } from './helpers/sealed.js';

const SECRET = 'br1.BURN.flow---------------------------------------';
const AGENT = 'acct-agent';
const copy = (x) => JSON.parse(JSON.stringify(x));

// `tickets`: 'required' | 'optional' | undefined (no record). `unreadable` makes the settings read throw.
function mk({ tickets = 'required', budget = 10, unreadable = false } = {}) {
  const db = new Map([['BURN-1', emptyLedger('BURN-1', budget)], ['BURN-2', emptyLedger('BURN-2', budget)]]);
  const state = { settings: tickets ? { tickets } : null, writes: 0, comments: [], mirrored: [] };
  const store = sealedStore(db);
  const { load } = store;
  const save = async (l) => { state.writes += 1; await store.save(l); };
  const deps = {
    db, state, load, save,
    transact: createTransact({ load, save, afterSave: async (l) => { state.mirrored.push(JSON.stringify(summary(l))); } }),
    listLedgers: async () => [...db.values()].map(copy),
    getSettings: async () => { if (unreadable) throw new Error('kvs down'); return normalizeSettings(state.settings); },
    setSettings: async (record) => { state.settings = record; },
    jira: {
      canBrowse: async () => true, canEdit: async () => true, canAdmin: async () => true, canSiteAdmin: async () => true,
      bulkFetch: async (keys) => keys.map((key) => ({ key, summary: 't', status: 'To Do' })),
      comment: async (k, text) => { state.comments.push(text); return true; },
    },
    connect: { webTriggerUrl: async () => null, appId: () => undefined },
  };
  return deps;
}
const ledger = (deps, k = 'BURN-1') => deps.db.get(k);
const act = (deps, name, args = {}) => runAction(name, { issueKey: 'BURN-1', ...args }, deps, { principal: { accountId: AGENT } });
const reserveT = async (deps, amountUsd = 1, args = {}) => { const out = await act(deps, 'reserve_budget', { amountUsd, ...args }); assert.equal(out.ok, true, out.reason); return out; };
const request = (body, headers = {}, userPath = '') => ({ method: 'POST', body: JSON.stringify(body), userPath, queryParameters: {}, headers: Object.fromEntries(Object.entries({ 'x-burnrate-secret': SECRET, ...headers }).map(([k, v]) => [k, [v]])) });
const attr = (key, v) => ({ key, value: typeof v === 'number' ? { doubleValue: v } : { stringValue: v } });
let n = 0;
const rec = (session, cost, id = `r${++n}`) => ({ body: { stringValue: 'claude_code.api_request' }, attributes: [attr('session.id', session), attr('request_id', id), attr('cost_usd', cost), attr('input_tokens', 10)] });
const otlp = (records, issue = 'BURN-1') => ({ resourceLogs: [{ resource: { attributes: [attr('burnrate.issue', issue)] }, scopeLogs: [{ logRecords: records }] }] });
async function ingest(deps, records, { ticket, actor = AGENT, issue } = {}) {
  const headers = { ...(ticket === undefined ? {} : { 'X-Burnrate-Ticket': ticket }), ...(actor ? { 'x-burnrate-actor': actor } : {}) };
  const res = await handleIngest(request(otlp(records, issue), headers), deps, SECRET);
  return { status: res.statusCode, ...JSON.parse(res.body) };
}
async function redeem(deps, body) {
  const res = await handleMcpRequest(request({ issueKey: 'BURN-1', actor: AGENT, ...body }, {}, '/burnrate/ticket'), deps, SECRET);
  return { status: res.statusCode, ...JSON.parse(res.body) };
}
async function tool(deps, name, args) {
  const res = await handleMcpRequest(request({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { issueKey: 'BURN-1', ...args } } }), deps, SECRET);
  return JSON.parse(res.body).result.structuredContent;
}
const money = (deps) => { const l = ledger(deps); return [l.spentUsd, summary(l).heldUsd]; };

test('happy path: reserve, redeem, report; the session is charged to its reservation', async () => {
  const deps = mk();
  const r = await reserveT(deps, 1);
  assert.match(r.ticket, /^brt\.BURN-1\.res-1\./);
  assert.ok(r.expiresAt);
  assert.equal(r.ticketsRequired, true);
  assert.equal(r.openReservations[0].ticket, true);
  const bound = await redeem(deps, { ticket: r.ticket, sessionId: 'sess-a', actor: AGENT });
  assert.deepEqual([bound.status, bound.ok, bound.reservationId, bound.already], [200, true, 'res-1', false]);
  const out = await ingest(deps, [rec('sess-a', 0.4)]);
  assert.deepEqual([out.status, out.results[0].deltaUsd, out.results[0].heldUsd, out.results[0].refused], [200, 0.4, 0, []]);
  assert.deepEqual(money(deps), [0.4, 0]);
  assert.equal(ledger(deps).reservations[0].remainingUsd, 0.6);
  // The header alone binds too.
  const other = await reserveT(deps, 1);
  const viaHeader = await ingest(deps, [rec('sess-b', 0.2)], { ticket: other.ticket, actor: AGENT });
  assert.deepEqual([viaHeader.status, viaHeader.results[0].deltaUsd], [200, 0.2]);
  assert.equal((await ingest(deps, [rec('sess-b', 0.1)], { ticket: other.ticket })).status, 200, 'a bound session may keep sending it');
});

// Each bad ticket: the code, 403, nothing spent, money held, the reservation untouched.
const BAD = {
  TICKET_FORGED: async (deps, t) => `${t.slice(0, -43)}${'A'.repeat(43)}`,
  'TICKET_FORGED (altered id)': async (deps, t) => t.replace('.res-1.', '.res-7.'),
  'TICKET_FORGED (altered amount)': async (deps, t) => { ledger(deps).reservations[0].amountUsd = 100; return t; },
  'TICKET_FORGED (altered owner)': async (deps, t) => { ledger(deps).reservations[0].who = 'acct-x'; return t; },
  'TICKET_FORGED (altered expiry)': async (deps, t) => { ledger(deps).reservations[0].expiresAt = '2999-01-01T00:00:00.000Z'; return t; },
  TICKET_WRONG_ISSUE: async (deps, t) => t.replace('BURN-1', 'BURN-2'),
  TICKET_EXPIRED: async (deps, t) => { ledger(deps).reservations[0].at = '2000-01-01T00:00:00.000Z'; return t; },
  TICKET_CLOSED: async (deps, t) => { await act(deps, 'release_budget', { reservationId: 'res-1' }); return t; },
  TICKET_REUSED: async (deps, t) => { assert.equal((await redeem(deps, { ticket: t, sessionId: 'first' })).ok, true); return t; },
  TICKET_NO_SESSION: async (deps, t) => t,
  TICKET_WRONG_ACTOR: async (deps, t) => t,
  TICKET_NO_ACTOR: async (deps, t) => t,
};
for (const [name, spoil] of Object.entries(BAD)) {
  const code = name.split(' ')[0];
  test(`bad ticket ${name}: 403 from both webtriggers, cost held, reservation untouched`, async () => {
    for (const tickets of ['required', 'optional']) {
      const deps = mk({ tickets });
      const ticket = await spoil(deps, (await reserveT(deps, 1)).ticket);
      const session = code === 'TICKET_NO_SESSION' ? 'unknown' : 'thief';
      const actor = { TICKET_WRONG_ACTOR: 'acct-x', TICKET_NO_ACTOR: '' }[code] ?? AGENT;
      const before = copy(ledger(deps).reservations[0]);
      const direct = await redeem(deps, { ticket, sessionId: session, actor });
      assert.deepEqual([direct.status, direct.ok, direct.code, Boolean(direct.nextAction)], [403, false, code, true], `${name} ${tickets}`);
      const out = await ingest(deps, [rec(session, 0.25)], { ticket, actor });
      assert.deepEqual([out.status, out.code, out.results[0].refused, out.results[0].heldUsd], [403, code, [{ code, usd: 0.25 }], 0.25], `${name} ${tickets}`);
      assert.deepEqual(money(deps), [0, 0.25], name);
      const after = ledger(deps).reservations[0];
      assert.deepEqual([after.usedUsd, after.remainingUsd, after.session, after.reportedAt], [before.usedUsd, after.status === 'expired' ? 0 : before.remainingUsd, before.session, before.reportedAt], name);
    }
  });
}

test('over amount: split exactly; partly accepted is 200, wholly held afterwards is 403', async () => {
  const deps = mk();
  const { ticket } = await reserveT(deps, 0.5);
  const out = await ingest(deps, [rec('a', 0.7)], { ticket });
  assert.deepEqual([out.status, out.results[0].deltaUsd, out.results[0].refused], [200, 0.5, [{ code: 'TICKET_OVER_AMOUNT', usd: 0.2 }]]);
  assert.deepEqual(money(deps), [0.5, 0.2]);
  const more = await ingest(deps, [rec('a', 0.1)]);
  assert.deepEqual([more.status, more.code], [403, 'TICKET_OVER_AMOUNT']);
  assert.deepEqual(money(deps), [0.5, 0.3]);
});

test('missing ticket: required holds it with 403; a retry counts once and is not refused again', async () => {
  const deps = mk();
  await reserveT(deps, 1);
  const first = await ingest(deps, [rec('a', 0.3, 'same')]);
  assert.deepEqual([first.status, first.code], [403, 'TICKET_MISSING']);
  const retry = await ingest(deps, [rec('a', 0.3, 'same')]);
  assert.deepEqual([retry.status, retry.results[0].duplicates, retry.results[0].heldUsd], [200, 1, 0]);
  assert.deepEqual(money(deps), [0, 0.3]);
  assert.equal(ledger(deps).reservations[0].remainingUsd, 1);
});

test('a second session in one payload, or later, cannot use the ticket', async () => {
  const deps = mk({ tickets: 'optional' });
  const { ticket } = await reserveT(deps, 1);
  const out = await ingest(deps, [rec('a', 0.2), rec('b', 0.3)], { ticket });
  assert.deepEqual([out.status, out.results[0].deltaUsd, out.results[0].refused], [200, 0.2, [{ code: 'TICKET_REUSED', usd: 0.3 }]]);
  const later = await ingest(deps, [rec('c', 0.1)], { ticket });
  assert.deepEqual([later.status, later.code], [403, 'TICKET_REUSED']);
  assert.deepEqual(money(deps), [0.2, 0.4]);
  assert.equal(ledger(deps).reservations[0].usedUsd, 0.2);
});

test('cost that arrived before the ticket is adopted when it is redeemed', async () => {
  const deps = mk();
  const { ticket } = await reserveT(deps, 1);
  assert.equal((await ingest(deps, [rec('a', 0.3)])).status, 403);
  assert.equal((await redeem(deps, { ticket, sessionId: 'a' })).remainingUsd, 0.7);
  assert.deepEqual(money(deps), [0.3, 0]);
  assert.equal(ledger(deps).events.filter((e) => e.adopted).length, 1);
});

test('two sessions on two reservations never consume each other', async () => {
  const deps = mk();
  const a = await reserveT(deps, 1);
  const b = await reserveT(deps, 2);
  await ingest(deps, [rec('a', 1.5)], { ticket: a.ticket });
  await ingest(deps, [rec('b', 0.25)], { ticket: b.ticket });
  assert.deepEqual(ledger(deps).reservations.map((r) => r.usedUsd), [1, 0.25]);
  assert.deepEqual(money(deps), [1.25, 0.5]);
});

test('grace after release, refusal once it has passed', async () => {
  const deps = mk();
  const { ticket } = await reserveT(deps, 1);
  await ingest(deps, [rec('a', 0.2)], { ticket });
  await act(deps, 'release_budget', { reservationId: 'res-1' });
  assert.equal((await ingest(deps, [rec('a', 0.3)])).status, 200);
  ledger(deps).reservations[0].closedAt = new Date(Date.now() - 11 * 60 * 1000).toISOString();
  const late = await ingest(deps, [rec('a', 0.1)]);
  assert.deepEqual([late.status, late.code], [403, 'TICKET_OVER_AMOUNT']);
  assert.deepEqual(money(deps), [0.5, 0.1]);
});

test('optional mode with no ticket is the old behaviour', async () => {
  for (const tickets of ['optional', null]) {
    const deps = mk({ tickets });
    await reserveT(deps, 1);
    const out = await ingest(deps, [rec('a', 0.4)]);
    assert.deepEqual([out.status, out.results[0].deltaUsd, out.results[0].refused], [200, 0.4, []]);
    assert.equal(ledger(deps).reservations[0].remainingUsd, 0.6);
    assert.equal((await ingest(deps, [rec('a', 0.1)], { ticket: '' })).status, 200, 'an empty header is no ticket');
  }
});

test('the site secret alone cannot add spend in required mode', async () => {
  const deps = mk();
  await reserveT(deps, 1);
  await tool(deps, 'reserve_budget', { amountUsd: 1 });
  for (const extra of [{}, { ticket: 'x' }, { ticket: `brt.BURN-1.res-1.${'B'.repeat(43)}` }, { actor: AGENT }]) {
    assert.equal((await ingest(deps, [rec('a', 0.2)], extra)).status, 403);
  }
  assert.equal(ledger(deps).spentUsd, 0);
  assert.deepEqual(ledger(deps).reservations.map((r) => r.usedUsd), [0]);
});

test('settings unreadable: ingest answers 503 and writes nothing', async () => {
  const deps = mk({ unreadable: true });
  const res = await handleIngest(request(otlp([rec('a', 0.4)])), deps, SECRET);
  assert.equal(res.statusCode, 503);
  assert.equal(deps.state.writes, 0);
  assert.ok(!('ticketsRequired' in await tool(deps, 'get_budget')));
});

test('get_budget, spend_report and reserve_budget say whether tickets are required', async () => {
  for (const tickets of ['required', 'optional']) {
    const deps = mk({ tickets });
    for (const [name, args] of [['get_budget', {}], ['spend_report', {}], ['reserve_budget', { amountUsd: 1 }]]) {
      assert.equal((await act(deps, name, args)).ticketsRequired, tickets === 'required', name);
    }
    assert.equal((await tool(deps, 'get_budget')).ticketsRequired, tickets === 'required');
    delete deps.getSettings;
    assert.ok(!('ticketsRequired' in await tool(deps, 'get_budget')));
  }
});

test('the backup MCP path cannot reserve where tickets are required, and is told where to go', async () => {
  const deps = mk();
  const out = await tool(deps, 'reserve_budget', { amountUsd: 1, via: 'atlassian' });
  assert.deepEqual([out.ok, out.code, out.nextAction, 'ticket' in out], [false, 'ATLASSIAN_MCP_REQUIRED', 'use_atlassian_mcp', false]);
  assert.equal(ledger(deps).reservations.length, 0);
  assert.equal((await act(deps, 'reserve_budget', { amountUsd: 1 })).ok, true, 'rovo:mcp still reserves');
});

test('the backup MCP path gets no ticket, whatever the arguments say', async () => {
  const deps = mk({ tickets: 'optional' });
  const out = await tool(deps, 'reserve_budget', { amountUsd: 1, via: 'atlassian' });
  assert.deepEqual([out.ok, 'ticket' in out, 'expiresAt' in out], [true, false, false]);
  assert.equal(ledger(deps).reservations[0].ticketHash, undefined);
  const again = await tool(deps, 'reserve_budget', { amountUsd: 1, idempotencyKey: 'k' });
  const retry = await tool(deps, 'reserve_budget', { amountUsd: 1, idempotencyKey: 'k' });
  assert.deepEqual([retry.reservationId, retry.deduped, 'ticket' in retry], [again.reservationId, true, false]);
  assert.equal(ledger(deps).reservations.length, 2);
});

test('idempotent reserve: one reservation, money held once, the fresh ticket replaces the old one', async () => {
  const deps = mk({ budget: 1 });
  const first = await reserveT(deps, 1, { idempotencyKey: ' job-1 ' });
  const events = ledger(deps).events.length;
  const retry = await reserveT(deps, 1, { idempotencyKey: 'job-1' }); // the whole budget is taken, a retry still answers
  assert.deepEqual([retry.reservationId, retry.deduped, retry.reservedUsd], [first.reservationId, true, 1]);
  assert.equal(ledger(deps).events.length, events);
  assert.equal(ledger(deps).reservations.length, 1);
  assert.notEqual(retry.ticket, first.ticket);
  assert.equal((await redeem(deps, { ticket: first.ticket, sessionId: 'a' })).code, 'TICKET_FORGED');
  assert.equal((await redeem(deps, { ticket: retry.ticket, sessionId: 'a' })).ok, true);
  const bound = await reserveT(deps, 1, { idempotencyKey: 'job-1' });
  assert.deepEqual([bound.ticketRedeemed, 'ticket' in bound], [true, false]);
});

test('idempotent reserve under two concurrent calls', async () => {
  const deps = mk({ budget: 1 });
  const [a, b] = await Promise.all([reserveT(deps, 1, { idempotencyKey: 'k' }), reserveT(deps, 1, { idempotencyKey: 'k' })]);
  assert.equal(a.reservationId, b.reservationId);
  assert.equal(ledger(deps).reservations.length, 1);
  assert.equal(summary(ledger(deps)).reservedUsd, 1);
  assert.equal([a, b].filter((x) => x.deduped).length, 1);
});

test('idempotency conflicts, closed keys, another owner, and the key itself', async () => {
  const deps = mk();
  await reserveT(deps, 1, { idempotencyKey: 'k' });
  const conflict = await act(deps, 'reserve_budget', { amountUsd: 2, idempotencyKey: 'k' });
  assert.deepEqual([conflict.ok, conflict.code], [false, 'IDEMPOTENCY_CONFLICT']);
  const other = await runAction('reserve_budget', { issueKey: 'BURN-1', amountUsd: 2, idempotencyKey: 'k' }, deps, { principal: { accountId: 'acct-other' } });
  assert.deepEqual([other.ok, other.reservationId], [true, 'res-2']);
  await act(deps, 'release_budget', { reservationId: 'res-1' });
  const used = await act(deps, 'reserve_budget', { amountUsd: 1, idempotencyKey: 'k' });
  assert.deepEqual([used.code, /use a new key/.test(used.reason)], ['IDEMPOTENCY_KEY_USED', true]);
  assert.equal((await act(deps, 'reserve_budget', { amountUsd: 0, idempotencyKey: 'k' })).code, 'INVALID_AMOUNT');
  assert.equal((await act(deps, 'reserve_budget', { amountUsd: 1, idempotencyKey: 'x'.repeat(129) })).code, 'INVALID_IDEMPOTENCY_KEY');
  assert.equal((await reserveT(deps, 1, { idempotencyKey: '  ' })).deduped, undefined);
  assert.ok(!JSON.stringify(ledger(deps)).includes('"idemKey":"k"'), 'only a hash of the key is stored');
});

test('the tool and the manifest action both declare idempotencyKey as optional', () => {
  const t = TOOLS.find((x) => x.name === 'reserve_budget');
  assert.equal(t.inputSchema.properties.idempotencyKey.maxLength, 128);
  assert.deepEqual(t.inputSchema.required, ['issueKey', 'amountUsd']);
  assert.equal(t.annotations.idempotentHint, false);
  const manifest = fs.readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(manifest, /idempotencyKey:\n {10}title: Idempotency key\n {10}type: string\n {10}required: false/);
});

test('the ticket and its hash never appear in any output but the reserve reply', async () => {
  const deps = mk({ budget: 0.5 });
  const logged = [];
  const original = console.log;
  console.log = (...a) => logged.push(a.join(' '));
  try {
    const { ticket } = await reserveT(deps, 0.5, { idempotencyKey: 'k' });
    const secrets = [ticket, ticket.split('.')[3]];
    const outputs = [
      await redeem(deps, { ticket, sessionId: 'raw-session-id' }),
      await ingest(deps, [rec('raw-session-id', 0.6)], { ticket }),
      await ingest(deps, [rec('other', 0.1)], { ticket }),
      await act(deps, 'spend_report'),
      await tool(deps, 'get_budget'),
      await tool(deps, 'spend_report'),
      await act(deps, 'request_increase', { amountUsd: 1 }),
      await getLedger({ context: { accountId: AGENT, extension: { issue: { key: 'BURN-1' } } } }, deps),
      await getDashboard({ context: { accountId: AGENT } }, deps),
      await validate({ issue: { key: 'BURN-1' } }, deps),
      exportCsv([ledger(deps)]),
      deps.state.comments, deps.state.mirrored,
    ];
    secrets.push(ledger(deps).reservations[0].ticketHash);
    const all = JSON.stringify([outputs, logged, ledger(deps).events]);
    for (const s of secrets) assert.ok(!all.includes(s), 'ticket material leaked');
    assert.ok(deps.state.comments.length > 0 && deps.state.mirrored.length > 0);
    assert.ok(!JSON.stringify([summary(ledger(deps)), outputs.slice(3)]).includes('raw-session-id'));
  } finally { console.log = original; }
});

test('held money is said plainly by Done and the over-budget comment', async () => {
  const deps = mk({ budget: 1 });
  await ingest(deps, [rec('a', 1.25)]);
  const v = await validate({ issue: { key: 'BURN-1' } }, deps);
  assert.equal(v.result, false);
  // Over only because of held money, so Done asks for a confirmation rather than a budget increase.
  assert.match(v.errorMessage, /^An agent reported \$1\.25 here without a valid ticket\. A person must confirm\./);
  assert.match(deps.state.comments[0], /spent \$0\.00 of \$1\.00, and another \$1\.25 was reported without a valid ticket/);
  assert.match(deps.state.comments[0], /A person can confirm the spend/);
});

// --- settings -----------------------------------------------------------------
const admin = (payload) => ({ payload, context: { accountId: 'acct-admin' } });
const store = ({ rows = {}, broken = false } = {}) => ({
  list: async () => { if (broken) throw new Error('down'); return Object.entries(rows).map(([projectKey, record]) => ({ projectKey, record })); },
  get: async (k) => rows[k] ?? null, reveal: async () => null, put: async (k, v, r) => { rows[k] = r; }, remove: async (k) => { delete rows[k]; },
});

test('a new install starts strict; an existing one, or one that cannot be read, is left alone', async () => {
  const fresh = mk({ tickets: null });
  fresh.secretStore = store();
  assert.equal((await rotateInstallSecret(admin({ projectKey: 'BURN' }), fresh)).ok, true);
  assert.deepEqual([fresh.state.settings.tickets, fresh.state.settings.maxPointUsd, fresh.state.settings.doneProof, fresh.state.settings.updatedBy], ['required', 10000, 'agent-touched', 'acct-admin']);
  assert.deepEqual([...accountsIn(fresh.state.settings).keys()], ['acct-admin']);
  for (const opts of [{ rows: { BURN: { hash: 'a'.repeat(64) } } }, { rows: { OTHER: { hash: 'a'.repeat(64) } } }, { broken: true }]) {
    const deps = mk({ tickets: null });
    deps.secretStore = store(opts);
    assert.equal((await rotateInstallSecret(admin({ projectKey: 'BURN' }), deps)).ok, true);
    assert.equal(deps.state.settings, null, JSON.stringify(opts));
  }
  const chosen = mk({ tickets: 'optional' });
  chosen.secretStore = store();
  await rotateInstallSecret(admin({ projectKey: 'BURN' }), chosen);
  assert.deepEqual(chosen.state.settings, { tickets: 'optional' });
  const unreadable = mk({ tickets: null, unreadable: true });
  unreadable.secretStore = store();
  await rotateInstallSecret(admin({ projectKey: 'BURN' }), unreadable);
  assert.equal(unreadable.state.settings, null);
});

test('site settings resolvers: verified site admin only, strict input, shown in payloads', async () => {
  const deps = mk({ tickets: null });
  assert.ok(resolverFns.getSiteSettings && resolverFns.setSiteSettings);
  assert.equal((await setSiteSettings({ payload: { tickets: 'required' }, context: {} }, deps)).ok, false);
  const no = mk();
  no.jira.canSiteAdmin = async () => false;
  assert.equal((await setSiteSettings(admin({ tickets: 'optional' }), no)).ok, false);
  assert.equal((await getSiteSettings(admin(), no)).ok, false);
  for (const bad of [undefined, {}, { tickets: 'yes' }, { doneOnError: 'allow' }, { doneOnError: 'block' }, { maxPointUsd: 5 }, { maxPointUsd: '10000' }, { maxPointUsd: 1e15 }, { doneProof: 'never' }, { tickets: 'required', updatedBy: 'x' }, ['required']]) {
    assert.equal((await setSiteSettings(admin(bad), deps)).ok, false, JSON.stringify(bad));
  }
  assert.equal(deps.state.settings, null);
  const set = await setSiteSettings(admin({ tickets: 'required' }), deps);
  assert.deepEqual([set.ok, set.settings], [true, { ticketsRequired: true, doneProof: 'agent-touched', spendProof: 'reported', selfConfirm: 'refuse', maxPointUsd: 10000, explicit: true }]);
  await setSiteSettings(admin({ maxPointUsd: 100, doneProof: 'every-issue', selfConfirm: 'allow' }), deps);
  assert.deepEqual([deps.state.settings.tickets, deps.state.settings.maxPointUsd, deps.state.settings.doneProof, deps.state.settings.selfConfirm, deps.state.settings.updatedBy], ['required', 100, 'every-issue', 'allow', 'acct-admin']);
  assert.equal((await getSiteSettings(admin(), deps)).settings.maxPointUsd, 100);
  const info = await getConnectInfo(admin(), deps);
  assert.deepEqual([info.accountId, info.settings.ticketsRequired], ['acct-admin', true]);
  const dash = await getDashboard(admin(), deps);
  assert.deepEqual([dash.settings.ticketsRequired, 'secret' in dash], [true, true]);
  const unreadable = mk({ unreadable: true });
  assert.equal((await getSiteSettings(admin(), unreadable)).ok, false);
  assert.equal((await setSiteSettings(admin({ tickets: 'optional' }), unreadable)).ok, false);
  assert.equal((await getConnectInfo(admin(), unreadable)).settings, null);
});

test('index.js wires the settings into every handler and the privacy records', () => {
  const src = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(src, /getSettings: async \(\) => normalizeSettings\(await read\(SETTINGS_KEY\)\)/);
  assert.match(src, /setSettings: \(record\) => kvs\.set\(SETTINGS_KEY, record\)/);
  assert.match(src, /key: SETTINGS_KEY, value: settings/);
});
