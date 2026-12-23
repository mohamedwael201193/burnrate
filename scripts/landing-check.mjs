// Opens the landing page in a real browser and fails if a section link lands under the sticky header, if the deck ever
// shows an amount that is not a running total of its requests, or if anything on the receipt overlaps.
//
// Usage: node scripts/landing-check.mjs            (serves static/landing)
//        node scripts/landing-check.mjs https://…  (the deployed page)
//        env PW_DIR: playwright-core install dir with its browsers/ (default ~/.cache/burnrate-pw); SHOTS: folder for screenshots.
import assert from 'node:assert';
import path from 'node:path';
import { eachAtOnce, launch, overlaps, serve } from './browser.mjs';

const SHOTS = process.env.SHOTS;
const { url, close } = process.argv[2] ? { url: process.argv[2], close() {} } : await serve('static/landing');
const browser = await launch();
try {
  await eachAtOnce([[1920, 842], [1440, 900], [1280, 720], [820, 1180], [390, 844], [360, 740]], async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const shot = async (k) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `landing-${width}-${k}.png`) }); };
    await page.goto(url);
    // A status label once took the chart's absolute position and covered the first screen: each one stays in its own row.
    const strays = await page.evaluate(() => [...document.querySelectorAll('.rows .st')].filter((e) => {
      const [a, b] = [e.getBoundingClientRect(), e.closest('li').getBoundingClientRect()];
      return a.top < b.top - 1 || a.bottom > b.bottom + 1;
    }).map((e) => e.textContent));
    assert.deepEqual(strays, [], `status labels outside their row at ${width}`);
    // Every in-page link on the page, opened as a link from elsewhere would open it.
    const anchors = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="#"]')].map((a) => a.hash))].filter((h) => h !== '#top'));
    assert.ok(anchors.length >= 4);
    for (const hash of anchors) {
      await page.goto('about:blank');
      await page.goto(url + hash);
      await page.waitForTimeout(1900);
      const { gap, heading } = await page.evaluate((h) => {
        const el = document.querySelector(h).querySelector('h2');
        return { gap: el.getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom, heading: el.textContent };
      }, hash);
      assert.ok(gap >= 16 && gap <= 110, `${hash} at ${width}x${height}: "${heading}" sits ${Math.round(gap)}px below the header`);
      await shot(hash.slice(1));
    }
    // The deck, sampled on every frame while the page scrolls through it.
    await page.goto('about:blank');
    await page.goto(url);
    await page.evaluate(() => {
      window.seen = new Set();
      (function f() { document.querySelectorAll('[data-money]').forEach((e) => window.seen.add(e.textContent)); requestAnimationFrame(f); })();
    });
    const end = await page.evaluate(() => document.querySelector('#receipt').getBoundingClientRect().top + window.scrollY);
    for (let y = 0; y < end; y += 220) { await page.mouse.wheel(0, 220); await page.waitForTimeout(110); }
    await page.waitForTimeout(2200);
    const real = ['$0.00', '$0.31', '$0.73', '$1.01', '$1.56', '$1.93', '$2.37'];
    const odd = (await page.evaluate(() => [...window.seen])).filter((v) => !real.includes(v));
    assert.deepEqual(odd, [], `only real running totals at ${width}`);
    // The receipt, from the first line of paper to the settled stamp.
    await page.evaluate(() => document.querySelector('#pr').scrollIntoView({ block: 'start' }));
    await page.locator('#pr[data-s="done"]').waitFor({ timeout: 8000 });
    await page.locator('#again').click();
    for (let i = 0; i < 18; i += 1) {
      assert.deepEqual(await overlaps(page, '.pr-paper', '.pr-paper > p, .pr-paper dl > div, .pr-stamp, .pr-bars'), [], `receipt at ${width}`);
      await page.waitForTimeout(190);
    }
    await page.locator('.pr-paper').scrollIntoViewIfNeeded();
    await shot('printed');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `no sideways scroll at ${width}`);
    await page.close();
    console.log(`ok ${width}x${height}: ${anchors.join(' ')}`);
  });
  console.log(`landing check passed: ${url}`);
} finally {
  await browser.close();
  close();
}
