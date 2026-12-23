// Reservation tickets on the ledger: mint and redeem (src/ticket.js) and how reported cost is accepted or held
// (applyPoints in src/budget.js).
import { test } from 'node:test';
import assert from 'node:assert';
import {
  MAX_HELD_ROWS, MAX_RESERVATIONS, REFUSALS, TICKET_GRACE_MS, RESERVATION_TTL_MS, applyPoints, emptyLedger, heldUsd,
  normalizeLedger, projectCapInfo, release, reserve, summary, verdict,
} from '../src/budget.js';
import { TICKET_RE, mintTicket, redeemTicket, sessionTag } from '../src/ticket.js';
import { normalizeSettings } from '../src/settings.js';

let n = 0;
const pt = (sessionId, costUsd, o = {}) => ({ source: 'logs', sessionId, sessionTag: sessionId === 'unknown' ? null : sessionTag(sessionId), requestId: `q${++n}`, costUsd, tokens: 100, model: 'm', ...o });
const STRICT = { ticketsRequired: true };
const iso = (ms) => new Date(ms).toISOString();
// A $10 issue with a $2 reservation made on the Atlassian path, and its ticket.
function held(amount = 2, budget = 10, who = 'acct-1') {
  const l = emptyLedger('BURN-1', budget);
  const out = reserve(l, amount, who, { via: 'atlassian' });
  assert.equal(out.ok, true);
  const r = l.reservations.at(-1);
  return { l, r, ...mintTicket(l, r) };
}
const redeem = (l, ticket, sessionId = 's1', extra = {}, at) => redeemTicket(l, { ticket, sessionId, actor: 'acct-1', ...extra }, at);

test('mint: the ticket text, and a ledger that holds only a hash', () => {
  const { l, r, ticket, expiresAt } = held();
  assert.match(ticket, TICKET_RE);
  assert.equal(expiresAt, iso(Date.parse(r.at) + RESERVATION_TTL_MS));
  assert.match(r.ticketHash, /^[0-9a-f]{64}$/);
  assert.deepEqual([r.usedUsd, r.reportedAt], [0, null]);
  assert.ok(!JSON.stringify(l).includes(ticket.split('.')[3]), 'the random part is not stored');
  const fixed = mintTicket(l, r, (size) => Buffer.alloc(size, 7));
  assert.equal(fixed.ticket, `brt.BURN-1.res-1.${Buffer.alloc(32, 7).toString('base64url')}`);
});

test('redeem binds once; the same session again changes nothing', () => {
  const { l, r, ticket } = held();
  const first = redeem(l, ticket);
  assert.deepEqual([first.ok, first.reservationId, first.remainingUsd, first.already], [true, 'res-1', 2, false]);
  assert.equal(r.session, sessionTag('s1'));
  assert.match(r.session, /^[0-9a-f]{16}$/);
  assert.equal(l.events.at(-1).kind, 'ticket');
  const before = JSON.stringify(l);
  assert.equal(redeem(l, ticket).already, true);
  assert.equal(JSON.stringify(l), before);
});

test('every refusal has its code and next action and changes nothing', () => {
  const refusedWith = (l, out, code) => {
    assert.deepEqual([out.ok, out.code, out.nextAction], [false, code, REFUSALS[code]], code);
    assert.ok(out.reason && out.nextAction, code);
    assert.equal(l.reservations[0].session === undefined || code === 'TICKET_REUSED', true, code);
  };
  const { l, ticket } = held();
  const parts = ticket.split('.');
  refusedWith(l, redeem(l, undefined), 'TICKET_MISSING');
  refusedWith(l, redeem(l, '  '), 'TICKET_MISSING');
  refusedWith(l, redeem(l, 'brt.nonsense'), 'TICKET_FORGED');
  refusedWith(l, redeem(l, `brt.BURN-1.res-1.${'A'.repeat(43)}`), 'TICKET_FORGED');
  refusedWith(l, redeem(l, ['brt', parts[1], 'res-9', parts[3]].join('.')), 'TICKET_FORGED');
  refusedWith(l, redeem(l, ['brt', 'BURN-2', parts[2], parts[3]].join('.')), 'TICKET_WRONG_ISSUE');
  refusedWith(l, redeem(l, ticket, 's1', { actor: 'acct-other' }), 'TICKET_WRONG_ACTOR');
  for (const actor of [undefined, null, '', '  ', 7]) refusedWith(l, redeem(l, ticket, 's1', { actor }), 'TICKET_NO_ACTOR');
  refusedWith(l, redeem(l, ticket, ''), 'TICKET_NO_SESSION');
  refusedWith(l, redeem(l, ticket, 'unknown'), 'TICKET_NO_SESSION');
  refusedWith(l, redeem(l, ticket, null), 'TICKET_NO_SESSION');
  assert.equal(redeem(l, ticket, 's1', { actor: 'acct-1' }).ok, true);
  refusedWith(l, redeem(l, ticket, 's2'), 'TICKET_REUSED');
});

