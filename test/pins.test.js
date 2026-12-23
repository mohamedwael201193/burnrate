// What people are told to download is checked against a hash. The hashes in the repo have to be those of the files in it.
import { test } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PINS } from '../hooks/burnrate-setup.mjs';
import { hashOf } from '../scripts/pins.mjs';
import { CONNECTOR_SHA256, SETUP_SHA256 } from '../static/shared/pins.js';

test('every pinned hash is that of the file in this repo (if not: node scripts/pins.mjs)', () => {
  assert.deepEqual(PINS, Object.fromEntries(Object.keys(PINS).map((f) => [f, hashOf(f)])));
  assert.deepEqual([SETUP_SHA256, CONNECTOR_SHA256], [hashOf('hooks/burnrate-setup.mjs'), hashOf('connectors/provider-receipt.mjs')]);
});

test('the check in the Setup tab\'s commands lets the right file through and stops at a changed one', () => {
  const lib = fs.readFileSync(new URL('../static/shared/lib.jsx', import.meta.url), 'utf8');
  const checked = new Function('file', 'hash', `return ${lib.match(/export const checked = \(file, hash\) => (`.*`);/)[1]}`);
  assert.match(lib, /curl -fsSLO \$\{SETUP_URL\} &&\\n\$\{checked\('burnrate-setup\.mjs', SETUP_SHA256\)\} &&\\nnode burnrate-setup\.mjs/);
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'br-pin-'));
  const text = fs.readFileSync(new URL('../hooks/burnrate-setup.mjs', import.meta.url), 'utf8');
  const run = (content) => {
    fs.writeFileSync(path.join(cwd, 'burnrate-setup.mjs'), content);
    return spawnSync('sh', ['-c', `${checked('burnrate-setup.mjs', SETUP_SHA256)} && echo ran`], { cwd, encoding: 'utf8' });
  };
  assert.equal(run(text).stdout, 'ran\n');
  const bad = run(`${text} `);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /not the file Burnrate Setup expects/);
  fs.rmSync(cwd, { recursive: true });
});
