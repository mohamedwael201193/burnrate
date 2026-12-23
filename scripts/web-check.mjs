// Plays the public site in a real browser the way a visitor would, and fails on anything that does not hold: the story on
// Home, the guided demo, every view, the old links, and that nothing is a native select, too small, or wider than the screen.
// Checks the web page only: it proves nothing about live Jira.
//
// Usage: npm --prefix static run build:web && node scripts/pages.mjs && node scripts/web-check.mjs     (serves static/landing)
//        node scripts/web-check.mjs https://…                                                          (the deployed site)
//        env PW_DIR, CHROME: see browser.mjs; SHOTS: folder for screenshots.
import assert from 'node:assert';
import path from 'node:path';
import { eachAtOnce, launch, overlaps, serve } from './browser.mjs';

const SHOTS = process.env.SHOTS;
const { url, close } = process.argv[2] ? { url: process.argv[2].replace(/\/?$/, '/'), close() {} } : await serve('static/landing');
const browser = await launch();
const NAMES = ['Home', 'Issues', 'Gates & Demo', 'Activity & Ledger', 'Proof & Judges', 'Setup & MCP'];
const SIZES = { desktop: [1440, 900, 'light'], laptop: [1280, 720, 'dark'], tablet: [820, 1180, 'light'], phone: [390, 844, 'light'], small: [340, 700, 'dark'] };

const open = async ([width, height, colorScheme = 'light'], more = {}) => {
  const page = await (await browser.newContext({ viewport: { width, height }, colorScheme, ...more })).newPage();
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) page.problems.push(`${r.status()} ${r.url()}`); });
  return page;
};
// What must hold on every screen.
const sound = async (page, where) => {
  const bad = await page.evaluate(() => {
    const small = [];
    const walk = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement;
      if (!n.textContent.trim() || e.closest('svg, .sr')) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 1 && r.height > 1 && parseFloat(getComputedStyle(e).fontSize) < 13) small.push(`${getComputedStyle(e).fontSize} ${n.textContent.trim().slice(0, 30)}`);
    }
    return { small, wide: document.documentElement.scrollWidth - window.innerWidth, selects: document.querySelectorAll('select').length, h1: [...document.querySelectorAll('#app h1')].length };
  });
  assert.deepEqual(bad, { small: [], wide: 0, selects: 0, h1: 1 }, where);
};

const jobs = Object.entries(SIZES).map(([name, size]) => async () => {
  const page = await open(size);
  const shot = async (k) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: path.join(SHOTS, `web-${name}-${k}.png`) }); } };
  const says = (re) => page.locator('.head h1').filter({ hasText: re }).waitFor({ timeout: 9000 });
  const press = (label) => page.locator('.next:enabled', { hasText: label }).click({ timeout: 8000 });
  // Every figure on the road, on every frame from the first: always one the ledger holds, never one in between.
  await page.addInitScript(() => {
    window.figures = new Set();
    (function f() { document.querySelectorAll('.road-usd').forEach((e) => window.figures.add(e.textContent)); requestAnimationFrame(f); })();
  });
  await page.goto(`${url}#/app`);
  const opened = Date.now();
  await says(/^Agent stopped\.$/);
  assert.ok(Date.now() - opened < 6000, 'the stop is on screen within six seconds, with no click');
  await page.locator('.answer .denied', { hasText: 'This tool call is denied.' }).waitFor();
  assert.ok(await page.getByText('SAMPLE data, not live Jira').locator('visible=true').count(), 'labelled as sample data');
  await sound(page, `home at ${name}`);
  if (name === 'desktop' || name === 'laptop') {
    const low = await page.evaluate(() => document.querySelector('.metrics').getBoundingClientRect().bottom);
    assert.ok(low <= size[1] + (name === 'laptop' ? 90 : 0), `Home fits the first screen at ${name}: ${Math.round(low)} of ${size[1]}`);
  }
  await shot('home');
  await press('Move to Done');
  await page.locator('.jira-no', { hasText: 'BURN-1 has spent $2.37 of its $2.00 AI budget' }).waitFor();
  await press('Approve +$1.00');
  await page.locator('.paper', { hasText: 'Increase approved' }).waitFor();
  for (let i = 0; i < 12; i += 1) { // while the paper feeds, and after the stamp
    assert.deepEqual(await overlaps(page, '.paper', '.paper-h, .paper dl > div, .stamp'), [], `nothing on the receipt overlaps, sample ${i}`);
    await page.waitForTimeout(130);
  }
  await shot('approved');
  await press('Let it continue');
  await says(/^Work finished\.$/);
  await press('Move to Done');
  await says(/^Ticket closed\.$/);
  assert.equal(await page.locator('.five .done').count(), 5, 'all five steps are done');
  assert.deepEqual(await page.evaluate(() => [...window.figures]), ['$2.37', '$2.48']);
  await shot('closed');
  // Every view opens from the menu, with its own address and title.
  for (const v of NAMES.slice(1)) {
    await page.locator('.nav').getByText(v, { exact: true }).click();
    await page.waitForFunction((t) => document.title.startsWith(t), v);
    await page.waitForTimeout(450);
    await sound(page, `${v} at ${name}`);
    await shot(v.toLowerCase().replace(/\W+/g, '-'));
  }
  await page.goBack();
  await page.waitForFunction((t) => document.title.startsWith(t), 'Proof & Judges');
  assert.deepEqual(page.problems, []);
  await page.context().close();
  console.log(`ok ${name} ${size.join(' ')}`);
});

