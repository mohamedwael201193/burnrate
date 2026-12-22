#!/usr/bin/env node
// Compare the cost reported to Burnrate with a usage export the owner downloaded
// from the provider. Local and read-only: two files in, text out, no network.
//   npm run reconcile -- --reported report.json --billed usage.csv [--by session|day]
//     [--billed-cost <column>] [--billed-key <column>] [--tolerance 5]
// Exit 0: within tolerance. 1: difference over tolerance. 2: could not compare.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isSampleSpend } from '../src/budget.js';

// Column names are matched ignoring case and punctuation. No provider layout is assumed:
// anything else has to be named with --billed-cost / --billed-key.
const COST_NAMES = ['cost', 'costusd', 'totalcost', 'totalcostusd', 'billedcost', 'billedcostusd', 'amountusd', 'spendusd', 'usd'];
const SESSION_NAMES = ['session', 'sessionid'];
const DAY_NAMES = ['date', 'day', 'usagedate', 'timestamp', 'starttime', 'startingat'];

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const sum = (ns) => ns.reduce((a, b) => a + b, 0);
const usd = (n) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(4)}`;
const fail = (msg) => { throw new Error(msg); };

export function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (quoted) fail('CSV ends inside a quoted cell');
  rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((r) => r.some((v) => v.trim() !== ''));
  if (!head) fail('file is empty');
  const columns = head.map((h) => h.trim());
  return { columns, rows: body.map((r) => Object.fromEntries(columns.map((h, i) => [h, r[i] ?? '']))) };
}

function amount(v, where) {
  const s = String(v ?? '').trim().replace(/^(-?)\$/, '$1');
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?([eE][+-]?\d+)?$/.test(s) || !/\d/.test(s)) fail(`${where}: not an amount: ${JSON.stringify(v)}`);
  return Number(s.replaceAll(',', ''));
}

// UTC day. A time without a zone is refused: guessing one can move cost across midnight.
function utcDay(v, where) {
  const s = String(v ?? '').trim();
  const zoned = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?\s?(Z|UTC|[+-]\d{2}:?\d{2}))?$/i;
  const t = Date.parse(s.replace(/\s?UTC$/i, 'Z'));
  if (!zoned.test(s) || !Number.isFinite(t)) fail(`${where}: need YYYY-MM-DD or a time with a zone, got ${JSON.stringify(v)}`);
  return new Date(t).toISOString().slice(0, 10);
}

// The two things the app produces: spend_report JSON (one, or an array) and the dashboard CSV.
export function readReported(text) {
  const body = text.replace(/^\uFEFF/, '').trim();
  if (!/^[[{]/.test(body)) {
    const { columns, rows } = parseCsv(body);
    if (!['issueKey', 'spentUsd', 'heldUsd', 'sampleSpendUsd'].every((c) => columns.includes(c))) fail('--reported: not a Burnrate dashboard CSV (expected issueKey, spentUsd, heldUsd and sampleSpendUsd columns)');
    const issues = rows.map((r, i) => Object.fromEntries(['spentUsd', 'heldUsd', 'sampleSpendUsd'].map((c) => [c, amount(r[c], `--reported row ${i + 2} ${c}`)]).concat([['issueKey', r.issueKey]])));
    return { kind: 'dashboard CSV', issues };
  }
  const data = JSON.parse(body);
  const issues = [data].flat().map((x) => x?.structuredContent ?? x);
  if (!issues.every((r) => typeof r?.issueKey === 'string' && Number.isFinite(r.spentUsd) && Array.isArray(r.events))) fail('--reported: not spend_report output (expected issueKey, spentUsd and events)');
  return { kind: 'spend_report JSON', issues };
}

export function readBilled(text, { costColumn, keyColumn, by } = {}) {
  const body = text.replace(/^\uFEFF/, '').trim();
  let columns, rows;
  if (/^[[{]/.test(body)) {
    const data = JSON.parse(body);
    rows = Array.isArray(data) ? data : data.data ?? data.rows;
    if (!Array.isArray(rows) || !rows.every((r) => r && typeof r === 'object')) fail('--billed: unknown JSON layout (expected an array of flat rows, or one under "data" or "rows")');
    columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  } else ({ columns, rows } = parseCsv(body));
  if (!rows.length) fail('--billed: no rows');
  const pick = (names, named, flag) => {
    if (named) return columns.includes(named) ? named : fail(`${flag} ${named}: no such column. Columns: ${columns.join(', ')}`);
    const hits = columns.filter((c) => names.includes(norm(c)));
    if (hits.length > 1) fail(`--billed: more than one possible column (${hits.join(', ')}); choose with ${flag}`);
    return hits[0] ?? null;
  };
  const cost = pick(COST_NAMES, costColumn, '--billed-cost') ?? fail(`--billed: unknown format, no cost column recognised. Columns: ${columns.join(', ')}. Name it with --billed-cost (values in USD).`);
  // --billed-key names the column for the comparison asked for; a day key unless --by session.
  const session = pick(SESSION_NAMES, by === 'session' ? keyColumn : null, '--billed-key');
  const day = pick(DAY_NAMES, by === 'session' ? null : keyColumn, '--billed-key');
  const currency = columns.find((c) => norm(c) === 'currency');
  const out = rows.map((r, i) => {
    const where = `--billed row ${i + 1}`;
    if (Object.values(r).some((v) => /^(grand )?total$/i.test(String(v).trim()))) fail(`${where}: looks like a total line; remove it so nothing is counted twice`);
    if (currency && !/^(usd)?$/i.test(String(r[currency] ?? '').trim())) fail(`${where}: currency is ${r[currency]}, only USD can be compared`);
    return { usd: amount(r[cost], `${where} ${cost}`), day: by === 'day' && day ? utcDay(r[day], `${where} ${day}`) : null };
  });
  return { rows: out, cost, session, day };
}

// Why a per-day comparison cannot be made from this reported file; null when it can.
function noDays({ kind, issues }) {
  if (kind === 'dashboard CSV') return 'the dashboard CSV has one total per issue and no spend dates';
  for (const r of issues) {
    const got = sum(r.events.filter((e) => e.kind === 'spend').map((e) => e.deltaUsd));
    const want = r.spentUsd + (r.heldUsd || 0);
    if (Math.abs(got - want) > 1e-6) return `spend_report carries only the last 20 events, and the spend events for ${r.issueKey} add up to ${usd(got)} of ${usd(want)}`;
  }
  return null;
}

export function reconcile(reported, billed, { by, tolerance = 5 } = {}) {
  const lines = [];
  // Held cost was reported to Burnrate too; in-app SAMPLE spend was never billed by anyone.
  const held = sum(reported.issues.map((r) => r.heldUsd || 0));
  const sample = sum(reported.issues.map((r) => r.sampleSpendUsd || 0));
  const total = sum(reported.issues.map((r) => r.spentUsd)) + held - sample;
  const billedTotal = sum(billed.rows.map((r) => r.usd));
  lines.push(`Reported: ${reported.kind}, ${reported.issues.map((r) => r.issueKey).join(', ') || 'no issues'} (held cost included: ${usd(held)}; SAMPLE spend left out: ${usd(sample)})`);
  lines.push(`Billed: column "${billed.cost}", ${billed.rows.length} rows, all counted`);

  if (by === 'session') {
    lines.push(billed.session ? 'No per-session comparison: Burnrate\'s report has no per-session totals.'
      : 'No per-session comparison: the billed export has no session column, and Burnrate\'s report has no per-session totals.');
  }
  let days = null;
  if (by) {
    const why = billed.day ? noDays(reported) : 'the billed export has no date column';
    if (why) lines.push(`No per-day comparison: ${why}.`);
    else if (by === 'session') lines.push('A per-day comparison is possible: run again with --by day.');
    else days = true;
    if (!days) lines.push('Comparing totals only.');
  } else if (!billed.session) lines.push('The billed export has no session column.');

  if (days) {
    const map = new Map();
    const add = (day, side, n) => { const row = map.get(day) ?? map.set(day, {}).get(day); row[side] = (row[side] || 0) + n; };
    for (const r of reported.issues) for (const e of r.events) if (e.kind === 'spend' && !(e.sample || isSampleSpend(e))) add(utcDay(e.at, 'event'), 'reported', e.deltaUsd);
    for (const r of billed.rows) add(r.day, 'billed', r.usd);
    const all = [...map].sort(([a], [b]) => a.localeCompare(b));
    lines.push('Days are UTC; a reported day is when Burnrate recorded the cost. Held cost has no dated spend event.', 'day         reported  billed  difference');
    for (const [day, r] of all.filter(([, r]) => 'reported' in r && 'billed' in r)) lines.push(`${day}  ${usd(r.reported)}  ${usd(r.billed)}  ${usd(r.reported - r.billed)}`);
    for (const [side, other] of [['reported', 'billed'], ['billed', 'reported']]) {
      const only = all.filter(([, r]) => !(other in r));
      lines.push(`Only in ${side}: ${only.map(([day, r]) => `${day} ${usd(r[side])}`).join(', ') || 'none'}`);
    }
  } else lines.push('Rows on one side only: not listed, totals have no rows to match.');

  // Percent of the billed figure. With nothing billed, any reported cost is over every tolerance.
  const diff = total - billedTotal;
  const percent = Math.abs(diff) < 1e-9 ? 0 : billedTotal ? (diff / Math.abs(billedTotal)) * 100 : Infinity * Math.sign(diff);
  const over = Math.abs(percent) > tolerance + 1e-9;
  lines.push(`Total reported:   ${usd(total)}`, `Total billed:     ${usd(billedTotal)}`, `Difference:       ${usd(diff)} (reported minus billed)`,
    `Percent:          ${Number.isFinite(percent) ? `${percent.toFixed(2)}% of billed` : 'undefined, nothing billed'}`,
    `${over ? 'OVER' : 'Within'} the ${tolerance}% tolerance.`,
    'Not checked: that both files cover the same work and period. Filter the export to match the report.');
  return { code: over ? 1 : 0, lines };
}

export function run(argv) {
  try {
    const flag = { type: 'string' };
    const { values: v } = parseArgs({ args: argv, options: { reported: flag, billed: flag, by: flag, tolerance: flag, 'billed-cost': flag, 'billed-key': flag } });
    if (!v.reported || !v.billed) fail('usage: reconcile --reported <file> --billed <file> [--by session|day] [--billed-cost <column>] [--billed-key <column>] [--tolerance 5]');
    if (v.by && !['session', 'day'].includes(v.by)) fail('--by must be session or day');
    if (v['billed-key'] && !v.by) fail('--billed-key needs --by session or --by day');
    const tolerance = v.tolerance === undefined ? 5 : amount(v.tolerance.replace(/%$/, ''), '--tolerance');
    if (tolerance < 0) fail('--tolerance cannot be negative');
    const reported = readReported(readFileSync(v.reported, 'utf8'));
    const billed = readBilled(readFileSync(v.billed, 'utf8'), { costColumn: v['billed-cost'], keyColumn: v['billed-key'], by: v.by });
    const { code, lines } = reconcile(reported, billed, { by: v.by, tolerance });
    return { code, text: lines.join('\n') };
  } catch (e) {
    return { code: 2, text: `Could not compare: ${e.message}` };
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { code, text } = run(process.argv.slice(2));
  console.log(text);
  process.exitCode = code;
}