test('a second reservation cannot be opened with the first one\'s ticket, and no stored field can be altered', () => {
  const two = held();
  reserve(two.l, 3, 'acct-1', { via: 'atlassian' });
  mintTicket(two.l, two.l.reservations[1]);
  assert.equal(redeem(two.l, two.ticket.replace('.res-1.', '.res-2.')).code, 'TICKET_FORGED');
  for (const [field, value] of [['amountUsd', 9], ['who', 'acct-2'], ['expiresAt', iso(Date.now() + 9e7)], ['id', 'res-5']]) {
    const { l, r, ticket } = held();
    r[field] = value;
    assert.equal(redeem(l, ticket.replace('.res-1.', `.${r.id}.`)).code, 'TICKET_FORGED', field);
  }
  const moved = held();
  moved.l.issueKey = 'BURN-2'; // the same rows filed under another issue
  assert.equal(redeem(moved.l, moved.ticket.replace('BURN-1', 'BURN-2')).code, 'TICKET_FORGED');
});

test('expired by the clock or by status; closed once released', () => {
  const late = held();
  const out = redeem(late.l, late.ticket, 's1', {}, iso(Date.parse(late.expiresAt) + 1));
  assert.equal(out.code, 'TICKET_EXPIRED');
  assert.equal(late.r.status, 'expired');
  const gone = held();
  release(gone.l, 'res-1', 'acct-1');
  assert.equal(redeem(gone.l, gone.ticket).code, 'TICKET_CLOSED');
  // A session already bound may present it again after release.
  const mine = held();
  redeem(mine.l, mine.ticket);
  release(mine.l, 'res-1', 'acct-1');
  assert.equal(redeem(mine.l, mine.ticket).already, true);
  assert.equal(redeem(mine.l, mine.ticket, 's2').code, 'TICKET_CLOSED');
});

test('bound cost: charged to its own reservation up to the amount, the rest held and split exactly', () => {
  const { l, r, ticket } = held(0.5);
  redeem(l, ticket);
  const out = applyPoints(l, [pt('s1', 0.3), pt('s1', 0.3)]);
  assert.deepEqual([out.deltaUsd, out.heldUsd, out.refused], [0.5, 0.1, [{ code: 'TICKET_OVER_AMOUNT', usd: 0.1 }]]);
  assert.deepEqual([l.spentUsd, r.usedUsd, r.remainingUsd, r.status, heldUsd(l)], [0.5, 0.5, 0, 'consumed', 0.1]);
  assert.ok(r.closedAt && r.reportedAt);
  assert.equal(l.unreservedUsd, 0);
  assert.deepEqual(l.events.filter((e) => e.kind === 'spend').map((e) => e.deltaUsd), [0.3, 0.2]);
  assert.deepEqual(l.events.filter((e) => e.kind === 'held').map((e) => [e.code, e.amountUsd]), [['TICKET_OVER_AMOUNT', 0.1]]);
  assert.equal(l.sessions.s1.costUsd, 0.5);
});

test('two sessions on two reservations never consume each other, nor does unticketed cost', () => {
  const { l, ticket } = held(1);
  reserve(l, 2, 'acct-1', { via: 'atlassian' });
  const second = mintTicket(l, l.reservations[1]);
  redeem(l, ticket, 's1');
  redeem(l, second.ticket, 's2');
  applyPoints(l, [pt('s1', 1.5), pt('s2', 0.25)]);
  applyPoints(l, [pt('s3', 0.4)]); // optional mode, no ticket: today's behaviour, on unclaimed reservations only
  const [a, b] = l.reservations;
  assert.deepEqual([a.usedUsd, b.usedUsd, b.remainingUsd, l.spentUsd, heldUsd(l), l.unreservedUsd], [1, 0.25, 1.75, 1.65, 0.5, 0.4]);
});

