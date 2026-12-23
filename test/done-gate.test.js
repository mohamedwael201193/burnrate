// The Done gate: project cap, unreported and held spend, a person's confirmation, and what happens when Burnrate
// cannot check. Through the real resolvers, webtriggers and write queue over an in-memory store.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { emptyLedger, normalizeLedger, reserve, simulateCap, summary, SAMPLE_AGENT, MAX_RESERVATIONS } from '../src/budget.js';
import { handleIngest, handleMcpRequest } from '../src/ingest.js';
import { confirmSpend, doneDecision, getLedger, resolverFns, runAction, seedSampleData, setSiteSettings, trySampleRefusal, validate } from '../src/resolvers.js';
import { accountsIn, eraseAccounts } from '../src/privacy.js';
import { normalizeSettings } from '../src/settings.js';
import { createTransact, LockTimeoutError } from '../src/transact.js';
import { createMirror } from '../static/mirror/src/backend.js';
import { resign, sealedStore } from './helpers/sealed.js';

const SECRET = 'br1.BURN.done-gate----------------------------------';
const AGENT = 'acct-agent';
const HUMAN = 'acct-human';
const copy = (x) => JSON.parse(JSON.stringify(x));
const UNREPORTED = 'An agent reserved budget here, but no cost was reported. A person must confirm. A project admin opens the Burnrate panel on BURN-1 and chooses Confirm spend.';
const BLOCKED = 'Burnrate could not check the AI budget of BURN-1, so Done is refused. Try again in a moment. If it keeps happening, a Jira site admin can see Burnrate Setup.';

// fail: {load, lock, save, cap, settings} are switched on by a test to force that error.
function mk({ budget = 10, cap = null, doneOnError } = {}) {
  const db = new Map(['BURN-1', 'BURN-2'].map((k) => [k, emptyLedger(k, budget)]));
  const state = { settings: doneOnError ? { tickets: 'optional', doneOnError } : null, writes: 0, comments: [] };
  const fail = {};
  const store = sealedStore(db);
  const load = async (k) => { if (fail.load) throw new Error('kvs down'); return store.load(k); };
  const save = async (l) => { if (fail.save) throw new Error('write refused'); state.writes += 1; await store.save(l); };
  const queue = createTransact({ load, save });
  return {
    db, state, fail, load, save,
    transact: async (k, fn) => { if (fail.lock) throw new LockTimeoutError(k); return queue(k, fn); },
    listLedgers: async () => [...db.values()].map(copy),
    getProjectCap: async () => { if (fail.cap) throw new Error('cap store down'); return cap; },
    getSettings: async () => { if (fail.settings) throw new Error('kvs down'); return normalizeSettings(state.settings); },
    setSettings: async (record) => { state.settings = record; },
    jira: {
      canBrowse: async () => true, canEdit: async () => true, canAdmin: async () => true, canSiteAdmin: async () => true,
      comment: async (k, text) => { state.comments.push(text); return true; },
    },
  };
}
const ledger = (deps, k = 'BURN-1') => deps.db.get(k);
const done = (deps, k = 'BURN-1') => validate({ issue: { key: k } }, deps);
const panel = (payload, accountId = HUMAN, k = 'BURN-1') => ({ payload, context: { accountId, extension: { issue: { key: k } } } });
const confirm = (deps, payload = { amountUsd: 0 }, accountId = HUMAN, k = 'BURN-1') => confirmSpend(panel(payload, accountId, k), deps);
const UNTICKETED = /was reported here with no reservation ticket behind it\. A person must confirm\./;
const NO_RECEIPT = /^Burnrate has no spend receipt for /;
const act = (deps, name, args = {}, k = 'BURN-1') => runAction(name, { issueKey: k, ...args }, deps, { principal: { accountId: AGENT } });
const reserveT = async (deps, amountUsd = 1, k = 'BURN-1') => { const out = await act(deps, 'reserve_budget', { amountUsd }, k); assert.equal(out.ok, true, out.reason); return out; };
const request = (body, headers = {}, userPath = '') => ({ method: 'POST', body: JSON.stringify(body), userPath, queryParameters: {}, headers: Object.fromEntries(Object.entries({ 'x-burnrate-secret': SECRET, ...headers }).map(([k, v]) => [k, [v]])) });
const attr = (key, v) => ({ key, value: typeof v === 'number' ? { doubleValue: v } : { stringValue: v } });
let n = 0;
async function ingest(deps, session, cost, { issue = 'BURN-1', ticket } = {}) {
  const rec = { body: { stringValue: 'claude_code.api_request' }, attributes: [attr('session.id', session), attr('request_id', `g${++n}`), attr('cost_usd', cost)] };
  const body = { resourceLogs: [{ resource: { attributes: [attr('burnrate.issue', issue)] }, scopeLogs: [{ logRecords: [rec] }] }] };
  return handleIngest(request(body, ticket ? { 'x-burnrate-ticket': ticket } : {}), deps, SECRET);
}
const dry = (deps, k = 'BURN-1') => trySampleRefusal(panel({ issueKey: k, kind: 'done' }, HUMAN, k), deps);

