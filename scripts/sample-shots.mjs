// DEV ONLY. Product shots for the landing page and the README, NOT Forge. Never part of the Forge bundle.
// Starts scripts/local-harness.mjs on a fresh temp store, seeds the labelled SAMPLE scenario by clicking the
// product's own "Load the sample" button, and photographs the real dashboard and issue panel. Nothing is drawn
// or retouched. The harness banner line is hidden for the landing crops only (the landing says where they come
// from in words); the docs/screens copies keep it.
//
// The README pictures of the web app come from static/landing itself, so build that too (scripts/pages.mjs).
//
// Usage: npm --prefix static run build:shim && npm --prefix static run build:web && node scripts/pages.mjs && node scripts/sample-shots.mjs
//        env PW_DIR, CHROME: see browser.mjs.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, serve } from './browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4749;
const BASE = `http://127.0.0.1:${PORT}`;
const SCREENS = path.join(ROOT, 'docs', 'screens');
const ASSETS = path.join(ROOT, 'static', 'landing', 'assets');
const tmp = fs.mkdtempSync('/var/tmp/burnrate-sample-');
fs.mkdirSync(ASSETS, { recursive: true });

// Faked Jira edge: three untouched issues for the product's own sample seeding to pick up.
fs.writeFileSync(path.join(tmp, 'issues.json'), JSON.stringify({
  'BURN-3': { summary: 'Generate API docs (AI)', status: 'To Do', visible: true, editable: true },
  'BURN-2': { summary: 'Migrate auth service (AI)', status: 'In Review', visible: true, editable: true },
  'BURN-1': { summary: 'Refactor billing module (AI)', status: 'In Progress', visible: true, editable: true },
}));

const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'local-harness.mjs'), '--port', String(PORT)], { cwd: ROOT, env: { ...process.env, HARNESS_DIR: tmp }, stdio: 'ignore' });
const webp = (png, out, q = 86) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6', out]);
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  console.log(`${path.relative(ROOT, out)} ${Math.round(fs.statSync(out).size / 1024)} KB`);
};

let browser;
try {
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 150)); }
  browser = await launch();
  const open = async (route, { width, height, dpr = 2, scheme = 'light', mobile = false, bare = false }) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: mobile, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto(BASE + route, { waitUntil: 'networkidle' });
    if (bare) await page.addStyleTag({ content: '.shim{display:none!important}' });
    await page.waitForTimeout(1600);
    return page;
  };
  const shot = async (page, name, opts = {}) => { const f = path.join(tmp, `${name}.png`); await page.screenshot({ path: f, ...opts }); return f; };
  const keep = async (page, name, opts = { fullPage: true }) => { await page.screenshot({ path: path.join(SCREENS, `sample-${name}.png`), ...opts }); console.log(`docs/screens/sample-${name}.png`); };

  let p = await open('/dashboard/', { width: 1280, height: 860 });
  await p.getByRole('button', { name: 'Load the sample' }).click();
  await p.locator('.road-usd', { hasText: '$2.37' }).waitFor();
  // The stop record, posted the way hooks/burnrate-hook.mjs posts it; the ledger stamps the money.
  await fetch(`${BASE}/mcp/burnrate/stop`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-burnrate-secret': 'br1.BURN.local-harness------------------------------' }, body: JSON.stringify({ issueKey: 'BURN-1', tool: 'Bash' }) }).then(async (r) => console.log('stop record', r.status, (await r.text()).slice(0, 120)));
  await fetch(`${BASE}/validate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ issue: { key: 'BURN-1' } }) }).then(async (r) => console.log('done gate', (await r.text()).slice(0, 160)));
  await p.context().close();

  for (const [name, o] of [['dashboard-desktop', { width: 1280, height: 860, dpr: 1 }], ['dashboard-mobile', { width: 390, height: 844, mobile: true }]]) {
    p = await open('/dashboard/', o); await keep(p, name); await p.context().close();
  }
  p = await open('/panel/?issue=BURN-1', { width: 440, height: 860 }); await keep(p, 'panel-over-desktop'); await p.context().close();

  // README copies: one screen each, so the first look is the product and not a very long page.
  const readme = async (page, name) => { await page.screenshot({ path: path.join(ROOT, 'docs', 'readme', `${name}.png`) }); console.log(`docs/readme/${name}.png`); };
  p = await open('/panel/?issue=BURN-1', { width: 440, height: 780 }); await readme(p, 'panel-over'); await p.context().close();

  // Landing: 1040 px wide so the text in the frame stays readable when it is scaled down.
  p = await open('/dashboard/', { width: 1040, height: 820, bare: true });
  webp(await shot(p, 'dash'), path.join(ASSETS, 'dashboard.webp'));
  await p.context().close();
  p = await open('/dashboard/', { width: 1280, height: 800, bare: true });
  for (const [name, view] of [['home', ''], ['issues', '/issues'], ['gates', '/gates/try'], ['proof', '/proof']]) {
    await p.evaluate((h) => { location.hash = h; }, `#/app${view}`);
    await p.waitForTimeout(1500);
    webp(await shot(p, name), path.join(ASSETS, `tab-${name}.webp`));
  }
  await p.context().close();
  p = await open('/dashboard/', { width: 390, height: 780, bare: true, mobile: true });
  webp(await shot(p, 'dash-phone'), path.join(ASSETS, 'dashboard-phone.webp'));
  await p.context().close();
  p = await open('/panel/?issue=BURN-1', { width: 420, height: 820, bare: true });
  webp(await shot(p, 'panel-over'), path.join(ASSETS, 'panel-over.webp'));
  await p.getByRole('button', { name: /^Approve \+\$1/ }).first().click();
  await p.waitForTimeout(3200);
  await keep(p, 'panel-within-desktop');
  await p.setViewportSize({ width: 440, height: 780 });
  await p.locator('.pr').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 20));
  await p.waitForTimeout(300);
  await readme(p, 'panel-within');
  await p.context().close();
  // The public page as a visitor gets it: the landing, and the app at #/app. Each starts in a fresh tab, on the sample.
  const site = await serve('static/landing');
  const visit = async (name, hash, o, steps = async () => {}) => {
    const ctx = await browser.newContext({ viewport: { width: o.width, height: o.height }, deviceScaleFactor: 2, isMobile: !!o.mobile });
    const page = await ctx.newPage();
    await page.goto(site.url + hash);
    await page.waitForTimeout(4200);
    await steps(page);
    await page.waitForTimeout(1400);
    await readme(page, name);
    await ctx.close();
  };
  const wide = { width: 1440, height: 900 };
  const phone = { width: 390, height: 844, mobile: true };
  await Promise.all([
    visit('landing-1440', '', wide), visit('landing-390', '', phone),
    visit('app-home', '#/app', wide), visit('app-390', '#/app', phone),
    visit('app-issue', '#/app/issues/BURN-1', wide), visit('app-gates', '#/app/gates/run', wide), visit('app-proof', '#/app/proof', wide),
  ]);
  site.close();
} finally {
  await browser?.close().catch(() => {});
  child.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
}
