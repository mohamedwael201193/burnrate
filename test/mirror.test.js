// The public web app must stay the app: same resolvers, validator, hook and ingest, same sample numbers,
// and never presented as live Jira. These tests run its backend in Node, as the page runs it in a browser.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import crypto from 'node:crypto';
import standIn, { sha256 } from '../static/mirror/src/node/crypto.js';
import { createMirror, STORE_KEY } from '../static/mirror/src/backend.js';
import { nextStep } from '../static/dashboard/src/story.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const memory = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const open = async (store = memory()) => {
  const mirror = createMirror(store);
  await mirror.ready;
  const invoke = async (name, payload, key) => JSON.parse(await mirror.invoke(name, JSON.stringify(payload ?? null), key));
  const pending = async (key) => (await invoke('getLedger', null, key)).increaseRequests.find((r) => r.status === 'pending');
  return { mirror, invoke, pending, store };
};
// What the page offers right now, as { label, press }.
const offer = (mirror, key) => {
  let pressed = null;
  const step = nextStep(mirror.look(key), {
    run: () => { pressed = 'run'; }, move: (to) => { pressed = to; }, approve: () => { pressed = 'approve'; }, confirm: () => { pressed = 'confirm'; }, dashboard: () => { pressed = 'dashboard'; }, restart: () => { pressed = 'restart'; },
  });
  step.fn();
  return { ...step, does: pressed };
};

test('mirror story: denied, refused, approved, resumed, Done, by pressing only what the page offers', async () => {
  const { mirror, invoke, pending } = await open();
  const start = mirror.look('BURN-1').budget;
  assert.deepEqual([start.spentUsd, start.budgetUsd, start.verdict, start.pendingIncreases, start.hasSampleSpend], [2.37, 2, 'over', 1, true]);

  assert.equal(offer(mirror, 'BURN-1').does, 'run');
  await mirror.runAgent('BURN-1');
  const denied = mirror.look('BURN-1');
  assert.equal(denied.log[0].t, 'denied');
  assert.match(denied.log[0].text, /BURN-1 is OVER budget — spent \$2\.37 of \$2\.00.*This stop was recorded on BURN-1 \(agent stopped before Edit\)/);
  assert.equal(denied.budget.lastStop.tool, 'Edit');
  assert.equal(denied.budget.spentUsd, 2.37, 'a denied call costs nothing');

  assert.equal(offer(mirror, 'BURN-1').does, 'Done');
  assert.equal(await mirror.move('BURN-1', 'Done'), false);
  assert.equal(mirror.look('BURN-1').status, 'In Progress');
  assert.match(mirror.look('BURN-1').refusal.message, /has spent \$2\.37 of its \$2\.00 AI budget\. A human must approve/);

  assert.deepEqual([offer(mirror, 'BURN-1').does, offer(mirror, 'BURN-1').label], ['approve', 'Approve +$1.00']);
  assert.equal((await invoke('approve', { id: (await pending('BURN-1')).id }, 'BURN-1')).ok, true);

  assert.equal(offer(mirror, 'BURN-1').does, 'run');
  await mirror.runAgent('BURN-1');
  const worked = mirror.look('BURN-1');
  assert.deepEqual([worked.budget.spentUsd, worked.budget.budgetUsd, worked.finished], [2.48, 3, true]);
  // It reserved first, through the Atlassian path, and the hook bound the ticket: the cost is on that reservation.
  assert.deepEqual(worked.log.filter((e) => e.t !== 'say').map((e) => [e.t, e.tool]), [['denied', 'Edit'], ['reserved', 'reserve-budget'], ['ran', 'Edit'], ['ran', 'Bash']]);
  assert.match(worked.log.find((e) => e.t === 'reserved').text, /bound it to this session/);
  assert.deepEqual([worked.budget.heldUsd, worked.budget.openReservations.map((r) => [r.via, Boolean(r.session), r.remainingUsd])], [0, [['atlassian', true, 0.04]]]);
  assert.ok(!JSON.stringify(worked).includes('brt.'), 'the ticket is shown nowhere');
  assert.equal(await mirror.trySubagent('BURN-1'), false);
  assert.match(mirror.look('BURN-1').log.at(-1).text, /Starting a subagent is denied from here/);

  assert.equal(offer(mirror, 'BURN-1').does, 'Done');
  assert.equal(await mirror.move('BURN-1', 'Done'), true);
  assert.deepEqual([mirror.look('BURN-1').status, offer(mirror, 'BURN-1').does], ['Done', 'dashboard']);
  assert.deepEqual(mirror.look('BURN-1').comments, [], 'sample money posts no Jira comment');

  // The stage reads its next call, its request and its receipt from the ledger.
  const half = await open();
  const first = half.mirror.look('BURN-1');
  assert.deepEqual([first.nextTool.tool, first.request.amountUsd, first.approval], ['Edit', 1, null]);
  await half.mirror.runAgent('BURN-1');
  assert.ok(half.mirror.look('BURN-1').log.every((e) => !Number.isNaN(Date.parse(e.at))));
  await half.invoke('approve', { id: (await half.pending('BURN-1')).id, amountUsd: 0.5 }, 'BURN-1');
  const after = half.mirror.look('BURN-1');
  assert.deepEqual([after.approval.amountUsd, after.request, after.budget.budgetUsd], [0.5, null, 2.5]);
});

