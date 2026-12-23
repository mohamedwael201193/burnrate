// DEV ONLY. Screenshots, NOT Forge. Never part of the Forge bundle.
// 26 shots, all asserted:
//  - 24 harness shots: starts scripts/local-harness.mjs on 127.0.0.1:4748 against a fresh temp data dir seeded
//    from docs/evidence/local-recording.json (real recorded numbers, nothing invented). Dashboard tabs and
//    issue panels at desktop, mobile, dark and in-between sizes. Each asserts the harness banner text.
//  - 2 landing shots: static/landing/index.html opened from file:// (no harness). Desktop 1280x800 and mobile
//    390x844 at dpr 2. Scrolled to the bottom and back first so scroll reveals run. Each asserts the text
//    "Sample scenario" instead of the banner.
// Every shot: no horizontal overflow, no console or page errors, no visible text under 12px, settle 2000ms before the
// capture (meters and the receipt settle by then). The Approve flow runs last, after the harness shots, and mutates only the temp store.
// The repo's .build/local is never touched.
//
// Usage: node scripts/screens.mjs            (env PW_DIR: playwright-core install dir, default /var/tmp/pw)
// Output: docs/screens/local-recording-<name>-<desktop|mobile>.png (harness)
//         docs/screens/landing-<desktop|mobile>.png (landing)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyLedger } from '../src/budget.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4748;
const BASE = `http://127.0.0.1:${PORT}`;
const BANNER = 'Local harness: production code, Jira edges faked, SAMPLE data badged. Not a live Forge site.'; // ShimBanner in static/shared/lib.jsx
const OUT = path.join(ROOT, 'docs', 'screens');
const EVIDENCE = path.join(ROOT, 'docs', 'evidence', 'local-recording.json');
const HARNESS = path.join(ROOT, 'scripts', 'local-harness.mjs');
const LANDING = path.join(ROOT, 'static', 'landing', 'index.html');
const LANDING_TEXT = 'Sample scenario';
const MIN_FONT_PX = 12;
const SETTLE_MS = 2000;

const PW_DIR = process.env.PW_DIR || '/var/tmp/pw';
if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = `${PW_DIR}/browsers`;
const require = createRequire(path.join(PW_DIR, 'noop.js'));
const { chromium } = require('playwright-core');

const VIEWS = {
  desktop: { size: { width: 1280, height: 800 }, panel: { width: 420, height: 800 }, deviceScaleFactor: 1, isMobile: false },
  mobile: { size: { width: 390, height: 844 }, panel: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true },
};

// Seed exactly what the recording recorded. Only the shape changes (emptyLedger defaults + updatedAt), no numbers.
function seed(dir) {
  const ev = JSON.parse(fs.readFileSync(EVIDENCE, 'utf8'));
  const store = {};
  for (const [key, ledger] of Object.entries(ev.ledgers)) {
    const last = ledger.events?.at(-1);
    store[key] = { ...emptyLedger(key), ...ledger, updatedAt: last?.at ?? null };
  }
  const issues = {};
  for (const [key, i] of Object.entries(ev.issues)) issues[key] = { summary: i.summary, status: i.status, visible: true, editable: true };
  fs.writeFileSync(path.join(dir, 'store.json'), JSON.stringify(store, null, 1));
  fs.writeFileSync(path.join(dir, 'issues.json'), JSON.stringify(issues, null, 1));
}

async function waitForHarness(child, logs) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`harness exited early: ${logs.join('')}`);
    try { const r = await fetch(`${BASE}/`); if (r.ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`harness did not answer on ${BASE}: ${logs.join('')}`);
}

