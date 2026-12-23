// The pages next to the landing page: a visitor without the repository can read the guide and the proof, and get the hook.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { DOCS, FILES, IN_APP, PAGES, SITE, documents, page, render, target } from '../scripts/pages.mjs';
import { HOOK_URL } from '../hooks/burnrate-setup.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('pages: every link on every page, and from the landing page and the app, leads somewhere that is served', () => {
  const served = new Set([...Object.keys(PAGES), ...Object.keys(IN_APP), ...Object.keys(FILES), './']); // IN_APP forwards: test/routes.test.js
  const ids = Object.fromEntries(Object.keys(PAGES).map((n) => [n, new Set([...page(n).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))]));
  for (const name of Object.keys(PAGES)) {
    for (const [, href] of page(name).matchAll(/href="([^"]+)"/g)) {
      if (/^https:/.test(href)) continue;
      const [file, hash] = href.split('#');
      assert.ok(!file || served.has(file), `${name}: ${href}`);
      if (hash && !IN_APP[file]) assert.ok(ids[file || name].has(hash), `${name}: ${href} has no such heading`);
    }
  }
  const landing = read('static/landing/index.html');
  for (const [, href] of landing.matchAll(/href="([\w-]+\.(?:html|mjs))"/g)) assert.ok(served.has(href), href);
  assert.match(HOOK_URL, /^https:\/\/[\w-]+\.vercel\.app\/burnrate-hook\.mjs$/); // pinned by hash; its address is an alias of the same site
  assert.ok(read('static/shared/lib.jsx').includes(`'${SITE}burnrate-setup.mjs'`));
});

test('pages: the landing page and the mirror send nobody to the repository, which may be private', () => {
  assert.ok(!/github\.com\/mohamedwael201193/.test(read('static/landing/index.html')));
  assert.ok(!/github\.com\/mohamedwael201193/.test(read('static/dashboard/src/App.jsx')));
});

test('pages: text is escaped, repo-only links become text, tables keep their cells', () => {
  assert.equal(target('docs/evidence/README.md', 'JUDGES.md'), 'proof.html');
  assert.equal(target('src/budget.js', 'JUDGES.md'), null);
  assert.equal(render('a <b> `x < y` [code](src/budget.js) **z**', 'JUDGES.md'), '<p>a &lt;b&gt; <code>x &lt; y</code> code <b>z</b></p>');
  assert.match(render('| A | B |\n|---|---|\n| 1 | 2 |', 'JUDGES.md'), /<td data-h="A">1<\/td><td data-h="B">2<\/td>/);
});

test('landing: the held-request chart is the recorded run, bar for bar', () => {
  const html = read('static/landing/index.html');
  const run = JSON.parse(read('docs/evidence/gate-session.json')).runs.find((r) => r.name === 'gate-040-wait2');
  const spends = run.ledger.filter((e) => e.kind === 'spend');
  const bars = [...html.matchAll(/<li style="--h:([\d.]+)%" data-c="([\d.]+)" data-s="([\d.]+)">/g)].map((m) => m.slice(1).map(Number));
  assert.deepEqual(bars, spends.map((e) => [Number((e.spentUsd / 0.8 * 100).toFixed(2)), Number(e.deltaUsd.toFixed(4)), Number(e.spentUsd.toFixed(4))]));
  const approved = run.ledger.find((e) => e.kind === 'approve').at;
  assert.ok(html.includes(`--k:${spends.filter((e) => e.at < approved).length};--n:${spends.length}`), 'the limit steps up where the approval came');
  const stop = run.gate.find((g) => g.kind === 'stop');
  assert.ok(html.includes(`$${stop.leftUsd.toFixed(4)} left, and the next request can cost $${stop.needUsd.toFixed(4)}`));
});

test('app documents: every one is there, and every link in them leads to a document, a heading, a view or the site', () => {
  const docs = documents();
  assert.equal(docs.length, DOCS.length);
  const ids = new Set(docs.map((d) => d.id));
  assert.ok(ids.has('guide') && ids.has('gate-session') && ids.has('billing-session'), 'old links point at these');
  for (const { id, title, html } of docs) {
    assert.ok(title && html.length > 200, id);
    for (const [tag, href] of html.matchAll(/<a [^>]*?href="([^"]+)"[^>]*>/g)) {
      const to = /data-to="([^"]+)"/.exec(tag)?.[1];
      if (to) assert.ok(html.includes(` id="${to}"`), `${id}: no heading ${to}`);
      else if (href.startsWith('#/app/proof/')) assert.ok(ids.has(href.slice(12)) || href === '#/app/proof/judges', `${id}: ${href}`);
      else assert.match(href, /^(https?:\/\/|#\/app)/, `${id}: ${href}`);
    }
  }
});

test('the public address is one address, in every document and on every screen', () => {
  const files = ['README.md', 'JUDGES.md', 'SUPPORT.md', 'PRIVACY.md', 'static/landing/index.html', 'static/landing/app/index.html', ...['docs', 'docs/evidence', 'static/shared', 'static/dashboard/src', 'static/mirror/src'].flatMap((d) => fs.readdirSync(new URL(`../${d}`, import.meta.url)).filter((f) => /\.(md|jsx?)$/.test(f)).map((f) => `${d}/${f}`))];
  for (const f of files) assert.ok(!/burnrate-(?:james32135s-projects|mirror)\.vercel\.app/.test(read(f)), f);
});
