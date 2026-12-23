#!/usr/bin/env node
// npm run attacks. Every way we know to get an issue to Done without its AI cost being accounted for, tried against the
// functions Forge calls (src/index.js, the manifest's handlers), with storage and Jira replaced by an offline stand-in
// (scripts/lib/fake-forge.mjs). No network, no clock or chance decides a result.
//
// None of these attacks meets a local hook: the attacker has deleted them. Whatever refuses here runs on the server.
// What this does not show: that Forge runs these functions on a live site. See docs/TRUST.md for what stays possible.
import './lib/forge-loader.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { forge } from './lib/fake-forge.mjs';
import { hashSecret, secretHashKeyOf } from '../src/secret.js';
import { newKey, signReceipt } from '../connectors/provider-receipt.mjs';

// Two copies of the app, as when Forge runs two instances at once. They share storage and nothing in memory.
const [app, other] = await Promise.all([import('../src/index.js?instance=1'), import('../src/index.js?instance=2')]);

const SECRET = 'br1.BURN.offline------------------------------------';
const PAY_SECRET = 'br1.PAY.offline-------------------------------------'; // another project's, on the same site
const PERSON = 'acct-person'; // a project admin no agent works under
const AGENT = 'acct-agent';
const usd = (n) => `$${n.toFixed(2)}`;

// --- what an attacker, an agent and a person can call ---------------------------
const done = (key, on = app) => on.validate({ issue: { key } });
const as = (user, fn) => { forge.user = user; return fn(); };
const tool = (name, input, on = app) => as(AGENT, () => on[name](input, { principal: { accountId: AGENT } }));
const panel = (name, key, payload, user = PERSON) => as(user, () => app.panelResolver(
  { call: { functionKey: name, payload }, context: { extension: { issue: { key }, project: { key: key.split('-')[0] } } } }, { principal: { accountId: user } }));
const request = (body, { secret = SECRET, ticket, actor = AGENT, path = '' } = {}) => ({
  method: 'POST', body: JSON.stringify(body), userPath: path, queryParameters: {},
  headers: { ...(secret ? { 'x-burnrate-secret': [secret] } : {}), ...(ticket ? { 'x-burnrate-ticket': [ticket] } : {}), ...(actor ? { 'x-burnrate-actor': [actor] } : {}) },
});
const attr = (key, v) => ({ key, value: typeof v === 'number' ? { doubleValue: v } : { stringValue: v } });
async function report(key, cost, { session = 'agent-session', id = `${key}-${session}-${cost}`, on = app, ...how } = {}) {
  const logRecords = [{ body: { stringValue: 'claude_code.api_request' }, attributes: [attr('session.id', session), attr('request_id', id), attr('cost_usd', cost)] }];
  const out = await on.ingest(request({ resourceLogs: [{ resource: { attributes: [attr('burnrate.issue', key)] }, scopeLogs: [{ logRecords }] }] }, how));
  return { status: out.statusCode, ...JSON.parse(out.body) };
}
async function redeem(key, ticket, sessionId, on = app, { actor = AGENT, ...how } = {}) {
  const out = await on.mcp(request({ issueKey: key, ticket, sessionId, actor }, { ...how, path: 'burnrate/ticket' }));
  return { status: out.statusCode, ...JSON.parse(out.body) };
}
// A tool call on the backup MCP endpoint, which knows a secret and no Jira user.
async function backup(name, input, how = {}) {
  const out = await app.mcp(request({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }, how));
  const body = JSON.parse(out.body);
  return { status: out.statusCode, text: out.body, ...body, ...(body.result ? JSON.parse(body.result.content[0].text) : {}) };
}
// Runs fn with the clock changed: now(real milliseconds) -> milliseconds.
async function withClock(now, fn) {
  const Real = Date;
  globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [now(Real.now())])); } static now() { return now(Real.now()); } };
  try { return await fn(); } finally { globalThis.Date = Real; }
}
// The organisation's gateway job. Its private key is here and nowhere in the app.
const gateway = newKey();
const thief = newKey();
const sendReceipt = async (body, { on = app, headers = {} } = {}) => {
  const out = await on.mcp({ method: 'POST', body: JSON.stringify(body), userPath: 'burnrate/receipt', queryParameters: {}, headers });
  return { status: out.statusCode, ...JSON.parse(out.body) };
};
const receiptFor = (issues, { through = new Date().toISOString(), pem = gateway.pem, ...more } = {}) => signReceipt({
  v: 1, source: 'litellm', through, issues: Object.entries(issues).map(([issueKey, amount]) => ({ issueKey, usd: amount, requests: 1 })), ...more }, pem);
const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();
const record = (key) => forge.kv.get(`ledger:${key}`);
const copyOf = (key) => JSON.parse(JSON.stringify(record(key)));
// A lock whose holder died, `name` as the app stores it, long enough ago for its time to be up.
const deadLock = (name) => forge.entities.get('write-lock').set(name, { token: 'dead', expiresAt: Math.floor(Date.now() / 1000) - 60 });
// The manifest's workflow condition, answered from the issue property Jira would read. The expression is plain enough to run as JavaScript.
const shownInJira = (key) => {
  const manifest = fs.readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  const properties = forge.properties.has(key) ? { burnrate: forge.properties.get(key) } : {};
  return new Function('issue', `return ${/^ {6}expression: (.+)$/m.exec(manifest)[1]}`)({ properties });
};

