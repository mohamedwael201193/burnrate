// The one-command judge path (npm run judge) must stay true: it runs the
// production handlers reserve -> measure -> hook deny \+ stop record -> human approve ->
// Done gate locally and prints PASS/REFUSED per step. These tests pin the
// command, its exit code, the step order, and the first lines a judge (or an
// AI filter) reads in README.md and docs/DEVPOST-SUBMISSION.md: one-sentence
// hook, Forge/Jira/rovo:mcp sponsor context, honest no-Teamwork-Graph claim.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runJudge } from '../scripts/judge.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');

test('npm run judge is wired and the arc holds in-process', async () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.judge, 'node scripts/judge.mjs');
  const lines = [];
  const { ok, steps } = await runJudge({ log: (l) => lines.push(l) });
  assert.equal(ok, true, lines.join('\n'));
  assert.ok(steps.every((s) => s.ok), JSON.stringify(steps.filter((s) => !s.ok)));
  const labels = steps.map((s) => s.label);
  const order = ['reserve', 'measure', 'hook deny', 'human approve', 'Done gate (within budget)'];
  const at = order.map((l) => labels.indexOf(l));
  assert.ok(at.every((i) => i >= 0), labels.join(', '));
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'reserve -> measure -> hook deny \+ stop record -> human approve -> Done gate, in that order');
  // The gates must visibly refuse, not silently pass.
  for (const label of ['reserve above remainder', 'hook deny', 'Done gate (over budget)', 'no agent approve tool', 'agent self-approve']) {
    assert.ok(lines.some((l) => l.startsWith('REFUSED') && l.includes(label)), label);
  }
  assert.ok(lines.some((l) => l.startsWith('JUDGE PATH PASS')));
  // Honest labelling travels with the proof.
  assert.ok(lines.some((l) => /stand-ins/.test(l) && /labelled sample/.test(l)));
  assert.ok(lines.some((l) => /no Teamwork Graph claim/.test(l)));
});

test('the judge script as a process exits 0 and prints PASS/REFUSED', async () => {
  const file = fileURLToPath(new URL('scripts/judge.mjs', root));
  const { code, out } = await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [file], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, out: out + err }));
  });
  assert.equal(code, 0, out);
  assert.match(out, /^PASS\s+reserve —/m);
  assert.match(out, /^REFUSED\s+hook deny —.*permissionDecision: deny/m);
  assert.match(out, /^PASS\s+human approve —/m);
  assert.match(out, /^PASS\s+Done gate \(within budget\) —/m);
  assert.match(out, /^JUDGE PATH PASS — \d+\/\d+ steps: reserve -> measure -> hook deny \+ stop record -> human approve -> Done gate$/m);
});

test('first lines: README hook + Devpost tagline/description carry Forge/Jira/rovo:mcp, no TWG claim', () => {
  const readmeTop = read('README.md').split('\n').slice(0, 8).join('\n');
  assert.match(readmeTop, /^# Burnrate\+/m);
  assert.match(readmeTop, /Forge app for Jira/);
  assert.match(readmeTop, /rovo:mcp/);
  assert.match(readmeTop, /stopped .* before its next tool call|stops .* before its next tool call/);
  assert.match(readmeTop, /only a human can approve/);
  assert.match(readmeTop, /npm run judge/);
  assert.match(readmeTop, /[Nn]o Teamwork Graph claim/);

  const devpost = read('docs/DEVPOST-SUBMISSION.md');
  const tagline = devpost.split('## Tagline')[1].split('```')[1].trim();
  assert.match(tagline, /Forge app for Jira/);
  assert.match(tagline, /rovo:mcp/);
  assert.match(tagline, /before its next tool call/);
  assert.match(tagline, /only a human can approve/);
  assert.ok(!/\n/.test(tagline), 'tagline is one sentence on one line');
  assert.ok(tagline.length <= 200, `Devpost allows 200 characters, this is ${tagline.length}`);
  const description = devpost.split('## What it does')[1].split('```')[1].trim();
  const firstLines = description.split('\n').slice(0, 4).join('\n');
  assert.match(firstLines, /Forge app for Jira/);
  assert.match(firstLines, /rovo:mcp/);
  assert.match(firstLines, /vercel\.app\/#\/app\/proof/);
  assert.ok(!/npm run/.test(description), 'the description never sends a judge to a command that needs the repository');
  assert.match(firstLines, /[Nn]o Teamwork Graph claim/);

  // The manifest backs the claim: rovo:mcp present, no Teamwork Graph module.
  const manifest = read('manifest.yml');
  assert.match(manifest, /rovo:mcp:/);
  assert.ok(!/teamwork/i.test(manifest), 'no Teamwork Graph module is declared');
});
