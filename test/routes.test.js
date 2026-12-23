// One address for the site and the app. Old links still lead to what they showed, and the app's own router reads every one.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { documents } from '../scripts/pages.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const router = read('static/dashboard/src/router.js');
// The router without its React hook, which this test does not need.
const { parse, href, VIEWS } = await import(`data:text/javascript,${encodeURIComponent(router.replace(/^import .*$/m, '').replace(/export function useRoute[\s\S]*$/, ''))}`);
const { redirects, rewrites } = JSON.parse(read('static/landing/vercel.json'));
const appHash = new Function(`${read('static/landing/app/index.html').match(/function appHash\(path, hash\) \{[\s\S]*?\n\}/)[0]}; return appHash;`)();
// What a browser ends up showing: the redirect, then the forward page. It keeps the fragment, as the redirect names none.
const follow = (url) => {
  const [path, hash = ''] = url.split('#');
  const to = redirects.find(({ source }) => new RegExp(`^${source}$`).test(path))?.destination ?? path;
  assert.ok(!to.includes('#'), 'a redirect with its own fragment would drop the old one');
  return parse(appHash(to, hash && `#${hash}`));
};

test('routes: old links open the view that replaced them', () => {
  for (const [url, view, sub] of [
    ['/demo', 'home', null], ['/demo/', 'home', null], ['/demo/index.html', 'home', null], ['/demo/#dashboard', 'home', null], ['/demo/#demo', 'gates', 'run'], ['/demo/#BURN-4', 'issues', 'BURN-4'],
    ['/proof.html', 'proof', null], ['/proof.html#gate-session', 'proof', 'gate-session'], ['/judges.html', 'proof', 'judges'], ['/judges.html#anything', 'proof', 'judges'],
    ['/app', 'home', null], ['/app/', 'home', null], ['/app/setup', 'setup', null], ['/app/issues/BURN-1', 'issues', 'BURN-1'], ['/app/nonsense', 'home', null],
  ]) assert.deepEqual(follow(url), { view, sub }, url);
  assert.deepEqual(rewrites, [{ source: '/app/(.*)', destination: '/app/index.html' }]);
  assert.ok([...redirects, ...rewrites].every((r) => !r.source.includes(':path*')), 'Vercel answers 404 for /demo/ under /demo/:path*');
  assert.ok(redirects.every((r) => r.permanent === false));
});

test('routes: downloads and the privacy and support pages are not redirected', () => {
  for (const { source } of redirects) assert.ok(!/privacy|support|\.mjs|\.json/.test(source), source);
});

test('routes: every address reads back, and every link on the landing page into the app is one', () => {
  for (const { id } of VIEWS) assert.equal(parse(href(id)).view, id);
  assert.deepEqual(parse(href('issues', 'A_B-12')), { view: 'issues', sub: 'A_B-12' });
  assert.deepEqual(parse('#/app/issues/%E0%A4%A'), { view: 'issues', sub: null }, 'a broken link opens the list');
  const known = new Set(['judges', 'run', ...documents().map((d) => d.id)]);
  const links = [...read('static/landing/index.html').matchAll(/href="(#\/app[^"]*)"/g)].map((m) => m[1]);
  assert.ok(links.length >= 6);
  for (const l of links) {
    const { view, sub } = parse(l);
    assert.ok(l === href(view, sub), l);
    assert.ok(!sub || known.has(sub), l);
  }
});

test('screens: no native select, alert or confirm anywhere', () => {
  const dirs = ['static/shared', 'static/dashboard/src', 'static/issue-panel/src', 'static/mirror/src'];
  for (const d of dirs) for (const f of fs.readdirSync(new URL(`../${d}`, import.meta.url)).filter((x) => /\.jsx?$/.test(x))) assert.ok(!/<select|window\.(?:alert|confirm)\(|\balert\(/.test(read(`${d}/${f}`)), `${d}/${f}`);
});
