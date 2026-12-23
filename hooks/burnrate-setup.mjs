#!/usr/bin/env node
// Connects one project folder to one Jira issue's Burnrate budget, then checks that it works.
//
//   node burnrate-setup.mjs --issue BURN-1 --mcp <mcp webtrigger URL> --ingest <ingest webtrigger URL> --actor <account ID> [--rovo <Forge MCP URL>]
//   node burnrate-setup.mjs --check        only ask what the hook would answer now, and whether the reservation rule is on
//
// The Burnrate Setup tab in Jira prints the first line with your site's values. What it does, all inside this folder:
//   1. hooks/burnrate-hook.mjs       the PreToolUse hook, and hooks/burnrate-gate.mjs, which prices each model request before it
//                                    is sent. Each is kept if it is there, downloaded if it is not. A download is used only if its
//                                    SHA-256 is the one written in this file; anything else and nothing is changed.
//   2. .claude/settings.local.json   the hook entries, merged into what the file already has.
//   3. .claude/burnrate.env          cost reporting, the budget address and the project's agent secret. Kept out of git.
//   4. claude mcp add                the budget tools, if the claude command is installed.
// Then start Claude Code from a shell that has read that file:  source .claude/burnrate.env && node hooks/burnrate-gate.mjs claude
// Plain claude works too. Then only the hook checks the budget, before each tool call, so the last answers can go over it.
// Claude Code ignores cost reporting set by a project folder, so a person has to turn it on in their own shell. Without the
// file the hook has no address to ask and denies every tool call, so a forgotten step cannot spend unseen.
// The reservation rule is on: the agent's first tool call is refused until it has reserved through the Atlassian MCP server.
// The hook binds that reservation to the session when the reserve call returns. A person can turn the rule off with
// BURNRATE_REQUIRE_RESERVATION=off in .claude/burnrate.env, unless a site admin requires spend tickets.
// The secret is asked for on screen and never printed. It is sent only to the two URLs given here.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HOOK_URL = 'https://burnrate-james32135s-projects.vercel.app/burnrate-hook.mjs';
export const GATE_URL = 'https://burnrate-james32135s-projects.vercel.app/burnrate-gate.mjs';
const HOOK = 'hooks/burnrate-hook.mjs';
const GATE = 'hooks/burnrate-gate.mjs';
// SHA-256 of the two files this version installs, written by scripts/pins.mjs and checked by test/pins.test.js.
export const PINS = {
  [HOOK]: '3f745af442d46e4655ba347677871bb1aac03c1c4d4d7c6d1e3ac281033b2842',
  [GATE]: '8186026b44e584614e8c84cef98f1d2d2d0a8414d8dda1f7ac58697358bab8fe',
};
export const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const SETTINGS = '.claude/settings.local.json';
const ENV_FILE = '.claude/burnrate.env';
const START = `source ${ENV_FILE} && node ${GATE} claude`;
const HOOK_COMMAND = 'node "$CLAUDE_PROJECT_DIR/hooks/burnrate-hook.mjs"';
const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const SECRET = /^br1\.([A-Z][A-Z0-9_]+)\.[\w-]{43}$/; // src/secret.js: it names the one project it opens
const ACCOUNT_ID = /^[A-Za-z0-9:_-]{1,128}$/;
const RESERVE_MATCHER = '^mcp__.*__reserve[-_]budget.*$'; // anchored: Claude Code reads a matcher as an unanchored regex
const REDEEMS = 'export async function redeem('; // a hook without it cannot redeem tickets
const safeUrl = (u) => /^https:\/\//i.test(u) || /^http:\/\/(127\.0\.0\.1|localhost)([:/]|$)/i.test(u);

