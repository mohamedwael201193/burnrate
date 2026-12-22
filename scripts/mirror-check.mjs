// Plays the public demo mirror in a real browser the way a visitor would, and fails on anything that does not hold.
// Checks the mirror only: it proves nothing about live Jira.
//
// Usage: npm --prefix static run build:mirror && node scripts/mirror-check.mjs            (serves static/mirror/dist)
//        node scripts/mirror-check.mjs https://…                                          (the deployed page)
//        env PW_DIR: playwright-core install dir with its browsers/ (default /var/tmp/pw); SHOTS: folder for screenshots.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PW_DIR = process.env.PW_DIR || '/var/tmp/pw';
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
const SIZES = { desktop: [1440, 900, 'light'], laptop: [1100, 800, 'dark'], phone: [390, 844, 'light'] };
try {
  for (const [name, [width, height, colorScheme]] of Object.entries(SIZES)) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme });
    const page = await ctx.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    const shot = async (k) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, `mirror-${name}-${k}.png`) }); } };
    const next = page.locator('.guide-act .btn.primary');
    const says = (re) => page.locator('.guide h2').filter({ hasText: re }).waitFor({ timeout: 8000 });
    const press = async (label) => { await page.locator('.guide-act .btn.primary:enabled', { hasText: label }).click({ timeout: 8000 }); };
    const panel = page.frameLocator('iframe.panel-frame');

    // The story: denied, refused, approved, resumed, Done.
    await page.goto(url);
    assert.match(await page.locator('.intro').innerText(), /Not live Jira/);
    await panel.locator('.dp-big', { hasText: '$2.37' }).waitFor();
    await shot('1-start');
    await press('Run the agent');
    await page.locator('.call.denied', { hasText: 'Denied by the Burnrate hook' }).waitFor();
    await panel.locator('.stopped', { hasText: 'Agent stopped before Edit' }).waitFor();
    await press('Move to Done');
    await page.locator('.refusal', { hasText: 'BURN-1 has spent $2.37 of its $2.00 AI budget' }).waitFor();
    await shot('2-refused');
    await press('Show me the request');
    await panel.locator('.ask .btn.primary').click();
    await says(/You approved \+\$1\.00/);
    await panel.locator('.ans', { hasText: 'Done gate: allowed' }).waitFor();
    await shot('3-approved');
    await press('Let the agent continue');
    await says(/finished at \$2\.48 of \$3\.00/);
    await press('Move to Done');
    await says(/BURN-1 is Done at \$2\.48 of \$3\.00/);
    await shot('4-done');
    await press('See it on the dashboard');
    const dash = page.frameLocator('iframe.dash');
    await dash.getByText('Nothing is waiting for you').waitFor();
    await shot('5-dashboard');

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
    await says(/It spent \$2\.37 of the \$2\.00/);

    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, 'no sideways scroll');
    assert.equal(await next.count(), 1);
    assert.deepEqual(problems, []);
    console.log(`ok ${name} ${width}x${height} ${colorScheme}`);
    await ctx.close();
  }
  console.log(`mirror check passed: ${url}`);
} finally {
  await browser.close();
  server?.close();
}
