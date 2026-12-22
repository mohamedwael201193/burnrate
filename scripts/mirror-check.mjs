// Plays the public demo mirror in a real browser the way a visitor would, and fails on anything that does not hold.
// Checks the mirror only: it proves nothing about live Jira.
//
// Usage: npm --prefix static run build:mirror && node scripts/mirror-check.mjs            (serves static/mirror/dist)
//        node scripts/mirror-check.mjs https://…                                          (the deployed page)
//        env PW_DIR: playwright-core install dir with its browsers/ (default ~/.cache/burnrate-pw); SHOTS: folder for screenshots.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PW_DIR = process.env.PW_DIR || path.join(process.env.HOME || '', '.cache', 'burnrate-pw');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(PW_DIR, 'browsers');
const { chromium } = createRequire(path.join(PW_DIR, 'noop.js'))('playwright-core');
const SHOTS = process.env.SHOTS;

let url = process.argv[2];
let server;
if (!url) {
  const dist = path.join(ROOT, 'static', 'mirror', 'dist');
  const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
  server = http.createServer((req, res) => {
    let f = path.join(dist, path.normalize(new URL(req.url, 'http://x').pathname));
    if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' });
    return res.end(fs.readFileSync(f));
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  url = `http://127.0.0.1:${server.address().port}/`;
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const SIZES = { desktop: [1440, 900, 'light'], laptop: [1280, 720, 'dark'], tablet: [820, 1180, 'light'], phone: [390, 844, 'light'] };
try {
  for (const [name, [width, height, colorScheme]] of Object.entries(SIZES)) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme });
    const page = await ctx.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    const shot = async (k) => { if (SHOTS) { await page.waitForTimeout(1700); await page.screenshot({ path: path.join(SHOTS, `mirror-${name}-${k}.png`) }); } };
    const lit = page.locator('.key.lit');
    const says = (re) => page.locator('.say-it').filter({ hasText: re }).waitFor({ timeout: 8000 });
    const press = async (label) => { await page.locator('.key.lit:enabled', { hasText: label }).click({ timeout: 8000 }); };
    const panel = page.frameLocator('iframe.panel-frame');
    const fits = async (when) => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `no sideways scroll ${when}`);
      const low = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.key')].map((k) => k.getBoundingClientRect().bottom + window.scrollY)));
      assert.ok(low <= height, `all three keys are on the first screen ${when}: ${low} of ${height}`);
    };

    // The story. The stop plays by itself; then refused, approved, resumed, Done.
    await page.goto(url);
    assert.match(await page.locator('.top').innerText(), /SAMPLE data, not live Jira/);
    const opened = Date.now();
    await says(/Agent stopped\./);
    assert.ok(Date.now() - opened < 5000, 'the stop is on screen within five seconds, with no click');
    await page.locator('.proof .call.denied', { hasText: 'This tool call is denied.' }).waitFor();
    await panel.locator('.dp-big', { hasText: '$2.37' }).waitFor();
    await panel.locator('.stopped', { hasText: 'Agent stopped before Edit' }).waitFor();
    await fits('when stopped');
    await shot('1-stopped');
    await press('Move to Done');
    await page.locator('.jira-no', { hasText: 'BURN-1 has spent $2.37 of its $2.00 AI budget' }).waitFor();
    await fits('when refused');
    await shot('2-refused');
    await press('Approve +$1.00');
    await page.locator('.paper', { hasText: 'Increase approved' }).waitFor();
    await says(/You approved \+\$1\.00/);
    await panel.locator('.ans', { hasText: 'Done gate: allowed' }).waitFor();
    await fits('when approved');
    if (SHOTS) await page.waitForTimeout(1200);
    await shot('3-approved');
    await press('Let it continue');
    await says(/Work finished\..*\$2\.48 of \$3\.00/s);
    await press('Move to Done');
    await says(/BURN-1 is Done at \$2\.48 of \$3\.00/);
    await shot('4-done');
    await press('See the dashboard');
    const dash = page.frameLocator('iframe.dash');
    await dash.getByText('Nothing is waiting for you').waitFor();
    await shot('5-dashboard');
    await page.getByRole('tab', { name: 'Panel on the ticket' }).click();
    await panel.locator('.dp-big').waitFor({ timeout: 300 }); // already loaded: a tab never waits
    await shot('6-panel');

    // A ticket nobody has touched: the same first click a judge makes in Jira.
    await page.goto(`${url}#BURN-4`);
    await panel.getByRole('button', { name: 'Load sample' }).click();
    await panel.locator('.ans.no').nth(2).waitFor(); // all three refuse unasked
    await panel.locator('.ask .btn.primary').click();
    await panel.locator('.ans:not(.no)').nth(2).waitFor(); // and turn around after the approval
    await panel.getByRole('button', { name: 'Clear sample' }).click();
    await panel.getByRole('button', { name: 'Load sample' }).waitFor();

    // Every dashboard tab opens, and Setup can make its secret.
    await page.goto(`${url}#dashboard`);
    for (const tab of ['Issues', 'Activity', 'Setup']) await dash.getByRole('tab', { name: tab }).click();
    await dash.getByRole('button', { name: 'Generate install secret' }).click();
    await dash.getByRole('button', { name: 'Rotate secret' }).waitFor();

    // A reload keeps the state; starting over does not.
    await page.reload();
    await page.goto(`${url}#BURN-1`);
    await says(/BURN-1 is Done/);
    await page.getByRole('button', { name: 'Start over' }).click();
    await says(/Agent stopped\./);
    // A double-click is one step, and the keyboard works the keys.
    await page.locator('.key.lit').dblclick();
    await says(/Done refused\./);
    assert.equal(await lit.count(), 1);
    await lit.focus();
    await page.keyboard.press('Enter');
    await says(/Gate open\./);
    await fits('at the end');
    assert.deepEqual(problems, []);
    console.log(`ok ${name} ${width}x${height} ${colorScheme}`);
    await ctx.close();
  }
  // The widths between: nothing on the road covers the readout or leaves the screen.
  for (const [width, height] of [[320, 640], [360, 740], [821, 1100], [1024, 768], [1180, 820], [1920, 1080], [2560, 1440]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(url);
    await page.locator('.call-tag em').waitFor();
    await page.waitForTimeout(900);
    const [read, tag, usd] = await Promise.all(['.road-of', '.call-tag', '.road-usd'].map((q) => page.locator(q).boundingBox()));
    const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    assert.ok(read.x + read.width <= width && tag.x >= 0 && apart(read, tag) && apart(usd, tag), `the road is readable at ${width}x${height}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `no sideways scroll at ${width}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `width-${width}.png`) });
    await page.close();
  }
  console.log('ok seven more widths');
  // Reduced motion: no opening drive, straight to the stop.
  const still = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await still.goto(url);
  await still.locator('.say-it h1', { hasText: 'Agent stopped.' }).waitFor({ timeout: 3000 });
  console.log('ok reduced motion');
  console.log(`mirror check passed: ${url}`);
} finally {
  await browser.close();
  server?.close();
}
