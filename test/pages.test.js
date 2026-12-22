// The pages next to the landing page: a visitor without the repository can read the guide and the proof, and get the hook.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { FILES, PAGES, page, render, target } from '../scripts/pages.mjs';
import { HOOK_URL } from '../hooks/burnrate-setup.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('pages: every link on every page, and from the landing page and the app, leads somewhere that is served', () => {
  const served = new Set([...Object.keys(PAGES), ...Object.keys(FILES), './']);
  const ids = Object.fromEntries(Object.keys(PAGES).map((n) => [n, new Set([...page(n).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))]));
  for (const name of Object.keys(PAGES)) {
    for (const [, href] of page(name).matchAll(/href="([^"]+)"/g)) {
      if (/^https:/.test(href)) continue;
      const [file, hash] = href.split('#');
      assert.ok(!file || served.has(file), `${name}: ${href}`);
      if (hash) assert.ok(ids[file || name].has(hash), `${name}: ${href} has no such heading`);
    }
  }
  const landing = read('static/landing/index.html');
  for (const [, href] of landing.matchAll(/href="([\w-]+\.(?:html|mjs))"/g)) assert.ok(served.has(href), href);
  const site = 'https://burnrate-james32135s-projects.vercel.app/';
  assert.equal(HOOK_URL, `${site}burnrate-hook.mjs`);
  assert.ok(read('static/shared/lib.jsx').includes(`'${site}burnrate-setup.mjs'`));
});

test('pages: the landing page and the mirror send nobody to the repository, which may be private', () => {
  assert.ok(!/github\.com\/mohamedwael201193/.test(read('static/landing/index.html')));
  assert.ok(!/github\.com\/mohamedwael201193/.test(read('static/mirror/src/Shell.jsx')));
});

test('pages: text is escaped, repo-only links become text, tables keep their cells', () => {
  assert.equal(target('docs/evidence/README.md', 'JUDGES.md'), 'proof.html');
  assert.equal(target('src/budget.js', 'JUDGES.md'), null);
  assert.equal(render('a <b> `x < y` [code](src/budget.js) **z**', 'JUDGES.md'), '<p>a &lt;b&gt; <code>x &lt; y</code> code <b>z</b></p>');
  assert.match(render('| A | B |\n|---|---|\n| 1 | 2 |', 'JUDGES.md'), /<td data-h="A">1<\/td><td data-h="B">2<\/td>/);
});