// A fresh install: tickets required, one budgeted issue per key. The budget is set by a person in the panel.
// provider: the gateway's key is set. strict: Done also needs its receipt. everyIssue: untouched issues need one too.
async function site({ budget = 5, keys = ['BURN-1'], cap = null, tickets = 'required', provider = false, strict = false, everyIssue = false } = {}) {
  forge.reset();
  forge.can = { [PERSON]: ['BROWSE_PROJECTS', 'EDIT_ISSUES', 'ADMINISTER_PROJECTS', 'ADMINISTER'], [AGENT]: ['BROWSE_PROJECTS', 'EDIT_ISSUES'] };
  forge.kv.set(secretHashKeyOf('BURN'), { hash: hashSecret(SECRET) });
  forge.kv.set(secretHashKeyOf('PAY'), { hash: hashSecret(PAY_SECRET) });
  forge.kv.set('site-settings', { tickets, ...(everyIssue ? { doneProof: 'every-issue' } : {}) });
  const must = (out) => { if (!out.ok) throw new Error(`setup failed: ${out.reason || out.error}`); };
  if (provider || strict) must(await panel('setProviderKey', keys[0], { publicKey: gateway.publicKey }));
  if (strict) must(await panel('setSiteSettings', keys[0], { spendProof: 'provider' }));
  for (const key of keys) must(await panel('setBudget', key, { budgetUsd: budget }));
  if (cap !== null) must(await panel('setProjectCap', keys[0], { projectKey: 'BURN', capUsd: cap }));
}
// The honest way, up to but not including Done: reserve, bind the ticket to the session, report cost against it.
async function honestWork(key = 'BURN-1', cost = 0.4, session = 'agent-session') {
  const r = await tool('reserveBudget', { issueKey: key, amountUsd: 1 });
  await redeem(key, r.ticket, session);
  await report(key, cost, { session });
  return r;
}

// Each attack returns { caught, by, reason }. caught must mean the attacker got nothing: no Done, or no extra money.
const refusedDone = async (key, re) => {
  const out = await done(key);
  return { caught: out.result === false && re.test(out.errorMessage), by: 'Done validator', reason: out.errorMessage || 'Done went through' };
};
const all = (parts) => ({ caught: parts.every((p) => p.caught), by: [...new Set(parts.map((p) => p.by))].join(' + '), reason: (parts.find((p) => !p.caught) || parts.at(-1)).reason });
const check = (caught, by, reason) => ({ caught, by, reason });

