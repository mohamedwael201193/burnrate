// What a judge sees first must stay true: the dial on the landing page follows the product's
// own rules, and the judge output quoted in README.md is output the command really prints.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { emptyLedger, reserve, summary } from '../src/budget.js';
import { validate } from '../src/resolvers.js';
import { isOver, isWindDown } from '../hooks/burnrate-hook.mjs';
import { runJudge } from '../scripts/judge.mjs';
import { proven } from './helpers/sealed.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const landing = read('static/landing/index.html');

test('landing dial: every position matches the ledger, the hook and the Done validator', async () => {
  const source = landing.match(/function dialRules\(spent\) \{[\s\S]*?\n {2}\}/)[0];
  const dialRules = new Function(`${source}; return dialRules;`)();
  const [, max, step] = landing.match(/id="dial-in" min="0" max="([\d.]+)" step="([\d.]+)"/).map(Number);
  for (let i = 0; i <= Math.round(max / step); i += 1) {
    const spent = Number((i * step).toFixed(2));
    const l = emptyLedger('BURN-1', 2);
    l.spentUsd = spent;
    proven(l); // the dial shows the budget rule; whether the cost has a receipt is a separate one
    const s = summary(l);
    const done = await validate({ issue: { key: 'BURN-1' } }, { load: async () => structuredClone(l), save: async () => {}, jira: {} });
    assert.deepEqual(dialRules(spent), {
      tool: !isOver(s), sub: !isOver(s) && !isWindDown(s), hold: reserve(structuredClone(l), 0.5).ok, done: done.result,
    }, `$${spent}`);
  }
});

test('README quotes real npm run judge output', async () => {
  const lines = [];
  await runJudge({ log: (x) => lines.push(x) });
  const quoted = read('README.md').match(/```text\n([\s\S]*?)```/)[1].trim().split('\n');
  assert.ok(quoted.length >= 8);
  for (const q of quoted) assert.ok(lines.includes(q), `not printed by the command: ${q}`);
});

test('landing: one install link everywhere, same as the README, and no stale JQL claim', () => {
  const links = (text) => [...new Set(text.match(/https:\/\/developer\.atlassian\.com\/console\/install\/[^\s")]+/g))];
  assert.equal(links(landing).length, 1);
  assert.deepEqual(links(landing), links(read('README.md')));
  assert.ok(!/No live query has been run/.test(landing));
});
