// Plays the guided demo on the public mirror (#demo) in a real browser: refused, counted, moved, removed. Mirror only.
// Usage: npm --prefix static run build:mirror && node scripts/demo-check.mjs [https://deployed-mirror/]       env SHOTS: folder for screenshots
import assert from 'node:assert';
import path from 'node:path';
import { eachAtOnce, launch, serve } from './browser.mjs';

const { url, close } = process.argv[2] ? { url: process.argv[2], close() {} } : await serve('static/mirror/dist');
const browser = await launch();
try {
  await eachAtOnce(Object.entries({ desktop: [1440, 900, 'light'], dark: [1280, 800, 'dark'], phone: [390, 844, 'light'] }), async ([name, [width, height, colorScheme]]) => {
    const page = await (await browser.newContext({ viewport: { width, height }, colorScheme })).newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    const demo = page.frameLocator('iframe.dash').locator('.demo');
    const shot = async (k) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await demo.screenshot({ path: path.join(process.env.SHOTS, `demo-${name}-${k}.png`) }); } };
    const opened = Date.now();
    await page.goto(`${url}#demo`);
    await demo.locator('.said li.stop', { hasText: 'reported $0.01 vs verified provider usage $4.50' }).waitFor({ timeout: 8000 });
    console.log(`${name}: refusal on screen after ${Date.now() - opened} ms, no click`);
    await shot('1-refused');
    await demo.getByRole('button', { name: 'Count the $4.49 and move it again' }).click();
    await demo.locator('.said li.go', { hasText: 'Moved to Done' }).waitFor({ timeout: 8000 });
    assert.equal(await demo.locator('.said li').count(), 2, 'both answers stay on screen');
    await shot('2-moved');
    assert.ok(await page.frameLocator('iframe.dash').locator('html').evaluate((e) => e.scrollWidth <= e.clientWidth), 'no sideways scroll');
    await demo.getByRole('button', { name: 'Remove the demo' }).click();
    await demo.getByText('is deleted').waitFor({ timeout: 8000 });
    await demo.getByRole('button', { name: 'Run the demo' }).click();
    await demo.locator('.said li.stop').waitFor({ timeout: 8000 });
    await shot('3-again');
    assert.deepEqual(problems, []);
  });
  console.log('DEMO CHECK PASS');
} finally { await browser.close(); close(); }
