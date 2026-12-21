// DEV ONLY. Local harness screenshots, NOT Forge. Never part of the Forge bundle.
// Starts scripts/local-harness.mjs on 127.0.0.1:4748 against a fresh temp data dir seeded from
// docs/evidence/local-recording.json (real recorded numbers, nothing invented), screenshots the dashboard and
// issue panel at desktop and mobile sizes, asserts banner text / no horizontal overflow / no console errors,
// and tests the Approve flow last. The repo's .build/local is never touched.
//
// Usage: node scripts/screens.mjs            (env PW_DIR: playwright-core install dir, default /var/tmp/pw)
// Output: .build/screens/local-recording-<name>-<desktop|mobile>.png
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { emptyLedger } from '../src/budget.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4748;
const BASE = `http://127.0.0.1:${PORT}`;
const BANNER = 'Local harness, recorded Claude Code spend. Not a live Forge site.';
const OUT = path.join(ROOT, '.build', 'screens');
const EVIDENCE = path.join(ROOT, 'docs', 'evidence', 'local-recording.json');
const HARNESS = path.join(ROOT, 'scripts', 'local-harness.mjs');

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

const failures = [];
let shotCount = 0;

async function shoot(browser, { name, view, route, action }) {
  const v = VIEWS[view];
  const isPanel = name.startsWith('panel');
  const ctx = await browser.newContext({ viewport: isPanel ? v.panel : v.size, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if ((m.location()?.url || '').endsWith('/favicon.ico')) return;
    errors.push(`console: ${m.text()}`);
  });
  const file = path.join(OUT, `local-recording-${name}-${view}.png`);
  const problems = [];
  try {
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
    if (action) await action(page, problems);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => document.body.innerText);
    if (!text.includes(BANNER)) problems.push('banner text missing');
    const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    if (sw > cw) problems.push(`horizontal overflow scrollWidth ${sw} > clientWidth ${cw}`);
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
    browser = await chromium.launch({ headless: true, args: ['--disable-dev-shm-usage'] });

    const dash = (tab) => async (page) => { await page.getByRole('tab', { name: tab, exact: true }).click(); };
    for (const view of Object.keys(VIEWS)) {
      await shoot(browser, { name: 'dashboard-overview', view, route: '/dashboard/', action: dash('Overview') });
      await shoot(browser, { name: 'dashboard-issues', view, route: '/dashboard/', action: dash('Issues') });
      await shoot(browser, { name: 'dashboard-activity', view, route: '/dashboard/', action: dash('Activity') });
      await shoot(browser, { name: 'dashboard-setup', view, route: '/dashboard/', action: dash('Setup') });
      await shoot(browser, { name: 'panel-over', view, route: '/panel/?issue=BURN-1' });
      await shoot(browser, { name: 'panel-within', view, route: '/panel/?issue=BURN-3' });
    }

    // Approve last. The approval mutates the store, so re-seed before each viewport's approve.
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