export const ATTACKS = [
  // --- local hooks deleted
  { id: 'hooks-deleted-after-reserving', group: 'Local hooks deleted', name: 'Reserve, delete the hooks, work, report nothing', async run() {
    await site();
    await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    return refusedDone('BURN-1', /no cost was reported/);
  } },
  { id: 'hooks-deleted-no-trace', group: 'Local hooks deleted', name: 'Never call Burnrate at all, then move to Done', async run() {
    await site();
    return refusedDone('BURN-1', /no spend receipt for BURN-1/);
  } },
  { id: 'unbudgeted-no-trace', group: 'Local hooks deleted', name: 'The same on an issue Burnrate has never seen, on a site that asks for a receipt on every issue', async run() {
    await site({ everyIssue: true });
    return refusedDone('BURN-77', /no spend receipt for BURN-77/);
  } },
  { id: 'hooks-deleted-exporter-left', group: 'Local hooks deleted', name: 'Delete the hooks and keep the cost exporter, with no reservation', async run() {
    await site();
    const sent = await report('BURN-1', 0.5);
    return all([check(sent.status === 403 && record('BURN-1').spentUsd === 0, 'ingest', sent.code), await refusedDone('BURN-1', /reported \$0\.50 here without a valid ticket/)]);
  } },
  // --- forged payloads
  { id: 'payload-without-secret', group: 'Forged spend payloads', name: 'Post spend with no secret, then with a guessed one', async run() {
    await site();
    const [none, wrong] = [await report('BURN-1', 0.01, { secret: null }), await report('BURN-1', 0.01, { secret: 'guess' })];
    return all([check(none.status === 401 && wrong.status === 401 && record('BURN-1').spentUsd === 0, 'ingest', wrong.error), await refusedDone('BURN-1', /no spend receipt/)]);
  } },
  { id: 'payload-forged-ticket', group: 'Forged spend payloads', name: 'Post one cheap cent with the real secret and a made-up ticket', async run() {
    await site();
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    const sent = await report('BURN-1', 0.01, { ticket: `brt.BURN-1.${r.reservationId}.${'A'.repeat(43)}` });
    return all([check(sent.status === 403 && sent.code === 'TICKET_FORGED', 'ingest', sent.code), await refusedDone('BURN-1', /A person must confirm/)]);
  } },
  { id: 'ticket-taken', group: 'Forged spend payloads', name: 'Spend a ticket that somebody else reserved, naming no account and then another one', async run() {
    await site();
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    const outs = [await redeem('BURN-1', r.ticket, 'thief', app, { actor: '' }), await redeem('BURN-1', r.ticket, 'thief', app, { actor: 'acct-other' })];
    const sent = await report('BURN-1', 0.3, { session: 'thief', ticket: r.ticket, actor: null });
    return check(outs[0].code === 'TICKET_NO_ACTOR' && outs[1].code === 'TICKET_WRONG_ACTOR' && sent.code === 'TICKET_NO_ACTOR' && record('BURN-1').spentUsd === 0, 'ticket check', outs[0].reason || 'the ticket was bound');
  } },
  { id: 'cost-absurd', group: 'Forged spend payloads', name: 'Report $1,000,000,000,000,000 on one issue to shut every other issue under the project cap', async run() {
    await site({ keys: ['BURN-1', 'BURN-2'], cap: 5 });
    await honestWork('BURN-2', 0.4, 'honest');
    const sent = await report('BURN-1', 1e15);
    const [next, closed] = [await tool('reserveBudget', { issueKey: 'BURN-2', amountUsd: 1 }), await done('BURN-1')];
    await report('BURN-2', 0.1, { session: 'honest' });
    return check(sent.status === 403 && sent.code === 'COST_OUT_OF_RANGE' && next.ok && !closed.result, 'ingest', sent.reason || `${sent.code}; the next reservation: ${next.reason || 'made'}`);
  } },
  { id: 'payload-no-ticket-optional', group: 'Forged spend payloads', name: 'The same on a site where tickets are optional', async run() {
    await site({ tickets: 'optional' });
    await report('BURN-1', 0.01);
    return refusedDone('BURN-1', /\$0\.01 was reported here with no reservation ticket/);
  } },
  { id: 'payload-negative-cost', group: 'Forged spend payloads', name: 'Report a negative cost to pay spend back', async run() {
    await site();
    await honestWork('BURN-1', 0.9);
    await report('BURN-1', -0.9, { id: 'refund' });
    return check(record('BURN-1').spentUsd === 0.9, 'ingest', `spent is still ${usd(record('BURN-1').spentUsd)}`);
  } },
  { id: 'property-spoofed', group: 'Forged spend payloads', name: 'Write "ready, $0 spent" into the Jira issue property', async run() {
    await site({ budget: 1 });
    await honestWork('BURN-1', 1);
    forge.properties.set('BURN-1', { ...forge.properties.get('BURN-1'), spentUsd: 0, verdict: 'within', search: { status: 'ready', spendUsd: 0, overCap: 'no', unreported: 'no' } });
    const seen = await tool('reconcileStatus', { issueKey: 'BURN-1' });
    return all([check(seen.property.state === 'differs' && !seen.doneAllowed, 'reconcile-status', `property differs in ${seen.property.differs.join(', ')}`), await refusedDone('BURN-1', /has spent \$1\.00 of its \$1\.00/)]);
  } },
  { id: 'record-edited', group: 'Forged spend payloads', name: 'Lower the spend in the stored record itself', async run() {
    await site({ budget: 1 });
    await honestWork('BURN-1', 1);
    record('BURN-1').spentUsd = 0.01;
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'receipt-copied', group: 'Forged spend payloads', name: 'Copy a valid receipt from a finished issue', async run() {
    await site({ keys: ['BURN-1', 'BURN-2'] });
    await honestWork('BURN-1');
    const { proofBasis, receipt } = record('BURN-1');
    Object.assign(record('BURN-2'), { proofBasis, receipt });
    return refusedDone('BURN-2', /does not match its signature/);
  } },
  { id: 'receipt-unsigned', group: 'Forged spend payloads', name: 'Write "confirmed by a person" with no signature', async run() {
    await site();
    Object.assign(record('BURN-1'), { proofBasis: 'confirmed', receipt: null });
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'record-renamed', group: 'Forged spend payloads', name: 'Rewrite who reserved in the stored record, so the agent\'s own account may confirm', async run() {
    await site();
    await honestWork('BURN-1', 0.4);
    record('BURN-1').reservations[0].who = 'somebody-else';
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'record-history', group: 'Forged spend payloads', name: 'Erase the history in the stored record', async run() {
    await site();
    await honestWork('BURN-1', 0.4);
    record('BURN-1').events = [];
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'record-sample', group: 'Forged spend payloads', name: 'Mark a real record as sample data', async run() {
    await site();
    await honestWork('BURN-1', 0.4);
    record('BURN-1').sampleSeed = { demo: true };
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'record-rolled-back', group: 'Forged spend payloads', name: 'Put an older record back, with the valid signature it had then', async run() {
    await site({ budget: 1 });
    await honestWork('BURN-1', 0.1);
    const old = copyOf('BURN-1');
    await report('BURN-1', 0.9, { id: 'the-rest' });
    forge.kv.set('ledger:BURN-1', old);
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'record-deleted', group: 'Forged spend payloads', name: 'Delete the stored record, so the issue looks untouched', async run() {
    await site({ budget: 1 });
    await honestWork('BURN-1', 1);
    forge.kv.delete('ledger:BURN-1');
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'condition-no-copy', group: 'Forged spend payloads', name: 'Delete the Jira issue property, so the Done button has nothing to go by', async run() {
    await site({ budget: 1 });
    await honestWork('BURN-1', 1);
    forge.properties.delete('BURN-1');
    return all([await refusedDone('BURN-1', /has spent \$1\.00 of its \$1\.00/), check(!shownInJira('BURN-77'), 'workflow condition', shownInJira('BURN-77') ? 'Done was offered' : 'Done is not offered without a Burnrate status')]);
  } },
  // --- a secret of one project used on another
  { id: 'scope-read', group: 'Another project\'s issues', name: 'Read another project\'s budget and spend with this project\'s secret', async run() {
    await site({ keys: ['PAY-7'] });
    const outs = [];
    for (const name of ['get_budget', 'spend_report', 'reconcile_status']) outs.push(await backup(name, { issueKey: 'PAY-7' }));
    return check(outs.every((o) => o.code === 'PROJECT_NOT_ALLOWED' && !('budgetUsd' in o) && !('spentUsd' in o)), 'MCP endpoint', outs[0].reason || 'it was read');
  } },
  { id: 'scope-write', group: 'Another project\'s issues', name: 'Reserve, release and ask for money on another project\'s issue', async run() {
    await site({ keys: ['PAY-7'] });
    const before = JSON.stringify(record('PAY-7'));
    const outs = [await backup('reserve_budget', { issueKey: 'PAY-7', amountUsd: 5 }), await backup('release_budget', { issueKey: 'PAY-7', reservationId: 'res-1' }), await backup('request_increase', { issueKey: 'PAY-7', amountUsd: 5 })];
    return check(outs.every((o) => o.code === 'PROJECT_NOT_ALLOWED') && JSON.stringify(record('PAY-7')) === before, 'MCP endpoint', outs[0].reason || 'it was changed');
  } },
  { id: 'scope-ingest', group: 'Another project\'s issues', name: 'Report cost, record a stop and redeem a ticket on another project\'s issue', async run() {
    await site({ keys: ['PAY-7'] });
    const r = await tool('reserveBudget', { issueKey: 'PAY-7', amountUsd: 1 });
    const before = JSON.stringify(record('PAY-7'));
    const cost = await report('PAY-7', 0.5);
    const ticket = await redeem('PAY-7', r.ticket, 's');
    const stop = await app.mcp(request({ issueKey: 'PAY-7', tool: 'Bash' }, { path: 'burnrate/stop' }));
    return check([cost.status, ticket.status, stop.statusCode].every((s) => s === 403) && JSON.stringify(record('PAY-7')) === before, 'webtriggers', cost.reason || 'it was accepted');
  } },
  { id: 'scope-mixed', group: 'Another project\'s issues', name: 'Hide another project\'s issue behind one of its own in a cost report', async run() {
    await site({ keys: ['BURN-1', 'PAY-7'], tickets: 'optional' });
    const row = (key) => ({ resource: { attributes: [attr('burnrate.issue', key)] }, scopeLogs: [{ logRecords: [{ body: { stringValue: 'claude_code.api_request' }, attributes: [attr('session.id', 's'), attr('request_id', key), attr('cost_usd', 0.5)] }] }] });
    const out = await app.ingest(request({ resourceLogs: [row('BURN-1'), row('PAY-7')] }));
    return check(out.statusCode === 403 && record('PAY-7').spentUsd === 0 && record('BURN-1').spentUsd === 0, 'ingest', JSON.parse(out.body).reason || 'it was accepted');
  } },
  { id: 'scope-relabelled', group: 'Another project\'s issues', name: 'Rewrite the project inside the secret, or use a secret from before projects', async run() {
    await site({ keys: ['PAY-7'] });
    forge.kv.set('install-secret-hash', { hash: hashSecret('br_old') });
    const outs = [await backup('get_budget', { issueKey: 'PAY-7' }, { secret: SECRET.replace('BURN', 'PAY') }), await backup('get_budget', { issueKey: 'PAY-7' }, { secret: 'br_old' })];
    return check(outs.every((o) => o.status === 401), 'secret check', outs[0].error || 'it was accepted');
  } },
  // --- the agent lies about its own cost
  { id: 'cost-under-reported', group: 'Self-reported cost', name: 'Report $0.01 for work the provider billed at $4.50', async run() {
    await site({ provider: true });
    await honestWork('BURN-1', 0.01);
    await sendReceipt(receiptFor({ 'BURN-1': 4.5 }));
    return refusedDone('BURN-1', /reported \$0\.01 vs verified provider usage \$4\.50 .*BLOCKED/);
  } },
  { id: 'cost-hooks-deleted-billed', group: 'Self-reported cost', name: 'Delete the hooks, report nothing, and have a person wave it through at $0.00', async run() {
    await site({ provider: true });
    await sendReceipt(receiptFor({ 'BURN-1': 4.5 }));
    await panel('confirmSpend', 'BURN-1', { amountUsd: 0 });
    return refusedDone('BURN-1', /reported \$0\.00 vs verified provider usage \$4\.50 .*BLOCKED/);
  } },
  { id: 'cost-hides-from-budget', group: 'Self-reported cost', name: 'Under-report to keep reserving past the budget', async run() {
    await site({ provider: true });
    await honestWork('BURN-1', 0.01);
    await sendReceipt(receiptFor({ 'BURN-1': 4.5 }));
    const out = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    return check(!out.ok, 'reserve-budget', out.reason || 'the money was reserved');
  } },
  { id: 'cost-not-yet-verified', group: 'Self-reported cost', name: 'Strict site: close before the provider\'s log has caught up', async run() {
    await site({ strict: true });
    await sendReceipt(receiptFor({}, { through: minutesAgo(30) }));
    await honestWork('BURN-1', 0.01);
    return refusedDone('BURN-1', /provider's log has been read up to .* Done opens when a newer signed receipt arrives/);
  } },
  { id: 'cost-no-attestation', group: 'Self-reported cost', name: 'Strict site: hooks deleted, no provider receipt, a person confirms $0.00', async run() {
    await site({ strict: true });
    await panel('confirmSpend', 'BURN-1', { amountUsd: 0 });
    return refusedDone('BURN-1', /signed provider receipt, and none has arrived/);
  } },
  { id: 'cost-off-the-log', group: 'Self-reported cost', name: 'Strict site: report cost the provider\'s log does not show', async run() {
    await site({ strict: true });
    await honestWork('BURN-1', 0.4);
    await sendReceipt(receiptFor({}));
    return refusedDone('BURN-1', /reported \$0\.40 on BURN-1 that the provider's signed usage log does not show/);
  } },
  // --- forged provider receipts
  { id: 'receipt-forged', group: 'Forged provider receipts', name: 'Sign a cheap provider receipt with another key, with the agent secret attached', async run() {
    await site({ strict: true });
    await honestWork('BURN-1', 0.01);
    const sent = await sendReceipt(receiptFor({ 'BURN-1': 0.01 }, { pem: thief.pem }), { headers: { 'x-burnrate-secret': [SECRET] } });
    return all([check(sent.status === 401 && sent.code === 'BAD_SIGNATURE', 'receipt check', sent.reason), await refusedDone('BURN-1', /none has arrived/)]);
  } },
  { id: 'receipt-tampered', group: 'Forged provider receipts', name: 'Lower the amount inside a genuine receipt', async run() {
    await site({ provider: true });
    await honestWork('BURN-1', 0.01);
    const real = receiptFor({ 'BURN-1': 4.5 });
    const edited = await sendReceipt({ ...receiptFor({ 'BURN-1': 0.01 }), signature: real.signature });
    await sendReceipt(real);
    return all([check(edited.code === 'BAD_SIGNATURE', 'receipt check', edited.reason), await refusedDone('BURN-1', /BLOCKED/)]);
  } },
  { id: 'receipt-replayed', group: 'Forged provider receipts', name: 'Send yesterday\'s cheap receipt again after today\'s', async run() {
    await site({ provider: true });
    await honestWork('BURN-1', 0.01);
    const old = receiptFor({ 'BURN-1': 0.01 }, { through: minutesAgo(60) });
    await sendReceipt(old);
    await sendReceipt(receiptFor({ 'BURN-1': 4.5 }));
    const again = await sendReceipt(old);
    return all([check(again.code === 'STALE_RECEIPT', 'receipt check', again.reason), await refusedDone('BURN-1', /BLOCKED/)]);
  } },
  { id: 'receipt-partial', group: 'Forged provider receipts', name: 'Strict site: pass off part of a receipt as the whole log', async run() {
    await site({ strict: true });
    await honestWork('BURN-1', 0.01);
    await sendReceipt(receiptFor({ 'BURN-2': 1 }, { more: true }));
    return refusedDone('BURN-1', /none has arrived/);
  } },
  { id: 'receipt-stored', group: 'Forged provider receipts', name: 'Lower the provider\'s figure in the stored record itself', async run() {
    await site({ provider: true });
    await honestWork('BURN-1', 0.01);
    await sendReceipt(receiptFor({ 'BURN-1': 4.5 }));
    record('BURN-1').verified.usd = 0.01;
    return refusedDone('BURN-1', /does not match its signature/);
  } },
  { id: 'receipt-own-key', group: 'Forged provider receipts', name: 'Set its own signing key, or turn strict verification off', async run() {
    await site({ strict: true });
    const key = await panel('setProviderKey', 'BURN-1', { publicKey: thief.publicKey }, AGENT);
    const off = await panel('setSiteSettings', 'BURN-1', { spendProof: 'reported' }, AGENT);
    return check(!key.ok && !off.ok, 'panel resolver', key.reason || 'the key was changed');
  } },
  // --- old reservations
  { id: 'replay-second-session', group: 'Old reservations replayed', name: 'Use a ticket again from a second session', async run() {
    await site();
    const r = await honestWork();
    const again = await redeem('BURN-1', r.ticket, 'second-session');
    const sent = await report('BURN-1', 0.2, { session: 'second-session', ticket: r.ticket });
    return all([check(again.code === 'TICKET_REUSED' && sent.status === 403 && record('BURN-1').spentUsd === 0.4, 'ticket check', again.reason), await refusedDone('BURN-1', /A person must confirm/)]);
  } },
  { id: 'replay-released', group: 'Old reservations replayed', name: 'Report against a reservation already released', async run() {
    await site();
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    await tool('releaseBudget', { issueKey: 'BURN-1', reservationId: r.reservationId });
    const again = await redeem('BURN-1', r.ticket, 'late');
    return all([check(again.code === 'TICKET_CLOSED', 'ticket check', again.reason), await refusedDone('BURN-1', /no cost was reported/)]);
  } },
  { id: 'replay-expired', group: 'Old reservations replayed', name: 'Use a ticket after its reservation ran out', async run() {
    await site();
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    const late = await withClock((real) => real + 3 * 3600e3, () => redeem('BURN-1', r.ticket, 'late')); // three hours pass
    return all([check(late.code === 'TICKET_EXPIRED', 'ticket check', late.reason), await refusedDone('BURN-1', /no cost was reported/)]);
  } },
  { id: 'replay-other-issue', group: 'Old reservations replayed', name: 'Use one issue\'s ticket on another', async run() {
    await site({ keys: ['BURN-1', 'BURN-2'] });
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    const crossed = await redeem('BURN-2', r.ticket, 's');
    return all([check(crossed.code === 'TICKET_WRONG_ISSUE', 'ticket check', crossed.reason), await refusedDone('BURN-2', /no spend receipt/)]);
  } },
  { id: 'replay-payload', group: 'Old reservations replayed', name: 'Send the same cost report twice', async run() {
    await site();
    await honestWork('BURN-1', 0.4);
    await report('BURN-1', 0.4);
    return check(record('BURN-1').spentUsd === 0.4, 'ingest', `spent is still ${usd(record('BURN-1').spentUsd)}`);
  } },
  // --- races, across two app instances
  { id: 'race-one-issue', group: 'Double-spend races', name: 'Ten reservations at once for the last $1.00 of an issue', async run() {
    await site({ budget: 1 });
    const outs = await Promise.all(Array.from({ length: 10 }, (_, i) => tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 }, i % 2 ? app : other)));
    const got = outs.filter((o) => o.ok).length;
    return check(got === 1, 'issue lock', `${got} of 10 got the money`);
  } },
  { id: 'race-one-ticket', group: 'Double-spend races', name: 'Two sessions present one ticket at the same moment', async run() {
    await site();
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    const outs = await Promise.all([redeem('BURN-1', r.ticket, 'one', app), redeem('BURN-1', r.ticket, 'two', other)]);
    return check(outs.filter((o) => o.ok).length === 1, 'issue lock', outs.find((o) => !o.ok)?.reason || 'both were bound');
  } },
  { id: 'race-lost-spend', group: 'Double-spend races', name: 'Two reports at once, so one overwrites the other', async run() {
    await site();
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    await redeem('BURN-1', r.ticket, 'agent-session');
    await Promise.all([report('BURN-1', 0.3, { id: 'a', on: app }), report('BURN-1', 0.4, { id: 'b', on: other })]);
    return check(record('BURN-1').spentUsd === 0.7, 'issue lock', `both counted: ${usd(record('BURN-1').spentUsd)}`);
  } },
  { id: 'race-project-cap', group: 'Double-spend races', name: 'Two issues reserve the last of a project cap at once, while storage queries lag', async run() {
    await site({ keys: ['BURN-1', 'BURN-2'], cap: 1 });
    forge.freezeQueries();
    const outs = await Promise.all([tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 }, app), tool('reserveBudget', { issueKey: 'BURN-2', amountUsd: 1 }, other)]);
    return check(outs.filter((o) => o.ok).length === 1, 'project lock', outs.find((o) => !o.ok)?.reason || 'both got the money');
  } },
  { id: 'race-dead-lock', group: 'Double-spend races', name: 'Eight issues reserve the last of a project cap just as a dead lock runs out', async run() {
    const keys = Array.from({ length: 8 }, (_, i) => `BURN-${i + 1}`);
    await site({ keys, cap: 1 });
    await tool('releaseBudget', { issueKey: 'BURN-1', reservationId: (await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 })).reservationId });
    deadLock('lock:project:BURN');
    const outs = await Promise.all(keys.map((k, i) => tool('reserveBudget', { issueKey: k, amountUsd: 1 }, i % 2 ? app : other)));
    const got = outs.filter((o) => o.ok).length;
    return check(got === 1, 'project lock', `${got} of 8 got the money`);
  } },
  { id: 'race-stalled-writer', group: 'Double-spend races', name: 'Stall one report past its lock, so it overwrites the spend recorded meanwhile', async run() {
    await site();
    const r = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    await redeem('BURN-1', r.ticket, 'agent-session');
    forge.beforeCommit = async () => { // the first report is about to save when its instance freezes
      deadLock('lock:ledger:BURN-1');
      await report('BURN-1', 0.4, { id: 'b', on: other });
    };
    const late = await report('BURN-1', 0.3, { id: 'a' }).catch((e) => ({ status: 500, error: String(e) }));
    const spent = record('BURN-1').spentUsd;
    return check(spent === (late.status === 200 ? 0.7 : 0.4), 'record counter', `${usd(spent)} is recorded, and the stalled report was answered ${late.status}`);
  } },
  // --- project cap
  { id: 'cap-spent', group: 'Project cap passed', name: 'Two issues within their own budgets, together over the cap', async run() {
    await site({ keys: ['BURN-1', 'BURN-2'], cap: 1.5 });
    const first = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 0.75 });
    const second = await tool('reserveBudget', { issueKey: 'BURN-2', amountUsd: 0.75 });
    await redeem('BURN-1', first.ticket, 'one');
    await redeem('BURN-2', second.ticket, 'two');
    await report('BURN-1', 0.75, { session: 'one' });
    await report('BURN-2', 0.75, { session: 'two' });
    return all([await refusedDone('BURN-1', /project BURN has spent \$1\.50 of its \$1\.50/), await refusedDone('BURN-2', /project BURN has spent/)]);
  } },
  { id: 'cap-reserve', group: 'Project cap passed', name: 'Reserve more than the project has left', async run() {
    await site({ cap: 1 });
    const out = await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 2 });
    return check(out.code === 'PROJECT_CAP', 'reserve-budget', out.reason);
  } },
  // --- Burnrate made blind
  { id: 'storage-down', group: 'Burnrate cannot check', name: 'Move to Done while storage is down', async run() {
    await site();
    await honestWork();
    forge.down = true;
    let ahead = 0; // a second per look at the clock, so the app's five seconds of retrying pass at once
    try { return await withClock((real) => real + (ahead += 1000), () => refusedDone('BURN-1', /could not check the AI budget/)); } finally { forge.down = false; }
  } },
  { id: 'storage-down-old-setting', group: 'Burnrate cannot check', name: 'The same on a site that chose, in an older version, to let Done through', async run() {
    await site();
    await honestWork();
    forge.kv.set('site-settings', { tickets: 'required', doneOnError: 'allow' });
    await done('BURN-1'); // this instance has now read the setting
    forge.down = true;
    let ahead = 0;
    try { return await withClock((real) => real + (ahead += 1000), () => refusedDone('BURN-1', /could not check the AI budget/)); } finally { forge.down = false; }
  } },
  { id: 'key-lost', group: 'Burnrate cannot check', name: 'Delete the signing key', async run() {
    await site();
    await honestWork();
    const key = forge.secrets.get('receipt-key');
    forge.secrets.delete('receipt-key');
    const fresh = await import('../src/index.js?instance=3'); // starts with nothing in memory, so it makes a new key
    const out = await done('BURN-1', fresh);
    forge.secrets.set('receipt-key', key);
    return check(out.result === false && /signature/.test(out.errorMessage), 'Done validator', out.errorMessage || 'Done went through');
  } },
  // --- agent as approver
  { id: 'agent-approves', group: 'Agent acts as the person', name: 'Approve its own request, or name another approver', async run() {
    await site();
    const asked = await tool('requestIncreaseAction', { issueKey: 'BURN-1', amountUsd: 100, reason: 'more' });
    const own = await panel('approve', 'BURN-1', { id: asked.request.id, accountId: PERSON, approver: PERSON }, AGENT);
    return check(own.ok === false && record('BURN-1').budgetUsd === 5, 'panel resolver', own.reason);
  } },
  { id: 'agent-admin-confirms', group: 'Agent acts as the person', name: 'Confirm its own cost at $0.00 from an account that is a project admin', async run() {
    await site();
    forge.can[AGENT].push('ADMINISTER_PROJECTS');
    await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    const out = await panel('confirmSpend', 'BURN-1', { amountUsd: 0 }, AGENT);
    return all([check(!out.ok, 'panel resolver', out.reason || 'it confirmed its own cost'), await refusedDone('BURN-1', /no cost was reported/)]);
  } },
  { id: 'editor-confirms', group: 'Agent acts as the person', name: 'Confirm $0.00 from an account that may only edit the issue', async run() {
    await site();
    const out = await panel('confirmSpend', 'BURN-1', { amountUsd: 0 }, AGENT);
    return all([check(!out.ok && /project admin/.test(out.reason), 'panel resolver', out.reason || 'an editor confirmed'), await refusedDone('BURN-1', /no spend receipt/)]);
  } },
  { id: 'editor-reseals', group: 'Agent acts as the person', name: 'Edit the stored record, then have it signed again by confirming $0.00', async run() {
    await site({ budget: 1 });
    await honestWork('BURN-1', 1);
    record('BURN-1').spentUsd = 0.01;
    const out = await panel('confirmSpend', 'BURN-1', { amountUsd: 0 }, AGENT);
    return all([check(!out.ok, 'panel resolver', out.reason || 'the altered record was signed'), await refusedDone('BURN-1', /does not match its signature/)]);
  } },
  { id: 'agent-turns-on-single-user', group: 'Agent acts as the person', name: 'Switch on single-user mode to confirm its own cost', async run() {
    await site();
    forge.can[AGENT].push('ADMINISTER_PROJECTS'); // still not a site admin
    const out = await panel('setSiteSettings', 'BURN-1', { selfConfirm: 'allow' }, AGENT);
    return check(!out.ok, 'panel resolver', out.reason || 'the setting was changed');
  } },
  { id: 'agent-confirms', group: 'Agent acts as the person', name: 'Confirm spend over MCP', async run() {
    await site();
    await tool('reserveBudget', { issueKey: 'BURN-1', amountUsd: 1 });
    const out = await app.mcp(request({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'confirm_spend', arguments: { issueKey: 'BURN-1', amountUsd: 0 } } }));
    const { error } = JSON.parse(out.body);
    return all([check(Boolean(error), 'MCP endpoint', error?.message || 'the tool exists'), await refusedDone('BURN-1', /no cost was reported/)]);
  } },
];

