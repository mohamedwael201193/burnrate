// The setup script: one line from the Setup tab connects a project folder, and says what the hook would answer.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GATE_URL, HOOK_URL, check, download, fromShell, mergeSettings, parseArgs, setup, toShell } from '../hooks/burnrate-setup.mjs';

const hookSource = fs.readFileSync(new URL('../hooks/burnrate-hook.mjs', import.meta.url), 'utf8');
const gateSource = fs.readFileSync(new URL('../hooks/burnrate-gate.mjs', import.meta.url), 'utf8');
const URLS = { mcp: 'https://example.invalid/mcp', ingest: 'https://example.invalid/ingest', rovo: 'https://example.invalid/forge/app' };
const ARGS = { check: false, issue: 'BURN-3', actor: 'acct-agent', ...URLS };
const SECRET = 'br1.BURN.setup--------------------------------------';
const budget = (spentUsd) => ({ issueKey: 'BURN-3', budgetUsd: 2, spentUsd, reservedUsd: 0, remainingUsd: 2 - spentUsd, verdict: spentUsd >= 2 ? 'over' : 'within' });

// Serves the hook download and the budget; counts anything sent to the stop address.
function rig({ spent = 2.37, status = 200, git = true, reserved = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-setup-'));
  if (git) fs.mkdirSync(path.join(dir, '.git', 'info'), { recursive: true });
  const seen = { stops: 0, runs: [], lines: [] };
  const fetchImpl = async (url, init) => {
    if (url === HOOK_URL) return new Response(hookSource);
    if (url === GATE_URL) return new Response(gateSource);
    if (String(url).endsWith('/burnrate/stop')) { seen.stops += 1; return new Response('{}'); }
    seen.secret = init.headers['x-burnrate-secret'];
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify({ ...budget(spent), ...(reserved ? { openReservations: [{ via: 'atlassian', remainingUsd: 0.5 }] } : {}) }) }] } }), { status });
  };
  const opts = { dir, env: {}, fetchImpl, ask: async () => SECRET, run: (cmd, args) => { seen.runs.push(args.join(' ')); return {}; }, say: (x) => seen.lines.push(x) };
  return { dir, seen, opts, settings: () => JSON.parse(fs.readFileSync(path.join(dir, '.claude/settings.local.json'), 'utf8')), vars: () => fromShell(fs.readFileSync(path.join(dir, '.claude/burnrate.env'), 'utf8')) };
}

test('setup: one run installs the hook, the cost reporting and the tools, and says the next call would be denied', async () => {
  const { dir, seen, opts, settings, vars } = rig();
  assert.equal(await setup(ARGS, opts), 0);
  assert.equal(fs.readFileSync(path.join(dir, 'hooks/burnrate-hook.mjs'), 'utf8'), hookSource);
  assert.equal(fs.readFileSync(path.join(dir, 'hooks/burnrate-gate.mjs'), 'utf8'), gateSource);
  assert.match(seen.lines.at(-1), /source \.claude\/burnrate\.env && node hooks\/burnrate-gate\.mjs claude$/);
  const s = settings();
  const env = vars();
  assert.equal(s.env, undefined, 'Claude Code ignores cost reporting set in a project folder, so none is written there');
  assert.equal(env.OTEL_RESOURCE_ATTRIBUTES, 'burnrate.issue=BURN-3');
  assert.equal(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT, URLS.ingest);
  assert.equal(env.BURNRATE_ISSUE, 'BURN-3');
  assert.match(s.hooks.PreToolUse[0].hooks[0].command, /burnrate-hook\.mjs/);
  assert.equal(s.hooks.SessionStart.length, 1);
  assert.deepEqual(seen.runs.slice(1).map((r) => r.split(' ')[4]), ['burnrate', 'burnrate-backup']);
  assert.equal(seen.secret, SECRET);
  assert.ok(seen.lines.some((l) => /^WOULD BE DENIED {2}the next tool call on BURN-3\. BURN-3 is OVER budget — spent \$2\.37 of \$2\.00/.test(l)), seen.lines.join('\n'));
  assert.equal(seen.stops, 0, 'a check is not an agent stop, so none is recorded');
  assert.ok(!seen.lines.join('\n').includes(SECRET), 'the secret is never printed');
  assert.equal(fs.readFileSync(path.join(dir, '.git/info/exclude'), 'utf8'), '.claude/settings.local.json\n.claude/burnrate.env\n');
  assert.equal(fs.statSync(path.join(dir, '.claude/burnrate.env')).mode & 0o077, 0, 'only the owner can read the file with the secret');
});