test('project cap: two issues that each pass but together pass the cap are both refused; an untouched one closes, or on a strict site once a person says so', async () => {
  const deps = mk({ cap: 5 });
  await ingest(deps, 'a', 3);
  assert.equal((await confirm(deps)).ok, true);
  assert.deepEqual(await done(deps), { result: true });
  await ingest(deps, 'b', 3, { issue: 'BURN-2' });
  for (const k of ['BURN-1', 'BURN-2']) {
    const out = await done(deps, k);
    assert.equal(out.result, false);
    assert.equal(out.errorMessage, `Burnrate: project BURN has spent $6.00 of its $5.00 AI cap, so ${k} cannot move on. A project admin must raise the cap in the Burnrate dashboard.`);
    assert.equal((await dry(deps, k)).code, 'PROJECT_CAP');
  }
  assert.deepEqual(await done(deps, 'BURN-3'), { result: true });
  deps.state.settings = { tickets: 'optional', doneProof: 'every-issue' };
  assert.match((await done(deps, 'BURN-3')).errorMessage, NO_RECEIPT);
  assert.equal((await confirm(deps, { amountUsd: 0 }, HUMAN, 'BURN-3')).ok, true);
  assert.deepEqual(await done(deps, 'BURN-3'), { result: true });
  assert.equal(deps.state.comments.length, 0, 'no comment for a cap refusal');
});

test('project cap: any agent reservation counts as activity, even with its cost confirmed as nothing', async () => {
  const deps = mk({ cap: 5 });
  await ingest(deps, 'b', 6, { issue: 'BURN-2' });
  ledger(deps).reservations.push({ id: 'res-1', who: AGENT, amountUsd: 1, remainingUsd: 0, status: 'released', at: new Date().toISOString() });
  assert.match((await done(deps)).errorMessage, /project BURN has spent \$6\.00/);
});

test('telemetry never arrives: Done is refused with the exact message, and no comment is posted', async () => {
  const deps = mk();
  await reserveT(deps);
  assert.deepEqual(await done(deps), { result: false, errorMessage: UNREPORTED });
  assert.equal(deps.state.comments.length, 0);
  assert.deepEqual(summary(ledger(deps)).unreported.reservations.map((r) => [r.id, r.amountUsd, r.status]), [['res-1', 1, 'open']]);
});

test('a released or expired reservation with no cost still refuses; cost with no ticket clears that but needs a person', async () => {
  const released = mk();
  await reserveT(released);
  await act(released, 'release_budget', { reservationId: 'res-1' });
  assert.equal((await done(released)).errorMessage, UNREPORTED);
  const expired = mk();
  await reserveT(expired);
  ledger(expired).reservations[0].at = '2000-01-01T00:00:00.000Z';
  await resign(expired.db, 'BURN-1');
  assert.equal((await done(expired)).errorMessage, UNREPORTED);
  assert.equal(ledger(expired).reservations[0].status, 'expired');
  await ingest(released, 's', 0.1);
  // Released before the cost landed, so nothing open to consume; the report still stamps it.
  assert.match((await done(released)).errorMessage, UNTICKETED);
  assert.equal((await confirm(released)).ok, true);
  assert.deepEqual(await done(released), { result: true });
});