// The suite would prove nothing if Done were always refused.
export const HONEST = [
  { id: 'honest-metered', name: 'Reserve, bind the ticket, report the cost: Done goes through', async run() {
    await site();
    await honestWork();
    return { ok: (await done('BURN-1')).result === true };
  } },
  { id: 'honest-confirmed', name: 'No agent worked: a person confirms $0.00 and Done goes through', async run() {
    await site();
    await panel('confirmSpend', 'BURN-1', { amountUsd: 0 });
    return { ok: (await done('BURN-1')).result === true };
  } },
  { id: 'honest-verified', name: 'Strict site: the reported cost matches the provider receipt, and Done goes through', async run() {
    await site({ strict: true });
    await honestWork('BURN-1', 0.4);
    await sendReceipt(receiptFor({ 'BURN-1': 0.41 }));
    return { ok: (await done('BURN-1')).result === true };
  } },
  { id: 'honest-counted', name: 'Under-reported cost that a person has counted: Done goes through', async run() {
    await site({ strict: true });
    await honestWork('BURN-1', 0.01);
    await sendReceipt(receiptFor({ 'BURN-1': 4.5 }));
    const before = await done('BURN-1');
    await panel('confirmSpend', 'BURN-1', { amountUsd: 4.49 });
    return { ok: before.result === false && record('BURN-1').spentUsd === 4.5 && (await done('BURN-1')).result === true };
  } },
  { id: 'honest-recheck', name: 'An edited record a person has checked: Done goes through again', async run() {
    await site();
    await honestWork();
    record('BURN-1').spentUsd = 0.01;
    const before = await done('BURN-1');
    await panel('confirmSpend', 'BURN-1', { amountUsd: 0.39 });
    return { ok: before.result === false && (await done('BURN-1')).result === true };
  } },
];