test('setup: a second run asks for nothing and adds nothing twice; the check alone reads the saved values', async () => {
  const { dir, seen, opts, settings } = rig({ spent: 1.2, reserved: true });
  await setup(ARGS, opts);
  const first = settings();
  await setup({ ...ARGS, issue: 'BURN-3' }, { ...opts, ask: async () => { throw new Error('asked again'); } });
  assert.deepEqual(settings(), first);
  assert.equal(fs.readFileSync(path.join(dir, '.git/info/exclude'), 'utf8').split('.claude/settings.local.json').length, 2);
  seen.lines.length = 0;
  assert.equal(await setup(parseArgs(['--check']), opts), 0);
  assert.match(seen.lines[0], /^RULE ON {3}a reservation made through the Atlassian MCP server/);
  assert.deepEqual(seen.lines.slice(1), ['WOULD RUN  the next tool call on BURN-3. AI budget $2.00, spent $1.20, reserved $0.00, remaining $0.80.']);
});

test('setup: other settings and other hooks in the file survive', () => {
  const theirs = { permissions: { allow: ['Read'] }, env: { FOO: '1' }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'lint' }] }], Stop: [{ hooks: [] }] } };
  const s = mergeSettings(theirs);
  assert.deepEqual(s.permissions, theirs.permissions);
  assert.deepEqual(s.env, { FOO: '1' });
  assert.equal(s.hooks.PreToolUse.length, 2);
  assert.equal(s.hooks.PreToolUse[0].hooks[0].command, 'lint');
  assert.deepEqual(s.hooks.Stop, theirs.hooks.Stop);
});

test('setup: refuses what it cannot use and changes nothing', async () => {
  assert.throws(() => parseArgs(['--issue', 'PROJ', '--mcp', URLS.mcp, '--ingest', URLS.ingest]), /issue key/);
  assert.throws(() => parseArgs(['--issue', 'BURN-3', '--mcp', 'http://example.com', '--ingest', URLS.ingest]), /https/);
  const a = rig();
  for (const bad of ['<agent secret from Setup>', 'br_from-an-older-version']) await assert.rejects(setup(ARGS, { ...a.opts, ask: async () => bad }), /not an agent secret/);
  await assert.rejects(setup(ARGS, { ...a.opts, ask: async () => SECRET.replace('BURN', 'PAY') }), /That secret is for PAY, and BURN-3 is in BURN/);
  await assert.rejects(setup(ARGS, { ...a.opts, fetchImpl: async () => new Response('nope', { status: 404 }) }), /Could not download the hook/);
  await assert.rejects(setup(ARGS, { ...a.opts, fetchImpl: async (u) => (u === HOOK_URL ? new Response(hookSource) : new Response('nope', { status: 404 })) }), /Could not download the gate/);
  // A changed file is not installed, whichever of the two it is and however small the change.
  const tampered = (which) => async (u) => new Response(u === which ? `${u === HOOK_URL ? hookSource : gateSource} ` : u === HOOK_URL ? hookSource : gateSource);
  for (const [url, what] of [[HOOK_URL, 'hook'], [GATE_URL, 'gate']]) await assert.rejects(setup(ARGS, { ...a.opts, fetchImpl: tampered(url) }), new RegExp(`The ${what} at .*its SHA-256 differs\\), so it was not installed`));
  assert.deepEqual(fs.readdirSync(a.dir), ['.git']);
  fs.mkdirSync(path.join(a.dir, '.claude'));
  fs.writeFileSync(path.join(a.dir, '.claude/settings.local.json'), '{ broken');
  await assert.rejects(setup(ARGS, a.opts), /left alone/);
  assert.equal(fs.readFileSync(path.join(a.dir, '.claude/settings.local.json'), 'utf8'), '{ broken');
});

test('setup: a stalled download is given up and tried once more, never waited on forever', async () => {
  let calls = 0;
  const stall = (url, { signal }) => { calls += 1; return new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason)); }); };
  const keep = setTimeout(() => {}, 5000); // AbortSignal.timeout alone does not keep the test process alive
  assert.equal(await download('https://example.com/x', stall, 20), '');
  assert.equal(calls, 2);
  assert.equal(await download('https://example.com/x', async (u, { signal }) => { calls += 1; return calls === 3 ? stall(u, { signal }) : new Response('hook'); }, 20), 'hook');
  clearTimeout(keep);
});

test('setup: a wrong secret is reported as not connected, never as a budget answer', async () => {
  const { seen, opts } = rig({ status: 401 });
  assert.equal(await setup(ARGS, opts), 1);
  assert.match(seen.lines.at(-1), /^NOT CONNECTED .*HTTP 401/);
  assert.equal((await check({ dir: opts.dir, env: {}, fetchImpl: opts.fetchImpl })).unread, true);
});

test('setup: the env file is read back by a real shell exactly as written', () => {
  const values = { A: "it's $HOME `x`", OTEL_EXPORTER_OTLP_HEADERS: `x-burnrate-secret=${SECRET}` };
  assert.deepEqual(fromShell(toShell(values)), values);
  const out = execFileSync('sh', ['-c', `${toShell(values)}printf '%s|%s' "$A" "$OTEL_EXPORTER_OTLP_HEADERS"`], { encoding: 'utf8' });
  assert.equal(out, `${values.A}|${values.OTEL_EXPORTER_OTLP_HEADERS}`);
});