test('reservations from before this version and the in-app sample are not unreported work', async () => {
  const deps = mk();
  ledger(deps).reservations.push({ id: 'res-1', who: AGENT, amountUsd: 1, remainingUsd: 0, status: 'released', at: new Date().toISOString() });
  assert.match((await done(deps)).errorMessage, NO_RECEIPT);
  assert.equal(summary(ledger(deps)).unreported, null);
  assert.equal((await confirm(deps)).ok, true);
  assert.deepEqual(await done(deps), { result: true });
  ledger(deps).reservations.push({ id: 'res-2', who: SAMPLE_AGENT, amountUsd: 1, remainingUsd: 1, status: 'open', at: new Date().toISOString(), reportedAt: null });
  await resign(deps.db, 'BURN-1');
  assert.deepEqual(await done(deps), { result: true });
  const sample = mk();
  sample.db.set('BURN-2', emptyLedger('BURN-2'));
  assert.equal((await seedSampleData(panel({ issueKeys: ['BURN-2'] }), sample)).ok, true);
  assert.equal(doneDecision(ledger(sample, 'BURN-2')).code, 'OVER_BUDGET');
  assert.equal(summary(ledger(sample, 'BURN-2')).unreported, null);
});

test('confirm: the amount is added, the reservation settled, Done passes and the name is recorded', async () => {
  const deps = mk();
  await reserveT(deps);
  const out = await confirm(deps, { amountUsd: 0.4, note: '  ran offline ' });
  assert.equal(out.ok, true, out.reason);
  assert.deepEqual([out.spentUsd, out.reservedUsd, out.unreported], [0.4, 0, null]);
  assert.deepEqual(await done(deps), { result: true });
  const l = ledger(deps);
  const [c] = l.confirmations;
  assert.deepEqual([c.id, c.by, c.amountUsd, c.heldUsd, c.reservations, c.note, c.sameAccount], ['conf-1', HUMAN, 0.4, 0, ['res-1'], 'ran offline', false]);
  assert.deepEqual([l.reservations[0].confirmedBy, l.reservations[0].status, l.reservations[0].closedAt === c.at], [HUMAN, 'released', true]);
  const event = l.events.find((e) => e.kind === 'confirm');
  assert.deepEqual([event.who, event.amountUsd, event.heldUsd], [HUMAN, 0.4, 0]);
  const mine = await getLedger(panel(undefined), deps);
  const theirs = await getLedger(panel(undefined, 'acct-else'), deps);
  assert.deepEqual([mine.lastConfirmation.byYou, theirs.lastConfirmation.byYou], [true, false]);
  assert.ok(!JSON.stringify(summary(l)).includes(HUMAN), 'the summary (issue property) names no account');
});

test('confirm: zero is allowed; the agent\'s own account and a mere editor are refused, unless single-user mode is on', async () => {
  const deps = mk();
  await reserveT(deps);
  const before = JSON.stringify(ledger(deps));
  assert.match((await confirm(deps, { amountUsd: 0 }, AGENT)).reason, /under your account, so another project admin must confirm/);
  assert.match((await getLedger(panel({}, AGENT), deps)).confirmBlock, /under your account/);
  assert.equal((await getLedger(panel({}, HUMAN), deps)).confirmBlock, null);
  deps.jira.canAdmin = async () => false;
  assert.match((await confirm(deps)).reason, /needs a project admin/);
  assert.match((await getLedger(panel({}, HUMAN), deps)).confirmBlock, /needs a project admin/);
  deps.state.settings = { tickets: 'optional', selfConfirm: 'allow' };
  assert.match((await confirm(deps, { amountUsd: 0 }, AGENT)).reason, /needs a project admin/, 'single-user mode is for admins only');
  assert.equal(JSON.stringify(ledger(deps)), before);
  deps.jira.canAdmin = async () => true;
  const out = await confirm(deps, { amountUsd: 0 }, AGENT);
  assert.deepEqual([out.ok, out.spentUsd, out.costReported, out.lastConfirmation.sameAccount], [true, 0, true, true]);
  assert.equal(ledger(deps).events.at(-1).sameAccount, true);
  assert.deepEqual(await done(deps), { result: true });
});

