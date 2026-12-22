// Every fixture here is SYNTHETIC: made-up costs, and billed exports in no provider's real layout.
// The reported side is built with the app's own ledger functions, so its shape is the real one.
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { emptyLedger, applyPoints, summary, exportCsv } from '../src/budget.js';
import { run } from '../scripts/reconcile.mjs';

const dir = mkdtempSync(join(tmpdir(), 'reconcile-synthetic-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
let n = 0;
const file = (body) => { const p = join(dir, `synthetic-${++n}`); writeFileSync(p, typeof body === 'string' ? body : JSON.stringify(body)); return p; };

function ledger(spends) {
  const l = emptyLedger('SYN-1', 100);
  spends.forEach(([at, costUsd], i) => applyPoints(l, [{ source: 'logs', sessionId: 'synthetic', requestId: `synthetic-req-${i}`, costUsd, tokens: 1 }], at));
  return l;
}
// What spend_report returns: the summary plus the last 20 events.
const report = (l) => ({ ...summary(l), events: l.events.slice(-20) });
const TWO_DAYS = [['2026-03-01T10:00:00.000Z', 1], ['2026-03-02T10:00:00.000Z', 2]];
const go = (reported, billed, ...rest) => run(['--reported', file(reported), '--billed', file(billed), ...rest]);

test('totals: within 5% exits 0, over it exits 1, and --tolerance moves the line', () => {
  const r = report(ledger(TWO_DAYS));
  const close = go(r, 'cost_usd\n3.10\n');
  assert.equal(close.code, 0, close.text);
  assert.match(close.text, /Total reported: +\$3\.0000\nTotal billed: +\$3\.1000\nDifference: +-\$0\.1000.*\nPercent: +-3\.23%/);
  assert.match(close.text, /no session column/);
  assert.equal(go(r, 'cost_usd\n4\n').code, 1);
  assert.equal(go(r, 'cost_usd\n4\n', '--tolerance', '30').code, 0);
  assert.equal(go(r, 'cost_usd\n0\n').code, 1);
});

test('by day: matches UTC days and lists days present on one side only', () => {
  const out = go(report(ledger(TWO_DAYS)), 'date,cost\n2026-03-02T23:30:00-01:00,0.5\n2026-03-02,1.5\n', '--by', 'day');
  assert.match(out.text, /2026-03-02 {2}\$2\.0000 {2}\$1\.5000 {2}\$0\.5000/);
  assert.match(out.text, /Only in reported: 2026-03-01 \$1\.0000/);
  assert.match(out.text, /Only in billed: 2026-03-03 \$0\.5000/);
});

test('by day is not attempted when the last 20 events do not cover the spend', () => {
  const l = ledger(Array.from({ length: 21 }, (_, i) => [`2026-03-01T10:${String(i).padStart(2, '0')}:00.000Z`, 1]));
  const out = go(report(l), 'date,cost\n2026-03-01,21\n', '--by', 'day');
  assert.match(out.text, /No per-day comparison: spend_report carries only the last 20 events.*\$20\.0000 of \$21\.0000/);
  assert.doesNotMatch(out.text, /Only in/);
  assert.equal(out.code, 0, out.text); // the total is still complete
});

test('by session: says why it cannot, and whether per-day can', () => {
  const r = report(ledger(TWO_DAYS));
  const noColumn = go(r, 'date,cost\n2026-03-01,3\n', '--by', 'session');
  assert.match(noColumn.text, /billed export has no session column/);
  assert.match(noColumn.text, /per-day comparison is possible/);
  const withColumn = go(r, 'session_id,cost\nsynthetic,3\n', '--by', 'session');
  assert.match(withColumn.text, /report has no per-session totals[\s\S]*Comparing totals only/);
});

test('the dashboard CSV is read, quoted titles and all; it has no dates', () => {
  const a = ledger(TWO_DAYS);
  const csv = exportCsv([{ ...a, title: 'synthetic, "quoted"\ntitle' }, ledger([['2026-03-01T10:00:00.000Z', 4]])]);
  const out = go(csv, [{ usd_billed: 7 }], '--billed-cost', 'usd_billed', '--by', 'day');
  assert.equal(out.code, 0, out.text);
  assert.match(out.text, /Total reported: +\$7\.0000/);
  assert.match(out.text, /billed export has no date column/);
  assert.match(go(csv, 'date,cost\n2026-03-01,7\n', '--by', 'day').text, /dashboard CSV has one total per issue and no spend dates/);
});

test('held cost counts as reported; SAMPLE spend does not', () => {
  const r = { ...report(ledger(TWO_DAYS)), heldUsd: 1, sampleSpendUsd: 2 };
  assert.match(go(r, 'cost\n2\n').text, /Total reported: +\$2\.0000/);
});

test('unknown or ambiguous input is refused with exit 2', () => {
  const r = report(ledger(TWO_DAYS));
  const cases = [
    [go(r, 'when,charge\n2026-03-01,3\n'), /no cost column recognised.*when, charge.*--billed-cost/],
    [go(r, 'cost,cost_usd\n3,3\n'), /more than one possible column/],
    [go(r, 'date,cost\n2026-03-01,n\/a\n'), /not an amount/],
    [go(r, 'date,cost\n03\/01\/2026,3\n', '--by', 'day'), /need YYYY-MM-DD/],
    [go(r, 'date,cost\n2026-03-01,3\nTotal,3\n'), /total line/],
    [go(r, 'cost,currency\n3,EUR\n'), /only USD/],
    [go('name,value\nx,1\n', 'cost\n3\n'), /not a Burnrate dashboard CSV/],
    [go({ total: 3 }, 'cost\n3\n'), /not spend_report output/],
  ];
  for (const [out, why] of cases) { assert.equal(out.code, 2, out.text); assert.match(out.text, why); }
});

test('command line: the exit code and the report reach the shell', () => {
  const script = fileURLToPath(new URL('../scripts/reconcile.mjs', import.meta.url));
  const p = spawnSync(process.execPath, [script, '--reported', file(report(ledger(TWO_DAYS))), '--billed', file('cost\n9\n')], { encoding: 'utf8' });
  assert.equal(p.status, 1);
  assert.match(p.stdout, /OVER the 5% tolerance/);
});