export function parseArgs(argv) {
  const out = { check: argv.includes('--check') };
  for (const name of ['issue', 'mcp', 'ingest', 'rovo', 'actor']) {
    const i = argv.indexOf(`--${name}`);
    if (i >= 0) out[name] = String(argv[i + 1] || '').trim();
  }
  if (out.check) return out;
  if (!ISSUE_KEY.test(out.issue || '')) throw new Error('--issue needs a Jira issue key, for example BURN-1');
  for (const name of ['mcp', 'ingest']) if (!safeUrl(out[name] || '')) throw new Error(`--${name} needs the https address shown in the Burnrate Setup tab`);
  if (out.rovo && !safeUrl(out.rovo)) throw new Error('--rovo needs an https address');
  if (out.actor !== undefined && !ACCOUNT_ID.test(out.actor)) throw new Error('--actor needs your Atlassian account ID, as the Burnrate Setup tab prints it');
  return out;
}

// The variables Claude Code reads for cost reporting, and the ones the hook reads.
export const envFor = ({ issue, mcp, ingest, secret }) => ({
  CLAUDE_CODE_ENABLE_TELEMETRY: '1',
  OTEL_METRICS_EXPORTER: 'otlp',
  OTEL_LOGS_EXPORTER: 'otlp',
  OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
  OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: ingest,
  OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: ingest,
  OTEL_EXPORTER_OTLP_HEADERS: `x-burnrate-secret=${secret}`,
  OTEL_RESOURCE_ATTRIBUTES: `burnrate.issue=${issue}`,
  BURNRATE_MCP_URL: mcp,
  BURNRATE_SECRET: secret,
  BURNRATE_ISSUE: issue,
});

const quote = (v) => `'${String(v).replaceAll("'", "'\\''")}'`;
export const toShell = (values) => `${Object.entries(values).map(([k, v]) => `export ${k}=${quote(v)}`).join('\n')}\n`;
export const fromShell = (text) => Object.fromEntries([...text.matchAll(/^export (\w+)='(.*)'$/gm)].map(([, k, v]) => [k, v.replaceAll("'\\''", "'")]));