// The guided demo from its own link: refused with no click, counted, moved, removed, and run again.
for (const [name, size] of [['desktop', SIZES.desktop], ['phone', SIZES.phone]]) {
  jobs.push(async () => {
    const page = await open(size);
    await page.goto(`${url}#/app/gates/run`);
    const demo = page.locator('.demo');
    await demo.locator('.said li.stop', { hasText: 'reported $0.01 vs verified provider usage $4.50' }).waitFor({ timeout: 9000 });
    if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, `web-${name}-demo.png`) }); }
    await demo.getByRole('button', { name: 'Count the $4.49 and move it again' }).click();
    await demo.locator('.said li.go', { hasText: 'Moved to Done' }).waitFor({ timeout: 8000 });
    assert.equal(await demo.locator('.said li').count(), 2, 'both answers stay on screen');
    await sound(page, `demo at ${name}`);
    await demo.getByRole('button', { name: 'Remove the demo' }).click();
    await demo.getByText('is deleted').waitFor({ timeout: 8000 });
    await demo.getByRole('button', { name: 'Run the demo' }).click();
    await demo.locator('.said li.stop').waitFor({ timeout: 8000 });
    assert.deepEqual(page.problems, []);
    await page.context().close();
    console.log(`ok guided demo ${name}`);
  });
}

// The drawer: a link opens it, a person decides in it, Escape closes it.
jobs.push(async () => {
  const page = await open(SIZES.desktop);
  await page.goto(`${url}#/app/issues/BURN-1`);
  const box = page.getByRole('dialog');
  await box.locator('.dp-big', { hasText: '$2.37' }).waitFor();
  await box.getByRole('button', { name: 'Approve +$1.00' }).click();
  await box.locator('.pr', { hasText: 'Increase approved' }).waitFor();
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'detached' });
  assert.equal(new URL(page.url()).hash, '#/app/issues');
  // Setup makes, shows and removes its secret.
  await page.goto(`${url}#/app/setup`);
  await page.getByRole('button', { name: 'Make a secret for BURN' }).click();
  await page.getByText('Agent secret for BURN. Keep it out of git').waitFor();
  await page.getByRole('button', { name: 'Remove' }).first().click();
  await page.getByRole('button', { name: 'Make a secret for BURN' }).waitFor();
  // A reload keeps the state; starting over does not.
  await page.goto(`${url}#/app`);
  await page.reload();
  await page.locator('.head h1', { hasText: 'Gate open.' }).waitFor();
  await page.getByRole('button', { name: 'Start over' }).first().click();
  await page.locator('.head h1', { hasText: 'Agent stopped.' }).waitFor({ timeout: 9000 });
  // A double-click is one step.
  await page.locator('.next').dblclick();
  await page.locator('.head h1', { hasText: 'Done refused.' }).waitFor();
  assert.deepEqual(page.problems, []);
  await page.context().close();
  console.log('ok drawer, setup, start over');
});

// Old links end where their content went, the landing opens the app in place, and Back returns.
jobs.push(async () => {
  const page = await open(SIZES.desktop);
  for (const [from, hash] of [['demo/', '#/app'], ['demo/#demo', '#/app/gates/run'], ['demo/#BURN-2', '#/app/issues/BURN-2'], ['proof.html', '#/app/proof'], ['proof.html#gate-session', '#/app/proof/gate-session'], ['judges.html', '#/app/proof/judges'], ['app', '#/app'], ['app/setup', '#/app/setup']]) {
    await page.goto('about:blank');
    await page.goto(url + from);
    await page.waitForFunction((h) => location.pathname === '/' && location.hash === h, hash, { timeout: 8000 });
    await page.locator('#app h1').first().waitFor();
  }
  await page.goto(url);
  await page.getByRole('link', { name: 'Play the demo' }).first().click();
  await page.locator('.road').waitFor();
  assert.equal(await page.locator('#site').isVisible(), false);
  await page.goBack();
  await page.getByRole('heading', { level: 1, name: /Put the agent/ }).waitFor();
  assert.equal(await page.locator('#app').isVisible(), false);
  for (const f of ['privacy.html', 'support.html', 'burnrate-setup.mjs', 'burnrate-hook.mjs', 'burnrate-gate.mjs', 'provider-receipt.mjs', 'v4-live.json', 'provider-live.json', 'foundation-live.json', 'gate-session.json', 'coding-session.json', 'billing-session.json']) assert.equal((await fetch(url + f, { redirect: 'manual' })).status, 200, f);
  assert.deepEqual(page.problems, []);
  await page.context().close();
  console.log('ok old links, landing to app and back, downloads');
});

// Reduced motion: no opening drive, straight to the stop.
jobs.push(async () => {
  const page = await open(SIZES.desktop, { reducedMotion: 'reduce' });
  await page.goto(`${url}#/app`);
  await page.locator('.head h1', { hasText: 'Agent stopped.' }).waitFor({ timeout: 4000 });
  await page.context().close();
  console.log('ok reduced motion');
});

try {
  await eachAtOnce(jobs, (job) => job(), 5);
  console.log(`web check passed: ${url}`);
} finally {
  await browser.close();
  close();
}