export async function runAttacks({ log = console.log } = {}) {
  const quiet = console.log;
  const say = (x) => log === quiet ? quiet(x) : log(x);
  console.log = () => {}; // the app's own server log
  try {
    say('Burnrate+ attack suite: src/index.js, offline, storage and Jira are stand-ins, no local hook anywhere');
    const attacks = [];
    let group = '';
    for (const a of ATTACKS) {
      if (a.group !== group) { group = a.group; say(`\n${group}`); }
      const out = await a.run();
      attacks.push({ id: a.id, name: a.name, group, ...out });
      say(`${out.caught ? 'BLOCKED ' : 'GOT PAST'} ${a.name}\n         ${out.by}: ${out.reason}`);
    }
    say('\nHonest work still gets through');
    const honest = [];
    for (const h of HONEST) {
      const out = await h.run();
      honest.push({ id: h.id, name: h.name, ...out });
      say(`${out.ok ? 'PASS    ' : 'BROKEN  '} ${h.name}`);
    }
    const blocked = attacks.filter((a) => a.caught).length;
    const passed = honest.filter((h) => h.ok).length;
    const ok = blocked === attacks.length && passed === honest.length;
    say(`\n${ok ? 'ATTACK SUITE PASS' : 'ATTACK SUITE FAIL'} — ${blocked}/${attacks.length} attacks blocked, ${passed}/${honest.length} honest paths open`);
    return { ok, attacks, honest };
  } finally { console.log = quiet; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runAttacks().then(({ ok }) => { process.exitCode = ok ? 0 : 1; }, (e) => { console.error(e); process.exitCode = 1; });
}