test('optional mode without tickets behaves as before; required and refused modes hold', () => {
  const l = emptyLedger('BURN-1', 5);
  reserve(l, 1, 'mcp-agent');
  const free = applyPoints(l, [pt('s1', 0.4)]);
  assert.deepEqual([free.deltaUsd, free.heldUsd, l.reservations[0].remainingUsd, l.reservations[0].usedUsd], [0.4, 0, 0.6, 0.4]);
  for (const [policy, code] of [[STRICT, 'TICKET_MISSING'], [{ refusedCode: 'TICKET_FORGED' }, 'TICKET_FORGED'], [{ ticketsRequired: true, refusedCode: 'TICKET_EXPIRED' }, 'TICKET_EXPIRED']]) {
    const m = emptyLedger('BURN-1', 5);
    reserve(m, 1, 'mcp-agent');
    const out = applyPoints(m, [pt('s1', 0.4)], undefined, policy);
    assert.deepEqual([out.deltaUsd, out.heldUsd, out.accepted, out.refused[0].code], [0, 0.4, 0, code]);
    assert.deepEqual([m.spentUsd, m.tokens, Object.keys(m.sessions).length, m.reservations[0].remainingUsd, m.reservations[0].reportedAt], [0, 0, 0, 1, null]);
    assert.deepEqual(m.held.map((h) => [h.session, h.code, h.usd, h.tokens]), [[sessionTag('s1'), code, 0.4, 100]]);
    assert.equal(m.events.filter((e) => e.kind === 'spend').length, 0);
  }
});

test('a held batch retried counts once, for log records and cumulative metrics alike', () => {
  const l = emptyLedger('BURN-1', 5);
  const log = pt('s1', 0.4);
  const metric = { source: 'metrics', sessionId: 's2', sessionTag: sessionTag('s2'), metric: 'cost', type: '', model: 'm', temporality: 'cumulative', value: 0.2, startNano: '1', timeNano: '2' };
  applyPoints(l, [log, metric], undefined, STRICT);
  const again = applyPoints(l, [{ ...log }, { ...metric }], undefined, STRICT);
  applyPoints(l, [{ ...metric, value: 0.25, timeNano: '3' }], undefined, STRICT);
  assert.deepEqual([again.duplicates, again.heldUsd, again.refused, heldUsd(l)], [2, 0, [], 0.65]);
  assert.equal(l.held.length, 2);
  assert.equal(l.events.filter((e) => e.kind === 'held').length, 2);
});

test('zero cost makes no held event; past 50 rows money merges instead of dropping', () => {
  const l = emptyLedger('BURN-1', 5);
  applyPoints(l, [pt('s0', 0)], undefined, STRICT);
  assert.equal(l.events.length, 0);
  assert.deepEqual(summary(l).held, []);
  for (let i = 1; i <= 70; i++) applyPoints(l, [pt(`s${i}`, 0.01)], undefined, STRICT);
  assert.equal(l.held.length, MAX_HELD_ROWS);
  assert.equal(heldUsd(l), 0.7);
  assert.ok(l.held.some((h) => h.session === null));
});

test('cost that arrived before the ticket is adopted on binding, up to the reservation', () => {
  const { l, r, ticket } = held(0.5);
  applyPoints(l, [pt('s1', 0.3), pt('s9', 0.2)], undefined, STRICT);
  applyPoints(l, [pt('s1', 0.4)], undefined, { refusedCode: 'TICKET_FORGED' });
  assert.deepEqual([l.spentUsd, heldUsd(l)], [0, 0.9]);
  assert.equal(redeem(l, ticket).remainingUsd, 0);
  assert.deepEqual([l.spentUsd, r.usedUsd, r.status, heldUsd(l), l.sessions.s1.costUsd, l.tokens], [0.5, 0.5, 'consumed', 0.4, 0.5, 200]);
  assert.ok(r.reportedAt);
  const spend = l.events.filter((e) => e.kind === 'spend');
  assert.deepEqual(spend.map((e) => [e.adopted, e.deltaUsd]), [[true, 0.5]]);
  assert.deepEqual(summary(l).held.map((h) => h.usd).sort(), [0.2, 0.2]);
});