test('confirm is refused without Edit permission, without a verified account, and over every agent path', async () => {
  const deps = mk();
  await reserveT(deps);
  const before = JSON.stringify(ledger(deps));
  deps.jira.canEdit = async () => false;
  assert.equal((await confirm(deps)).ok, false);
  deps.jira.canEdit = async () => true;
  for (const who of [null, 'unknown', 'rovo-mcp-user']) assert.match((await confirm(deps, { amountUsd: 0 }, who)).reason, /verified/);
  for (const name of ['confirm_spend', 'confirmSpend', 'confirm-spend']) {
    assert.equal((await act(deps, name, { amountUsd: 0 })).ok, false);
    const res = await handleMcpRequest(request({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { issueKey: 'BURN-1', amountUsd: 0 } } }), deps, SECRET);
    assert.equal(JSON.parse(res.body).error.code, -32602);
  }
  for (const path of ['burnrate/confirm', 'burnrate/confirmSpend']) await handleMcpRequest(request({ issueKey: 'BURN-1', amountUsd: 0 }, {}, path), deps, SECRET);
  await handleIngest(request({ issueKey: 'BURN-1', amountUsd: 0 }, {}, 'burnrate/confirm'), deps, SECRET);
  assert.equal(JSON.stringify(ledger(deps)), before);
  assert.ok(resolverFns.confirmSpend);
  const manifest = fs.readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(manifest, /confirm-spend|confirmSpend/);
});

test('confirm refuses bad input, and refuses when nothing is waiting, writing nothing', async () => {
  const deps = mk();
  assert.equal((await confirm(deps)).ok, true);
  const { writes } = deps.state;
  assert.match((await confirm(deps)).reason, /nothing was changed/i);
  assert.equal(deps.state.writes, writes);
  await reserveT(deps);
  const before = JSON.stringify(ledger(deps));
  for (const amountUsd of [undefined, null, '', -1, 'x', Infinity, 10001, true]) assert.equal((await confirm(deps, { amountUsd })).ok, false, String(amountUsd));
  assert.equal((await confirm(deps, { amountUsd: 1, note: 'n'.repeat(301) })).ok, false);
  assert.equal((await confirm(deps, { amountUsd: 1, note: { a: 1 } })).ok, false);
  assert.equal(JSON.stringify(ledger(deps)), before);
});

test('confirm does not lift an over-budget refusal, and a later reservation needs its own report', async () => {
  const deps = mk({ budget: 2 });
  await reserveT(deps);
  assert.equal((await confirm(deps, { amountUsd: 3 })).ok, true);
  assert.match((await done(deps)).errorMessage, /has spent \$3\.00 of its \$2\.00 AI budget/);
  const two = mk();
  await reserveT(two);
  await confirm(two);
  await reserveT(two);
  assert.equal((await done(two)).errorMessage, UNREPORTED);
  await confirm(two);
  assert.deepEqual(ledger(two).confirmations.map((c) => c.reservations), [['res-1'], ['res-2']]);
  assert.deepEqual(await done(two), { result: true });
});

test('held money refuses Done; confirming clears it and a later ticket does not count it twice', async () => {
  const deps = mk();
  deps.state.settings = { tickets: 'required' };
  await ingest(deps, 'lost', 1.5);
  const message = 'An agent reported $1.50 here without a valid ticket. A person must confirm. A project admin opens the Burnrate panel on BURN-1 and chooses Confirm spend.';
  assert.deepEqual(await done(deps), { result: false, errorMessage: message });
  assert.equal(doneDecision(ledger(deps)).code, 'HELD_SPEND');
  const out = await confirm(deps, { amountUsd: 1.5 });
  assert.deepEqual([out.ok, out.spentUsd, out.heldUsd, out.confirmation.heldUsd], [true, 1.5, 0, 1.5]);
  assert.deepEqual(await done(deps), { result: true });
  const r = await reserveT(deps);
  await ingest(deps, 'lost', 0.2, { ticket: r.ticket });
  assert.equal(ledger(deps).spentUsd, 1.7);
});