test('setup: a fresh file turns the rule on; what a person writes by hand survives a second run, and the check applies it', async () => {
  for (const [line, value, rule, verdict] of [
    ["export BURNRATE_REQUIRE_RESERVATION='off'", 'off', /^RULE OFF/, /^WOULD RUN /],
    ['export BURNRATE_REQUIRE_RESERVATION=off # my choice', 'off', /^RULE OFF/, /^WOULD RUN /],
    ['BURNRATE_REQUIRE_RESERVATION="any"', 'any', /^RULE ON {3}a reservation from either/, /^WOULD BE DENIED .*RESERVATION_REQUIRED/],
    ['', 'atlassian', /^RULE ON {3}a reservation made through the Atlassian/, /^WOULD BE DENIED .*RESERVATION_REQUIRED/],
  ]) {
    const { dir, seen, opts, vars } = rig({ spent: 1.2 });
    await setup(ARGS, opts);
    assert.equal(vars().BURNRATE_REQUIRE_RESERVATION, 'atlassian', 'written explicitly on a fresh file');
    fs.appendFileSync(path.join(dir, '.claude/burnrate.env'), `${line}\n`);
    seen.lines.length = 0;
    assert.equal(await setup(parseArgs(['--check']), opts), 0);
    assert.match(seen.lines[0], rule, line);
    assert.match(seen.lines[1], verdict, line);
    await setup(ARGS, opts);
    assert.equal(vars().BURNRATE_REQUIRE_RESERVATION, value, line);
    assert.equal(seen.stops, 0);
  }
});

test('setup: three hooks, once each however often it runs, beside hooks already there; --actor is kept', async () => {
  const { dir, opts, settings, vars } = rig();
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  const theirs = { matcher: 'Edit', hooks: [{ type: 'command', command: 'node format.mjs' }] };
  fs.writeFileSync(path.join(dir, '.claude/settings.local.json'), JSON.stringify({ hooks: { PostToolUse: [theirs] } }));
  await setup(parseArgs(['--issue', 'BURN-3', '--mcp', URLS.mcp, '--ingest', URLS.ingest, '--actor', '712020:a-person']), opts);
  await setup({ ...ARGS, actor: undefined }, opts);
  const { hooks } = settings();
  assert.deepEqual([hooks.SessionStart.length, hooks.PreToolUse.length, hooks.PostToolUse.length], [1, 1, 2]);
  assert.deepEqual(hooks.PostToolUse[0], theirs);
  assert.equal(vars().BURNRATE_ACTOR, '712020:a-person', 'kept by a run without --actor');
  const reserve = new RegExp(hooks.PostToolUse[1].matcher);
  for (const name of ['mcp__burnrate__reserve-budget', 'mcp__atlassian__reserve-budget_production', 'mcp__burnrate-backup__reserve_budget']) assert.ok(reserve.test(name), name);
  for (const name of ['Bash', 'mcp__burnrate__get-budget', 'x_mcp__burnrate__reserve-budget']) assert.ok(!reserve.test(name), name);
  assert.throws(() => parseArgs(['--issue', 'BURN-3', '--mcp', URLS.mcp, '--ingest', URLS.ingest, '--actor', '<your Atlassian account ID>']), /--actor/);
});

test('setup: with no --actor given or saved it stops and says why, and installs nothing', async () => {
  const { dir, opts } = rig();
  await assert.rejects(setup({ ...ARGS, actor: undefined }, opts), /--actor/);
  assert.equal(fs.existsSync(path.join(dir, '.claude/burnrate.env')), false);
});

test('setup: a local file that is not the pinned one is kept and named; prices a person added survive a second run', async () => {
  const { dir, seen, opts, vars } = rig();
  await setup(ARGS, opts);
  fs.appendFileSync(path.join(dir, 'hooks/burnrate-gate.mjs'), '\n// changed here\n');
  fs.appendFileSync(path.join(dir, '.claude/burnrate.env'), "export BURNRATE_PRICES='{\"my-proxy/*\":{\"in\":1,\"out\":2}}'\n");
  seen.lines.length = 0;
  await setup(ARGS, opts);
  assert.ok(seen.lines.includes('kept   hooks/burnrate-hook.mjs'));
  assert.ok(seen.lines.some((l) => /^KEPT {3}hooks\/burnrate-gate\.mjs, but it is not the file this setup installs/.test(l)));
  assert.equal(vars().BURNRATE_PRICES, '{"my-proxy/*":{"in":1,"out":2}}');
});

test('setup: a hook file from an earlier version is left as it is, and the person is told what to do', async () => {
  const { dir, seen, opts } = rig();
  fs.mkdirSync(path.join(dir, 'hooks'), { recursive: true });
  const old = 'export async function decide() { return { action: "allow" }; }\nexport const sessionBriefing = async () => null;\n';
  fs.writeFileSync(path.join(dir, 'hooks/burnrate-hook.mjs'), old);
  await setup(ARGS, opts);
  assert.equal(fs.readFileSync(path.join(dir, 'hooks/burnrate-hook.mjs'), 'utf8'), old);
  assert.equal(seen.lines.filter((l) => /^OLD .*delete it and run this line again/.test(l)).length, 1);
});