test('grace: a bound session reports for ten minutes after its reservation closes, not after', () => {
  const run = (close, after) => {
    const { l, r, ticket } = held(2);
    redeem(l, ticket);
    const closedAt = close(l, r);
    const out = applyPoints(l, [pt('s1', 0.5)], iso(closedAt + after));
    return { l, r, out };
  };
  const released = (l, r) => { release(l, 'res-1', 'acct-1'); return Date.parse(r.closedAt); };
  const inside = run(released, TICKET_GRACE_MS);
  assert.deepEqual([inside.out.deltaUsd, inside.out.heldUsd, inside.r.status, inside.r.usedUsd, inside.r.remainingUsd], [0.5, 0, 'released', 0.5, 0]);
  const outside = run(released, TICKET_GRACE_MS + 1);
  assert.deepEqual([outside.out.deltaUsd, outside.out.refused[0].code, outside.l.spentUsd, outside.r.usedUsd], [0, 'TICKET_OVER_AMOUNT', 0, 0]);
  // An expiry counts from its deadline, however late it is noticed.
  const expiry = (l, r) => Date.parse(r.at) + RESERVATION_TTL_MS;
  assert.equal(run(expiry, TICKET_GRACE_MS).out.deltaUsd, 0.5);
  assert.equal(run(expiry, TICKET_GRACE_MS + 1000).out.heldUsd, 0.5);
});

test('reportedAt: bound cost stamps every reservation of the session, unticketed cost the unclaimed ones', () => {
  const { l, ticket } = held(1);
  reserve(l, 1, 'acct-1', { via: 'atlassian' });
  redeem(l, ticket);
  redeem(l, mintTicket(l, l.reservations[1]).ticket);
  reserve(l, 1, 'mcp-agent');
  applyPoints(l, [pt('s1', 0.1)]);
  assert.deepEqual(l.reservations.map((r) => Boolean(r.reportedAt)), [true, true, false]);
  applyPoints(l, [pt('s2', 0.1)], iso(Date.parse(l.reservations[2].at) - 1000));
  assert.equal(l.reservations[2].reportedAt, null, 'made after that cost');
  applyPoints(l, [pt('s2', 0.1)]);
  assert.ok(l.reservations[2].reportedAt);
});

test('unreported agent reservations are never pushed out by making more', () => {
  const l = emptyLedger('BURN-1', 1000);
  for (let i = 0; i < MAX_RESERVATIONS; i++) { const r = reserve(l, 0.01, 'acct-1', { via: 'atlassian' }); release(l, r.reservationId, 'acct-1'); }
  const out = reserve(l, 0.01, 'acct-1', { via: 'atlassian' });
  assert.equal(out.code, 'TOO_MANY_RESERVATIONS');
  assert.match(out.reason, /never evicted/);
  l.reservations[7].reportedAt = iso(Date.now());
  assert.equal(reserve(l, 0.01).ok, true);
  assert.ok(!l.reservations.some((r) => r.id === 'res-8'));
});

test('held money counts against the budget: verdict, remaining, alert, reserve and project cap', () => {
  const l = emptyLedger('BURN-1', 2);
  applyPoints(l, [pt('s1', 1.7)], undefined, STRICT);
  let s = summary(l);
  assert.deepEqual([s.spentUsd, s.heldUsd, s.remainingUsd, s.alert80, s.committedPct, s.verdict, s.costReported], [0, 1.7, 0.3, true, 85, 'within', true]);
  assert.equal(reserve(l, 0.5, 'mcp-agent').code, 'INSUFFICIENT_REMAINING');
  assert.match(reserve(l, 0.5, 'mcp-agent').reason, /\$1\.70 was reported without a valid ticket/);
  const info = projectCapInfo([l], 'BURN', 3, l);
  assert.deepEqual([info.projectCommittedUsd, info.projectRemainingUsd], [1.7, 1.3]);
  // The ticket path may reserve over its own session's held cost, because binding adopts it; also under a project cap.
  assert.equal(reserve(l, 2, 'acct-1', { via: 'atlassian', project: projectCapInfo([l], 'BURN', 2, l) }).ok, true);
  applyPoints(l, [pt('s1', 0.3)], undefined, STRICT);
  s = summary(l);
  assert.deepEqual([s.verdict, s.spentUsd], ['over', 0]);
  assert.equal(s.cheapestUnblock.grantUsd, 0.01);
  const unset = emptyLedger('BURN-2');
  applyPoints(unset, [pt('s1', 0.01)], undefined, STRICT);
  assert.equal(verdict(unset), 'over');
});

