// Shared by the browser checks (web-check.mjs, landing-check.mjs): a browser, a static server, and one geometry test.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PW_DIR = process.env.PW_DIR || path.join(process.env.HOME || '', '.cache', 'burnrate-pw');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

export function launch() {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(PW_DIR, 'browsers');
  const { chromium } = createRequire(path.join(PW_DIR, 'noop.js'))('playwright-core');
  return chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
}

// Runs check(item) for every item, a few pages at a time: the checks mostly wait for animations. Any failure is thrown.
export async function eachAtOnce(items, check, limit = 3) {
  const left = [...items];
  await Promise.all(Array.from({ length: limit }, async () => { while (left.length) await check(left.shift()); }));
}

// Redirects and rewrites come from the folder's vercel.json, so an old link can be followed here as on the site.
// DASH: serve another build of the app as dash/ (default: what scripts/pages.mjs copied there).
export async function serve(dir) {
  const dist = path.join(ROOT, dir);
  const conf = path.join(dist, 'vercel.json');
  const { redirects = [], rewrites = [] } = fs.existsSync(conf) ? JSON.parse(fs.readFileSync(conf, 'utf8')) : {};
  const rule = (list, p) => list.find(({ source }) => new RegExp(`^${source}$`).test(p))?.destination; // sources use (.*): on Vercel :path* misses a trailing slash
  const server = http.createServer((req, res) => {
    const p = path.normalize(new URL(req.url, 'http://x').pathname);
    const to = rule(redirects, p);
    if (to) { res.writeHead(307, { location: to }); return res.end(); }
    let f = process.env.DASH && p.startsWith('/dash/') ? path.join(process.env.DASH, p.slice(6)) : path.join(dist, rule(rewrites, p) ?? p);
    if (f.endsWith('/') || fs.statSync(f, { throwIfNoEntry: false })?.isDirectory()) f = path.join(f, 'index.html');
    if (![dist, process.env.DASH].some((d) => d && f.startsWith(d)) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' });
    return res.end(fs.readFileSync(f));
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

// The pairs of visible parts inside `within` that cover each other right now, as text (one pixel of touch is allowed).
export const overlaps = (page, within, parts) => page.evaluate(([w, p]) => {
  const root = document.querySelector(w);
  if (!root) return [];
  const seen = [...root.querySelectorAll(p)].filter((e) => getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.02)
    .map((e) => ({ t: e.textContent.trim() || e.getAttribute('class'), r: e.getBoundingClientRect() }));
  const out = [];
  seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => {
    const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (x > 1 && y > 1) out.push(`${a.t} / ${b.t}`);
  }));
  return out;
}, [within, parts]);