test('mirror: a rejection, a part approval and an unbudgeted ticket all have a way on', async () => {
  const { mirror, invoke, pending } = await open();
  await mirror.runAgent('BURN-1');
  await mirror.move('BURN-1', 'Done');
  await invoke('reject', { id: (await pending('BURN-1')).id }, 'BURN-1');
  assert.equal(offer(mirror, 'BURN-1').label, 'Let it ask');
  await mirror.runAgent('BURN-1');
  // The cheapest unblock leaves one cent: one call lands, the next is denied, and the agent asks again.
  await invoke('approve', { id: (await pending('BURN-1')).id, amountUsd: 0.38 }, 'BURN-1');
  assert.equal(offer(mirror, 'BURN-1').does, 'run');
  await mirror.runAgent('BURN-1');
  const x = mirror.look('BURN-1');
  assert.deepEqual([x.budget.verdict, x.budget.pendingIncreases, x.finished, offer(mirror, 'BURN-1').does], ['over', 1, false, 'approve']);

  assert.equal(offer(mirror, 'BURN-4').does, 'run');
  await mirror.runAgent('BURN-4');
  assert.match(mirror.look('BURN-4').log[0].text, /has no AI budget set/);
  assert.equal(offer(mirror, 'BURN-4').does, 'approve');
});

test('mirror: dashboard and Setup run the same resolvers; state survives a reload and a reset', async () => {
  const { mirror, invoke, store } = await open();
  const dash = await invoke('getDashboard');
  assert.deepEqual(dash.ledgers.map((l) => [l.issueKey, l.spentUsd, l.budgetUsd]).sort(), [['BURN-1', 2.37, 2], ['BURN-2', 1.84, 5], ['BURN-3', 0.62, 1]]);
  assert.equal(dash.queue.length, 1);
  assert.equal((await invoke('seedSampleData', { issueKeys: ['BURN-4'] }, 'BURN-4')).ok, true);
  const made = await invoke('rotateInstallSecret');
  assert.equal((await invoke('revealInstallSecret')).secret, made.secret);
  await assert.rejects(mirror.invoke('constructor', 'null', null), /no resolver/);

  await mirror.runAgent('BURN-1');
  assert.equal((await open(store)).mirror.look('BURN-1').budget.stopCount, 1);
  await mirror.reset();
  assert.deepEqual([mirror.look('BURN-1').log, mirror.look('BURN-1').budget.lastStop ?? null], [[], null]);
  store.m.set(STORE_KEY, '{broken');
  assert.equal((await open(store)).mirror.look('BURN-1').budget.spentUsd, 2.37);
});

test('mirror: the browser hash equals node:crypto at every block edge', () => {
  for (const s of ['', 'abc', 'é…', ...[55, 56, 63, 64, 65, 119, 120, 1000].map((n) => 'x'.repeat(n))]) {
    assert.equal(sha256(s).toString('hex'), crypto.createHash('sha256').update(s).digest('hex'), `${s.length}`);
  }
  assert.match(standIn.randomBytes(32).toString('base64url'), /^[\w-]{43}$/);
  assert.equal(standIn.timingSafeEqual(sha256('a'), sha256('a')), true);
  assert.equal(standIn.timingSafeEqual(sha256('a'), sha256('b')), false);
});