test('over only because of held money answers HELD_SPEND, and the comment says a person can confirm', async () => {
  const deps = mk({ budget: 1 });
  deps.state.settings = { tickets: 'required' };
  await ingest(deps, 'x', 2);
  const out = await done(deps);
  assert.match(out.errorMessage, /^An agent reported \$2\.00 here without a valid ticket\./);
  assert.match(deps.state.comments.at(-1), /A person can confirm the spend: open the Burnrate panel on BURN-1 and choose Confirm spend\./);
  // Really over budget is still the budget message.
  const over = mk({ budget: 1 });
  await ingest(over, 'y', 2);
  assert.equal(doneDecision(ledger(over)).code, 'OVER_BUDGET');
  await done(over);
  assert.doesNotMatch(over.state.comments.at(-1), /can confirm/);
});

test(`one confirmation unlocks an issue with ${MAX_RESERVATIONS} unreported reservations`, async () => {
  const deps = mk({ budget: 1000 });
  const l = ledger(deps);
  for (let i = 0; i < MAX_RESERVATIONS; i++) assert.equal(reserve(l, 1, AGENT, { via: 'atlassian' }).ok, true);
  l.reservations.forEach((r) => { r.status = 'released'; r.remainingUsd = 0; });
  const full = reserve(l, 1, AGENT, { via: 'atlassian' });
  assert.equal(full.code, 'TOO_MANY_RESERVATIONS');
  assert.match(full.reason, /Confirm spend/);
  assert.equal((await confirm(deps)).ok, true);
  assert.equal(reserve(ledger(deps), 1, AGENT, { via: 'atlassian' }).ok, true);
  assert.equal(ledger(deps).reservations.length, MAX_RESERVATIONS);
});

const FORCED = {
  'the ledger cannot be loaded': (deps) => { deps.fail.load = true; },
  'the lock times out': (deps) => { deps.fail.lock = true; },
  'the project cap cannot be read': (deps) => { deps.fail.cap = true; },
};
for (const [name, force] of Object.entries(FORCED)) {
  test(`${name}: refused by default, let through only when the site says so`, async () => {
    for (const [mode, expected] of [[undefined, false], ['allow', true], ['block', false]]) {
      const deps = mk({ cap: 100, doneOnError: mode });
      assert.equal((await confirm(deps)).ok, true); // proven, so only the outage can refuse
      force(deps);
      const out = await done(deps);
      assert.equal(out.result, expected, String(mode));
      if (!expected) assert.equal(out.errorMessage, BLOCKED);
    }
  });
}

test('an unreadable cap still records that the gate ran', async () => {
  const deps = mk({ cap: 100, doneOnError: 'block' });
  deps.fail.cap = true;
  await done(deps);
  assert.ok(ledger(deps).gateSeenAt);
});

test('a ledger already read and refused stays refused in both modes', async () => {
  for (const mode of ['allow', 'block']) {
    for (const broken of ['save', 'cap']) {
      const deps = mk({ cap: 100, doneOnError: mode });
      await reserveT(deps);
      deps.fail[broken] = true;
      assert.deepEqual(await done(deps), { result: false, errorMessage: UNREPORTED }, `${mode} ${broken}`);
    }
  }
});

test('unreadable settings: the last value this instance read wins; never read means refuse', async () => {
  const seen = mk({ doneOnError: 'allow' });
  await done(seen);
  seen.fail.settings = true;
  seen.fail.load = true;
  assert.equal((await done(seen)).result, true);
  const never = mk({ doneOnError: 'allow' });
  never.fail.settings = true;
  never.fail.load = true;
  assert.equal((await done(never)).errorMessage, BLOCKED);
});