async function postValidate() {
  const r = await fetch(`${BASE}/validate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ issue: { key: 'BURN-1' } }) });
  return `${r.status} ${await r.text()}`;
}

// Runs in the page. Every element that directly holds visible text and is set smaller than `min` px, as "tag.class 11px "text"".
function smallText(min) {
  const found = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    const text = node.textContent.trim();
    if (!text || !el || found.has(el) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) continue;
    const css = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const hidden = css.display === 'none' || css.visibility !== 'visible' || box.width <= 1 || box.height <= 1; // <=1px: screen-reader-only
    if (hidden || parseFloat(css.fontSize) >= min) continue;
    found.set(el, `${el.tagName.toLowerCase()}.${el.getAttribute('class') || ''} ${css.fontSize} "${text.slice(0, 30)}"`);
  }
  return [...found.values()];
}

const failures = [];
let shotCount = 0;

// Options:
//   route   harness path appended to BASE (default for harness shots)
//   url     full URL to open instead of BASE + route (landing: file:// URL)
//   file    output file name inside docs/screens (default local-recording-<name>-<view>.png)
//   expect  text that must be on the page (default: the harness BANNER)
//   scrollReveal  scroll to the bottom and back to the top before the settle wait, so scroll reveals run
async function shoot(browser, { name, view, route, url, file: fileName, expect: expectText = BANNER, scrollReveal = false, action, firstScreen, colorScheme = 'light', width }) {
  const v = VIEWS[view];
  const isPanel = name.startsWith('panel');
  const base = isPanel ? v.panel : v.size;
  const ctx = await browser.newContext({ viewport: width ? { ...base, width } : base, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, colorScheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if ((m.location()?.url || '').endsWith('/favicon.ico')) return;
    errors.push(`console: ${m.text()}`);
  });
  const file = path.join(OUT, fileName || `local-recording-${name}-${view}.png`);
  const problems = [];
  try {
    await page.goto(url || `${BASE}${route}`, { waitUntil: 'networkidle' });
    if (firstScreen) {
      // The named controls must be fully inside the first viewport, before any scrolling.
      await page.waitForTimeout(600);
      const vh = (isPanel ? v.panel : v.size).height;
      for (const label of firstScreen) {
        const box = await page.getByRole('button', { name: label }).or(page.getByRole('link', { name: label })).first().boundingBox().catch(() => null);
        if (!box) problems.push(`first-screen control not found: ${label}`);
        else if (box.y < 0 || box.y + box.height > vh) problems.push(`first-screen control "${label}" at y=${Math.round(box.y)}..${Math.round(box.y + box.height)} outside viewport height ${vh}`);
      }
    }
    if (action) await action(page, problems);
    if (scrollReveal) {
      await page.evaluate(async () => {
        const max = document.documentElement.scrollHeight;
        for (let y = 0; y <= max; y += 400) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 80));
        }
        window.scrollTo(0, document.documentElement.scrollHeight);
        await new Promise((r) => setTimeout(r, 300));
        window.scrollTo(0, 0);
      });
    }
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(SETTLE_MS);
    const text = await page.evaluate(() => document.body.innerText);
    if (!text.includes(expectText)) problems.push(`expected text missing: "${expectText}"`);
    const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    if (sw > cw) problems.push(`horizontal overflow scrollWidth ${sw} > clientWidth ${cw}`);
    const small = await page.evaluate(smallText, MIN_FONT_PX);
    if (small.length) problems.push(`${small.length} text element(s) under ${MIN_FONT_PX}px: ${small.slice(0, 5).join(', ')}`);
    if (errors.length) problems.push(`${errors.length} console/page error(s): ${errors.join(' | ')}`);
    await page.screenshot({ path: file, fullPage: true });
    shotCount += 1;
    const status = problems.length ? 'FAIL' : 'PASS';
    console.log(`${status} ${name}-${view} width=${cw} scroll=${sw} -> ${path.relative(ROOT, file)}${problems.length ? ` :: ${problems.join('; ')}` : ''}`);
    if (problems.length) failures.push(`${name}-${view}`);
  } catch (e) {
    console.log(`FAIL ${name}-${view} :: ${e.message.split('\n')[0]}`);
    failures.push(`${name}-${view}`);
  } finally {
    await ctx.close();
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const dir = fs.mkdtempSync(path.join('/var/tmp', 'burnrate-screens-'));
  const logs = [];
  const child = spawn(process.execPath, [HARNESS, '--port', String(PORT)], {
    cwd: ROOT,
    env: { ...process.env, HARNESS_DIR: dir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => logs.push(d.toString()));
  child.stderr.on('data', (d) => logs.push(d.toString()));
  let browser;
  try {
    seed(dir);
    await waitForHarness(child, logs);
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined, args: ['--disable-dev-shm-usage', '--allow-file-access-from-files'] });

    const dash = (tab) => async (page) => { await page.getByRole('tab', { name: tab, exact: true }).click(); };
    await Promise.all(Object.keys(VIEWS).map(async (view) => {
      await shoot(browser, { name: 'dashboard-overview', view, route: '/dashboard/', action: dash('Overview') });
      await shoot(browser, { name: 'dashboard-issues', view, route: '/dashboard/', action: dash('Issues') });
      await shoot(browser, { name: 'dashboard-activity', view, route: '/dashboard/', action: dash('Activity') });
      await shoot(browser, { name: 'dashboard-setup', view, route: '/dashboard/', action: dash('Setup') });
      await shoot(browser, { name: 'panel-over', view, route: '/panel/?issue=BURN-1', firstScreen: [/^Approve \+/] });
      await shoot(browser, { name: 'panel-within', view, route: '/panel/?issue=BURN-3' });
    }));

    // Landing page: no harness, opened from file:// so it proves it renders without a server.
    for (const view of Object.keys(VIEWS)) {
      await shoot(browser, {
        name: 'landing',
        view,
        url: pathToFileURL(LANDING).href,
        file: `landing-${view}.png`,
        expect: LANDING_TEXT,
        scrollReveal: true,
        firstScreen: ['Play the demo', 'Judge guide'],
      });
    }

    // Dark theme, and the in-between widths.
    for (const tab of ['Overview', 'Issues', 'Activity', 'Setup']) {
      const name = `dashboard-${tab.toLowerCase()}`;
      await shoot(browser, { name, view: 'desktop', route: '/dashboard/', action: dash(tab), colorScheme: 'dark', file: `local-recording-${name}-dark.png` });
    }
    await shoot(browser, { name: 'panel-over', view: 'desktop', route: '/panel/?issue=BURN-1', colorScheme: 'dark', file: 'local-recording-panel-over-dark.png' });
    for (const width of [1024, 1440]) {
      await shoot(browser, { name: 'dashboard-overview', view: 'desktop', route: '/dashboard/', width, file: `local-recording-dashboard-overview-${width}.png` });
    }
    for (const width of [320, 360]) {
      await shoot(browser, { name: 'panel-over', view: 'desktop', route: '/panel/?issue=BURN-1', width, file: `local-recording-panel-over-${width}.png` });
    }

    // Approve last. The approval mutates the store, so re-seed before each viewport's approve.
    seed(dir);
    await shoot(browser, {
      name: 'overview-approved',
      view: 'desktop',
      route: '/dashboard/',
      action: async (page, problems) => {
        await page.getByRole('button', { name: /^Approve \+/ }).first().click({ timeout: 10000 });
        try {
          await page.getByText('Increase approved', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
        } catch { problems.push('receipt did not print after approve'); }
      },
    });
    let first = true;
    for (const view of Object.keys(VIEWS)) {
      seed(dir);
      if (first) console.log(`validate before approve: ${await postValidate()}`);
      await shoot(browser, {
        name: 'panel-approved',
        view,
        route: '/panel/?issue=BURN-1',
        action: async (page, problems) => {
          const btn = page.getByRole('button', { name: /^Approve \+/ }).first();
          await btn.click({ timeout: 10000 });
          try {
            await page.getByText('Within budget', { exact: true }).first().waitFor({ state: 'visible', timeout: 10000 });
          } catch { problems.push('"Within budget" chip did not appear after approve'); }
        },
      });
      if (first) console.log(`validate after approve: ${await postValidate()}`);
      first = false;
    }
  } catch (e) {
    console.log(`FAIL harness/setup :: ${e.message.split('\n')[0]}`);
    failures.push('setup');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((r) => { child.once('exit', r); setTimeout(() => { child.kill('SIGKILL'); r(); }, 3000).unref(); });
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`${shotCount} shot(s) written to ${path.relative(ROOT, OUT)}; ${failures.length ? `FAILED: ${failures.join(', ')}` : 'all assertions passed'}`);
  process.exitCode = failures.length ? 1 : 0;
}

main();