test('the web app is labelled as sample data on the page, and stays out of the production build', () => {
  assert.equal(read('static/dashboard/src/App.jsx').match(/SAMPLE data, not live Jira/g).length, 2, 'in the sidebar and, on a phone, over the view');
  const page = read('static/dashboard/src/web.js');
  assert.match(page, /IS_WEB = __SHIM__ === 'mirror'/);
  assert.match(read('static/dashboard/src/Answer.jsx'), /scripted agent, real hook/);
  assert.match(read('static/dashboard/src/Answer.jsx'), />SAMPLE</, 'the receipt says it is sample money');
  assert.match(read('static/shared/lib.jsx'), /__SHIM__ === 'mirror' \? 'Web app, sample data'/);
  const install = /https:\/\/developer\.atlassian\.com\/console\/install\/[^\s")']+/;
  assert.equal(page.match(install)[0], read('README.md').match(install)[0]);
  assert.ok(!/static\/mirror/.test(read('manifest.yml')));
  assert.match(read('static/shared/vite.base.js'), /JSON\.stringify\(m \? m\.name : false\)/);
});

test('mirror story: clicks out of order still get a true sentence', async () => {
  // Approving before anything was stopped: allowed, and the page says what the visitor missed.
  const early = await open();
  await early.invoke('approve', { id: (await early.pending('BURN-1')).id }, 'BURN-1');
  assert.match(offer(early.mirror, 'BURN-1').p, /To see the stop, press Start over/);
  await early.mirror.move('BURN-1', 'Done');
  assert.match(offer(early.mirror, 'BURN-1').p, /nothing was stopped/);
  assert.equal(offer(early.mirror, 'BURN-1').does, 'restart');

  // The cheapest approval runs out again at once: the page must not claim a second refused Done.
  const cheap = await open();
  await cheap.mirror.runAgent('BURN-1');
  await cheap.mirror.move('BURN-1', 'Done');
  await cheap.invoke('approve', { id: (await cheap.pending('BURN-1')).id, amountUsd: 0.38 }, 'BURN-1');
  for (let i = 0; i < 4 && cheap.mirror.look('BURN-1').budget.verdict !== 'over'; i += 1) await cheap.mirror.runAgent('BURN-1');
  while (!cheap.mirror.look('BURN-1').budget.pendingIncreases) await cheap.mirror.runAgent('BURN-1');
  assert.match(offer(cheap.mirror, 'BURN-1').h, /Stopped again/);

  // A $0 limit is a rule, not an overspend.
  const zero = await open();
  assert.equal((await zero.invoke('setBudget', { budgetUsd: 0 }, 'BURN-4')).ok, true);
  assert.match(offer(zero.mirror, 'BURN-4').p, /limit is \$0\.00/);
  assert.match(zero.mirror.look('BURN-4').comments.at(-1)?.text || '', /AI budget on BURN-4 is \$0\.00, so an agent may not spend on it/);
});

test('mirror: tickets are required and the rule is on, so without its reservation the same call is refused', async () => {
  const { mirror, invoke } = await open();
  assert.equal((await invoke('getDashboard')).settings.ticketsRequired, true);
  await invoke('setBudget', { budgetUsd: 1 }, 'BURN-4');
  await mirror.runAgent('BURN-4');
  assert.deepEqual(mirror.look('BURN-4').log.filter((e) => e.t !== 'say').map((e) => e.t), ['reserved', 'ran', 'ran']);
  // A project cap with nothing left to reserve: the reservation is refused and the hook denies the work.
  const capped = await open();
  await capped.invoke('setBudget', { budgetUsd: 1 }, 'BURN-4');
  assert.equal((await capped.invoke('setProjectCap', { projectKey: 'BURN', capUsd: 100 }, 'BURN-4')).ok, true);
  await capped.invoke('setProjectCap', { projectKey: 'BURN', capUsd: 0 }, 'BURN-4');
  await capped.mirror.runAgent('BURN-4');
  assert.ok(!capped.mirror.look('BURN-4').log.some((e) => e.t === 'ran'));
  assert.equal(capped.mirror.look('BURN-4').budget.spentUsd, 0);
});

test('mirror: a last step that costs more than could be reserved is held, and a person has a way on', async () => {
  const { mirror, invoke, pending } = await open();
  await mirror.runAgent('BURN-1');
  await invoke('approve', { id: (await pending('BURN-1')).id, amountUsd: 0.45 }, 'BURN-1'); // room for Edit and part of Bash
  await mirror.runAgent('BURN-1');
  const x = mirror.look('BURN-1');
  assert.deepEqual([x.finished, x.budget.spentUsd, x.budget.heldUsd, x.budget.verdict, offer(mirror, 'BURN-1').does], [true, 2.45, 0.03, 'over', 'approve']);
  await invoke('approve', { id: x.request.id }, 'BURN-1');
  assert.deepEqual([offer(mirror, 'BURN-1').does, offer(mirror, 'BURN-1').label], ['confirm', 'Confirm $0.03']);
  assert.equal(await mirror.move('BURN-1', 'Done'), false);
  assert.equal((await invoke('confirmSpend', { amountUsd: 0.03 }, 'BURN-1')).ok, true);
  assert.equal(offer(mirror, 'BURN-1').does, 'Done');
  assert.equal(await mirror.move('BURN-1', 'Done'), true);
});