// The one setting a person changes in the file by hand, quoted or not. A second run keeps it.
const POLICY = 'BURNRATE_REQUIRE_RESERVATION';
const readEnvFile = (file) => {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  const added = [...text.matchAll(/^[ \t]*(?:export[ \t]+)?BURNRATE_REQUIRE_RESERVATION=(["']?)([\w-]*)\1/gm)].at(-1);
  return { ...fromShell(text), ...(added ? { [POLICY]: added[2] } : {}) };
};

// Adds our three hook entries. Everything else in the file stays, and running it twice adds nothing twice.
export function mergeSettings(current) {
  const next = { ...current, hooks: { ...current.hooks } };
  const mine = (entry) => (entry.hooks || []).some((h) => String(h.command || '').includes('burnrate-hook.mjs'));
  const entry = { hooks: [{ type: 'command', command: HOOK_COMMAND, timeout: 10 }] };
  next.hooks.SessionStart = [...(next.hooks.SessionStart || []).filter((x) => !mine(x)), entry];
  next.hooks.PreToolUse = [...(next.hooks.PreToolUse || []).filter((x) => !mine(x)), { matcher: '*', ...entry }];
  next.hooks.PostToolUse = [...(next.hooks.PostToolUse || []).filter((x) => !mine(x)), { matcher: RESERVE_MATCHER, ...entry }];
  return next;
}

// What the installed hook would answer to the next tool call. It asks the real budget and records no stop on the issue.
export async function check({ dir, env, fetchImpl = fetch }) {
  const { decide, sessionBriefing, parseBudget, reservationPolicy } = await import(pathToFileURL(path.join(dir, HOOK)));
  let budget = null;
  const quiet = async (url, init) => {
    if (String(url).endsWith('/burnrate/stop')) return new Response('{}');
    const res = await fetchImpl(url, init);
    if (res.ok) budget = parseBudget?.(await res.clone().json().catch(() => null)) || budget;
    return res;
  };
  const d = await decide({ input: { hook_event_name: 'PreToolUse', tool_name: 'Bash' }, env, fetchImpl: quiet });
  const briefing = d.reason || d.context ? '' : String(await sessionBriefing({ env, fetchImpl }) || '').split(/ (?:Reserve with|Your first step)/)[0].replace(/^Burnrate: this session works on \S+\. /, '');
  const text = String(d.reason || d.context || briefing).replace(/^Burnrate( budget guard)?: /, '').split(' This tool call is denied.')[0];
  // An older hook has no rule of this kind to report.
  const policy = reservationPolicy?.(env, budget);
  const rule = !reservationPolicy || !budget ? null
    : budget.ticketsRequired === true ? 'RULE ON   a site admin requires spend tickets: each session reserves through the Atlassian MCP server before any other tool. No local setting turns that off.'
      : !policy ? `RULE OFF  no reservation is needed before tools run. Remove ${POLICY} from ${ENV_FILE} to turn the rule on.`
        : `RULE ON   a reservation ${policy === 'any' ? 'from either MCP server' : 'made through the Atlassian MCP server'} is needed before other tools. ${POLICY}=off in ${ENV_FILE} turns this off.`;
  return { denied: d.action === 'deny', unread: /could not check the budget/.test(text), text, rule };
}

function askSecret() {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) { reject(new Error('Set BURNRATE_SECRET, or run this in a terminal so it can ask for the agent secret')); return; }
    stdout.write('Agent secret of the project (Burnrate Setup, step 1; not shown while you paste): ');
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    let got = '';
    const done = (fn, v) => { stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', on); stdout.write('\n'); fn(v); };
    const on = (chunk) => {
      for (const c of chunk.replace(/\u001b\[20[01]~/g, '')) { // some terminals wrap a paste in these marks
        if (c === '\r' || c === '\n') { done(resolve, got.trim()); return; }
        if (c === '\u0003') { done(reject, new Error('Stopped, nothing was changed')); return; }
        got = c === '\u007f' ? got.slice(0, -1) : got + c;
      }
    };
    stdin.on('data', on);
  });
}

// Two tries, and never a silent wait: a stalled connection gives up after ms. Returns '' when both fail.
export async function download(url, fetchImpl = fetch, ms = 15000) {
  for (let i = 0; i < 2; i += 1) {
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(ms) });
      if (res.ok) return await res.text();
    } catch { /* stalled or offline: try once more */ }
  }
  return '';
}

const readSettings = (file) => {
  if (!fs.existsSync(file)) return {};
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error(`${SETTINGS} is not valid JSON, so it was left alone. Fix it and run this again`); }
};