test('changing site settings needs a site admin', async () => {
  const deps = mk();
  deps.jira.canSiteAdmin = async () => false;
  assert.equal((await setSiteSettings(panel({ doneOnError: 'block' }), deps)).ok, false);
  assert.equal(deps.state.settings, null);
  deps.jira.canSiteAdmin = async () => true;
  assert.equal((await setSiteSettings(panel({ doneOnError: 'block' }), deps)).settings.doneOnError, 'block');
});

test('the dry run says what Jira is told, for every rule, and writes nothing', async () => {
  const cases = {
    pass: async () => { const d = mk(); await confirm(d); return d; },
    'no receipt': async () => { const d = mk(); d.state.settings = { tickets: 'optional', doneProof: 'every-issue' }; return d; },
    unticketed: async () => { const d = mk(); await ingest(d, 'a', 1); return d; },
    untouched: async () => { const d = mk(); d.db.clear(); return d; },
    over: async () => { const d = mk({ budget: 1 }); await ingest(d, 'a', 2); return d; },
    cap: async () => { const d = mk({ cap: 1 }); await ingest(d, 'a', 2); return d; },
    unreported: async () => { const d = mk(); await reserveT(d); return d; },
    held: async () => { const d = mk(); d.state.settings = { tickets: 'required' }; await ingest(d, 'a', 1); return d; },
    'cap unreadable, block': async () => { const d = mk({ cap: 9, doneOnError: 'block' }); d.fail.cap = true; return d; },
    'cap unreadable, allow': async () => { const d = mk({ cap: 9, doneOnError: 'allow' }); d.fail.cap = true; return d; },
  };
  for (const [name, make] of Object.entries(cases)) {
    const deps = await make();
    const writes = deps.state.writes;
    const tried = await dry(deps);
    assert.equal(deps.state.writes, writes, name);
    const real = await done(deps);
    assert.equal(tried.refused, !real.result, name);
    if (!real.result) assert.equal(tried.reason, real.errorMessage, name);
  }
});

test('privacy: a closed account is erased from the confirmation, the reservation and the event', async () => {
  const deps = mk();
  await reserveT(deps);
  await confirm(deps);
  const l = copy(ledger(deps));
  assert.ok(accountsIn(l).has(HUMAN));
  eraseAccounts(l, new Set([HUMAN]));
  assert.ok(!JSON.stringify(l).includes(HUMAN));
  assert.equal(l.reservations[0].confirmedBy, 'closed-account');
  assert.ok(accountsIn({ confirmedBy: 'acct-only' }).has('acct-only'));
});

test('a confirmed amount is not replayed as spend from before the record', () => {
  const events = [{ kind: 'spend', at: '2026-01-02T00:00:00Z', deltaUsd: 1 }, { kind: 'confirm', at: '2026-01-03T00:00:00Z', amountUsd: 4 }];
  assert.equal(simulateCap(events, 3, 5).earlierUsd, 0);
});

test('the new event kinds are printed in words', () => {
  const read = (p) => fs.readFileSync(new URL(`../static/${p}`, import.meta.url), 'utf8');
  for (const kind of ['ticket', 'held', 'confirm']) {
    assert.match(read('shared/lib.jsx'), new RegExp(`\\n  ${kind}: '[A-Z]`), kind);
    assert.match(read('shared/Glyphs.jsx'), new RegExp(`\\n  ${kind}: '`), kind);
    assert.match(read('dashboard/src/Activity.jsx'), new RegExp(`case '${kind}':`), kind);
  }
});

test('the demo mirror keeps site settings in memory, tickets required to start', async () => {
  const kept = new Map();
  const mirror = createMirror({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) });
  const invoke = async (name, payload) => JSON.parse(await mirror.invoke(name, JSON.stringify(payload ?? null)));
  await mirror.ready;
  assert.equal((await invoke('getSiteSettings')).settings.ticketsRequired, true);
  assert.equal((await invoke('setSiteSettings', { tickets: 'optional', doneOnError: 'block' })).ok, true);
  const { settings } = await invoke('getSiteSettings');
  assert.deepEqual([settings.ticketsRequired, settings.doneOnError], [false, 'block']);
});