test('summary and stored rows: session tags only, no hash; old and damaged ledgers still work', () => {
  const { l, r, ticket } = held();
  redeem(l, ticket);
  const s = summary(l);
  assert.deepEqual(s.openReservations, [{ id: 'res-1', remainingUsd: 2, via: 'atlassian', session: sessionTag('s1'), ticket: true, expiresAt: r.expiresAt }]);
  assert.ok(!JSON.stringify(s).includes(r.ticketHash));
  const old = normalizeLedger({ issueKey: 'BURN-1', budgetUsd: 5, budgetSet: true, reservations: [{ id: 'res-1', amountUsd: 1, remainingUsd: 1, who: 'a', status: 'open', at: iso(Date.now()) }], held: [null, { usd: 'x' }, { usd: 0.5 }] }, 'BURN-1');
  assert.deepEqual(old.held.map((h) => [h.usd, h.code, h.session, h.tokens]), [[0.5, 'TICKET_MISSING', null, 0]]);
  assert.deepEqual(normalizeLedger({ issueKey: 'BURN-1', budgetUsd: 5, budgetSet: true, held: 'no' }, 'BURN-1').held, []);
  applyPoints(old, [pt('s1', 0.25)]);
  assert.deepEqual([old.spentUsd, old.reservations[0].remainingUsd, old.reservations[0].usedUsd], [0.25, 0.75, 0.25]);
});

test('settings: no record keeps tickets optional and an agent\'s own account from confirming; nothing opens Done on error', () => {
  assert.deepEqual(normalizeSettings(null), { ticketsRequired: false, doneProof: 'agent-touched', spendProof: 'reported', selfConfirm: 'refuse', maxPointUsd: 10000, explicit: false });
  assert.deepEqual(normalizeSettings({ tickets: 'required', doneOnError: 'allow', doneProof: 'every-issue', selfConfirm: 'allow' }), { ticketsRequired: true, doneProof: 'every-issue', spendProof: 'reported', selfConfirm: 'allow', maxPointUsd: 10000, explicit: true }, 'doneOnError from an older version is ignored');
  assert.equal(normalizeSettings({ tickets: 'required', doneProof: 'agent-work' }).doneProof, 'agent-touched', 'its name before version 4');
  for (const bad of [0, 1e15, '100', Infinity]) assert.equal(normalizeSettings({ maxPointUsd: bad }).maxPointUsd, 10000, String(bad));
  assert.deepEqual(normalizeSettings({ tickets: 'optional', maxPointUsd: 1000 }), { ticketsRequired: false, doneProof: 'agent-touched', spendProof: 'reported', selfConfirm: 'refuse', maxPointUsd: 1000, explicit: true });
});

test('one reported amount over the limit is neither spent nor held, under any name, and closes only its own issue', () => {
  const POLICY = { ...STRICT, maxPointUsd: 10000 };
  for (const costUsd of [10000.01, 1e15, Number.MAX_VALUE, Infinity]) {
    for (const source of ['logs', 'metrics']) {
      const { l, r, ticket } = held();
      redeem(l, ticket);
      const out = applyPoints(l, [pt('s1', costUsd, { source, metric: 'cost', type: '', temporality: 'delta', value: costUsd })], undefined, POLICY);
      assert.deepEqual([l.spentUsd, heldUsd(l), r.remainingUsd], [0, 0, 2], `${source} ${costUsd}`);
      assert.deepEqual(out.refused, [{ code: 'COST_OUT_OF_RANGE', usd: 0 }], `${source} ${costUsd}`);
      assert.deepEqual(summary(l).outOfRange, { count: 1, limitUsd: 10000 });
      assert.equal(normalizeLedger(JSON.parse(JSON.stringify(l)), 'BURN-1').outOfRange.count, 1, 'it survives storage');
    }
  }
});

test('an amount at the limit counts, the good points beside a bad one count, and with no policy the default limit applies', () => {
  const at = emptyLedger('BURN-1', 20000);
  applyPoints(at, [pt('s', 10000)], undefined, {});
  assert.equal(at.spentUsd, 10000);
  const mixed = emptyLedger('BURN-1', 10);
  const out = applyPoints(mixed, [pt('s', 0.5), pt('s', 10001), pt('s', 0.25)], undefined, {});
  assert.deepEqual([mixed.spentUsd, out.refused.map((x) => x.code)], [0.75, ['COST_OUT_OF_RANGE']]);
  const low = emptyLedger('BURN-1', 1000);
  applyPoints(low, [pt('s', 101)], undefined, { maxPointUsd: 100 });
  assert.deepEqual([low.spentUsd, low.outOfRange.limitUsd], [0, 100]);
});