export async function setup(args, { dir = process.cwd(), env = process.env, fetchImpl = fetch, ask = askSecret, run = spawnSync, say = console.log } = {}) {
  const file = path.join(dir, SETTINGS);
  const envFile = path.join(dir, ENV_FILE);
  const settings = readSettings(file);
  const saved = readEnvFile(envFile);
  const report = async (values) => {
    const c = await check({ dir, env: values, fetchImpl });
    if (c.unread) { say(`NOT CONNECTED  ${c.text}`); return 1; }
    if (c.rule) say(c.rule);
    say(`${c.denied ? 'WOULD BE DENIED' : 'WOULD RUN'}  the next tool call on ${values.BURNRATE_ISSUE}. ${c.text}`.trim());
    return 0;
  };
  if (args.check) {
    if (!fs.existsSync(path.join(dir, HOOK))) throw new Error(`${HOOK} is not here. Run the setup line from the Burnrate Setup tab first`);
    return report({ ...env, ...saved });
  }

  const project = args.issue.slice(0, args.issue.lastIndexOf('-'));
  const same = saved.BURNRATE_MCP_URL === args.mcp && SECRET.exec(saved.BURNRATE_SECRET || '')?.[1] === project;
  const secret = String(env.BURNRATE_SECRET || (same && saved.BURNRATE_SECRET) || await ask()).trim();
  const opens = SECRET.exec(secret)?.[1];
  if (!opens) throw new Error('That is not an agent secret. It starts with br1. and the project key; make one in the Burnrate Setup tab. Nothing was changed');
  if (opens !== project) throw new Error(`That secret is for ${opens}, and ${args.issue} is in ${project}. Nothing was changed`);

  const actor = args.actor || saved.BURNRATE_ACTOR;
  if (!actor) throw new Error('--actor is missing. It is the Atlassian account ID that reserves, as the Burnrate Setup tab prints it; a ticket is not redeemed without it. Nothing was changed');

  const texts = {};
  for (const [name, url, what] of [[HOOK, HOOK_URL, 'hook'], [GATE, GATE_URL, 'gate']]) {
    if (fs.existsSync(path.join(dir, name))) continue;
    texts[name] = await download(url, fetchImpl);
    if (!texts[name]) throw new Error(`Could not download the ${what} from ${url}. Nothing was changed. Run the same line again`);
    if (sha256(texts[name]) !== PINS[name]) throw new Error(`The ${what} at ${url} is not the file this setup was made for (its SHA-256 differs), so it was not installed. Nothing was changed. Copy the setup line from the Burnrate Setup tab again`);
  }
  for (const name of [HOOK, GATE]) {
    if (!texts[name]) {
      const text = fs.readFileSync(path.join(dir, name), 'utf8');
      say(name === HOOK && !text.includes(REDEEMS) ? `OLD    ${name} is from an earlier version and cannot redeem tickets: delete it and run this line again`
        : sha256(text) === PINS[name] ? `kept   ${name}`
          : `KEPT   ${name}, but it is not the file this setup installs: an earlier version, or changed here. To replace it, delete it and run this line again`);
      continue;
    }
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), texts[name]);
    say(`added  ${name}`);
  }

  const own = Object.fromEntries(Object.entries(saved).filter(([k]) => k.startsWith('BURNRATE_'))); // what a person added stays, prices for example
  const values = { ...own, ...envFor({ ...args, secret }), [POLICY]: POLICY in saved ? saved[POLICY] : 'atlassian', BURNRATE_ACTOR: actor };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(mergeSettings(settings), null, 2)}\n`);
  fs.writeFileSync(envFile, toShell(values), { mode: 0o600 });
  fs.chmodSync(envFile, 0o600);
  say(`wrote  ${SETTINGS} and ${ENV_FILE}`);
  const exclude = path.join(dir, '.git', 'info', 'exclude');
  if (fs.existsSync(path.join(dir, '.git', 'info'))) {
    const had = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
    const missing = [SETTINGS, ENV_FILE].filter((x) => !had.split('\n').includes(x));
    if (missing.length) fs.writeFileSync(exclude, `${had}${had && !had.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
  } else say(`note   this is not the top of a git repository. Keep ${ENV_FILE} out of git: it holds the secret`);

  const add = (name, url, extra = []) => run('claude', ['mcp', 'add', '--transport', 'http', name, url, ...extra], { cwd: dir, stdio: 'ignore' });
  const cli = !run('claude', ['--version'], { stdio: 'ignore' }).error;
  if (cli) {
    if (args.rovo) add('burnrate', args.rovo);
    add('burnrate-backup', args.mcp, ['--header', `x-burnrate-secret: ${secret}`]);
    say(`added  the budget tools to Claude Code${args.rovo ? '. For the Atlassian ones, run /mcp in Claude Code and sign in' : ''}`);
  } else say('note   the claude command was not found, so the budget tools were not added. The Setup tab shows how to add them by hand');

  const code = await report({ ...env, ...values });
  if (!code) say(`Now start the agent; its cost lands on ${args.issue}:  ${START}`);
  return code;
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  Promise.resolve().then(() => setup(parseArgs(process.argv.slice(2)))).then((code) => process.exit(code), (e) => { // exit at once: a stalled connection would keep the terminal waiting
    console.error(`Burnrate setup: ${e?.message || e}.`);
    process.exit(1);
  });
}
