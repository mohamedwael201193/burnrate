import React, { useState } from 'react';
import { fmtUsd, heldPhrase, needsPerson, waitsFor } from '../../src/budget.js';
import { Glyph } from './Glyphs.jsx';
import { CONNECTOR_SHA256, SETUP_SHA256 } from './pins.js';
import hookSource from '../../hooks/burnrate-hook.mjs?raw';

export { Glyph, Logo, KIND_GLYPH } from './Glyphs.jsx';
export { enableTheme } from './theme.js';
export { default as BurnCurve } from './BurnCurve.jsx';
export { default as Meter, Scale, usedPct, pctText, costUnknown } from './Meter.jsx';
export { default as Display, Reading, Lamps } from './Display.jsx';
export { default as Ask } from './Ask.jsx';
export { default as Seismo } from './Seismo.jsx';
export { default as Printer } from './Printer.jsx';
export { default as Journey } from './Journey.jsx';
export { default as TryChecks } from './TryChecks.jsx';
export { default as MoneyField } from './MoneyField.jsx';
export { default as StopBanner } from './StopBanner.jsx';
export { default as Listbox } from './Listbox.jsx';

// One money formatter for backend messages and UI (2 decimals from $1, up to 4 below).
export const usd = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : fmtUsd(n));

const fmtDate = (iso, opts) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(+d) ? '—' : d.toLocaleString(undefined, opts);
};
const TIME = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
export const when = (iso) => fmtDate(iso, { month: 'short', day: 'numeric', ...TIME });
export const clock = (iso) => fmtDate(iso, TIME);
export const day = (iso) => fmtDate(iso, { month: 'short', day: 'numeric' });

export const LABEL = { within: 'Within budget', 'at-risk': 'At risk', over: 'Over budget', unconfigured: 'No budget set' };
export const KIND = {
  spend: 'Spend',
  reserve: 'Reserved',
  release: 'Released',
  'increase-request': 'Increase asked',
  approve: 'Approved',
  reject: 'Rejected',
  budget: 'Budget set',
  expire: 'Reservation expired',
  stop: 'Agent stopped',
  'sample-clear': 'Sample cleared',
  ticket: 'Ticket redeemed',
  held: 'Spend held',
  confirm: 'Spend confirmed',
  provider: 'Provider receipt',
};

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Amount of an event as printed: spend is added to the ledger, the others name a sum.
export function eventAmount(e) {
  const amt = e.kind === 'spend' ? e.deltaUsd : e.amountUsd;
  return amt == null ? '' : `${e.kind === 'spend' ? '+' : ''}${usd(amt)}`;
}

// Second line of an event: model or actor, and tokens. Request and reservation ids
// stay in the data (keys, approve calls) but are never printed: they are noise to a
// human deciding, and the amount, actor and time already identify the row.
export function EventMeta({ e }) {
  const parts = [
    (e.sample === true || String(e.requestId || '').startsWith('sample-')) && !/\(SAMPLE\)/i.test(String(e.model || '')) ? 'SAMPLE' : null,
    e.model,
    e.who,
    e.kind === 'spend' && e.deltaTokens ? `${e.deltaTokens.toLocaleString('en-US')} tokens` : null,
    e.kind === 'spend' && e.unreservedUsd > 0 ? `${usd(e.unreservedUsd)} unreserved` : null,
    e.kind === 'expire' && e.count ? plural(e.count, 'reservation') : null,
    e.kind === 'ticket' ? 'a session took up its reservation' : null,
    e.code === 'COST_OUT_OF_RANGE' ? 'not counted: more than one request can cost' : e.kind === 'held' ? `not counted: reported ${heldPhrase({ held: [{ code: e.code, usd: 1 }] })}` : null,
    e.kind === 'spend' && e.adopted ? 'held until the ticket arrived' : null,
    e.kind === 'provider' ? `${usd(e.reportedUsd)} had been reported` : null,
    e.kind === 'confirm' && e.gapUsd > 0 ? `${usd(e.gapUsd)} the provider billed had not been reported` : null,
    e.kind === 'confirm' && e.heldUsd > 0 ? `${usd(e.heldUsd)} had been held` : null,
    e.kind === 'confirm' && e.sameAccount ? 'same account the agent reserved as' : null,
    e.kind === 'stop' && e.tool ? `before ${e.tool} — ${usd(e.spentUsd)} of ${usd(e.budgetUsd)}` : null,
  ].filter(Boolean);
  return <span className="em">{parts.map((p) => <span key={p}>{p}</span>)}</span>;
}

export function Chip({ verdict }) {
  return <span className={`chip ${verdict}`}>{LABEL[verdict] || '—'}</span>;
}

// Seeded sample money must never read as real spend. The backend tracks
// sampleSpendUsd/hasSampleSpend on every summary; events are the fallback
// for payloads that predate the counter.
export function hasSample(x) {
  if (!x) return false;
  if (x.hasSampleSpend === true || Number(x.sampleSpendUsd) > 0) return true;
  return (x.events || []).some((e) => e.sample === true || /\(SAMPLE\)/i.test(String(e.model || '')) || String(e.requestId || '').startsWith('sample-'));
}
export function SampleBadge({ x, amount }) {
  if (x && !hasSample(x)) return null;
  const amt = amount ?? x?.sampleSpendUsd;
  return (
    <span className="tag sample" title="Seeded sample spend, not real agent cost">
      Sample{Number(amt) > 0 ? ` ${usd(amt)}` : ''}
    </span>
  );
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* the iframe may block the clipboard */ }
  try {
    const t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  } catch {
    return false;
  }
}

// The copy button sits in its own bar above the text, so it can never cover a command.
export function CopyBlock({ text, label, title }) {
  const [state, setState] = useState('Copy');
  const copy = async () => {
    setState((await copyText(text)) ? 'Copied' : 'Select and copy');
    setTimeout(() => setState('Copy'), 1800);
  };
  return (
    <div className="code">
      <div className="code-bar">
        <span>{title}</span>
        <button className="btn small" type="button" onClick={copy} aria-live="polite">
          <Glyph name={state === 'Copied' ? 'check' : 'copy'} size={16} />
          {state}
        </button>
      </div>
      <pre tabIndex={0} aria-label={label}>{text}</pre>
    </div>
  );
}

const PH_INGEST = '<ingest webtrigger URL: forge webtrigger list>';
const PH_MCP = '<mcp webtrigger URL: forge webtrigger list>';
const PH_ROVO = 'https://mcp.atlassian.com/forge/<APP_ID>';
const PH_ACTOR = '<your Atlassian account ID>';
// Runs what was downloaded only if it is the file this build of the app knows. Node does the check, because the tools for it
// have a different name on every system.
export const checked = (file, hash) => `node -e 'const h=require("crypto").createHash("sha256").update(require("fs").readFileSync("${file}")).digest("hex");if(h!=="${hash}")throw new Error("${file} is not the file Burnrate Setup expects, do not run it")'`;
export const CONNECTOR_CHECK = checked('provider-receipt.mjs', CONNECTOR_SHA256);
const SETUP_URL = 'https://burnrate-plus.vercel.app/burnrate-setup.mjs'; // hooks/burnrate-setup.mjs, served next to the landing page

// Exact env vars + MCP commands for Claude Code. URLs come from getConnectInfo; when missing they are visible placeholders.
export function connectText({ issueKey, ingestUrl, mcpUrl, rovoMcpUrl, accountId }) {
  const ingest = ingestUrl || PH_INGEST;
  const actor = (mcpUrl && accountId) || PH_ACTOR; // no real addresses (the web page): no real account either
  const env = [
    'export CLAUDE_CODE_ENABLE_TELEMETRY=1',
    'export OTEL_METRICS_EXPORTER=otlp',
    'export OTEL_LOGS_EXPORTER=otlp',
    'export OTEL_EXPORTER_OTLP_PROTOCOL=http/json',
    `export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT="${ingest}"`,
    `export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT="${ingest}"`,
    'export OTEL_EXPORTER_OTLP_HEADERS="x-burnrate-secret=<agent secret from Setup>"',
    `export OTEL_RESOURCE_ATTRIBUTES="burnrate.issue=${issueKey || 'PROJ-123'}"`,
  ].join('\n');
  const hookEnv = [
    `export BURNRATE_MCP_URL="${mcpUrl || PH_MCP}"`,
    'export BURNRATE_SECRET="<agent secret from Setup>"',
    `export BURNRATE_ISSUE="${issueKey || 'PROJ-123'}"`,
    'export BURNRATE_FAIL_CLOSED="true"',
    'export BURNRATE_REQUIRE_RESERVATION="atlassian"',
    `export BURNRATE_ACTOR="${actor}"`,
  ].join('\n');
  const hooks = [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/hooks/burnrate-hook.mjs"' }];
  const hookSettings = JSON.stringify({
    hooks: { SessionStart: [{ hooks }], PreToolUse: [{ matcher: '.*', hooks }], PostToolUse: [{ matcher: '^mcp__.*__reserve[-_]budget.*$', hooks }] },
  }, null, 2);
  return {
    quick: `curl -fsSLO ${SETUP_URL} &&\n${checked('burnrate-setup.mjs', SETUP_SHA256)} &&\nnode burnrate-setup.mjs --issue ${issueKey || 'PROJ-123'} \\\n  --mcp "${mcpUrl || PH_MCP}" \\\n  --ingest "${ingest}" \\\n  --rovo "${rovoMcpUrl || PH_ROVO}" \\\n  --actor "${actor}"`,
    env,
    forgeMcp: `claude mcp add --transport http burnrate "${rovoMcpUrl || PH_ROVO}"`,
    hookMcp: `claude mcp add --transport http burnrate-backup "${mcpUrl || PH_MCP}" \\\n  --header "x-burnrate-secret: <agent secret from Setup>"`,
    hookEnv,
    hookSettings,
  };
}

export function ConnectBlocks({ issueKey, info, pickIssue }) {
  const [key, setKey] = useState(issueKey);
  const { quick, env, forgeMcp, hookMcp, hookEnv, hookSettings } = connectText({ issueKey: key, ...(info || {}) });
  return (
    <div className="steps">
      <section className="step">
        <h3>In your project folder</h3>
        {pickIssue && (
          <label className="field key-field"><span>Jira issue the agent will work on</span>
            <input value={key} onChange={(e) => setKey(e.target.value.trim().toUpperCase())} spellCheck="false" autoComplete="off" />
          </label>
        )}
        <CopyBlock title="Terminal" text={quick} label="Setup commands for this project folder" />
        <p className="note">
          The second line checks that the download is the file this app expects. The setup then asks for the project&apos;s agent secret, adds the hook and the cost reporting to this folder only, and ends by saying whether the
          next tool call on {key || 'the issue'} would run or be denied. Then start the agent
          with <span className="mono">source .claude/burnrate.env &amp;&amp; claude</span>.
          To ask again at any time: <span className="mono">node burnrate-setup.mjs --check</span>.
        </p>
        <p className="note">
          The reservation rule is on: the agent&apos;s first step is to reserve through the Atlassian MCP server, and until then its
          other tool calls are denied. <span className="mono">--actor</span> is your account; sign in to the Atlassian MCP server with the same one.
          To turn the rule off, set <span className="mono">BURNRATE_REQUIRE_RESERVATION=off</span> in <span className="mono">.claude/burnrate.env</span>.
          Where a site admin requires spend tickets, that setting is ignored.
        </p>
        {!info?.ingestUrl && <p className="note err">The two webtrigger addresses were not provided by the backend, so replace the bracketed placeholders.</p>}
      </section>
      <section className="step">
        <h3>Atlassian MCP, once per install</h3>
        <p className="note">
          An admin turns the tools on: Atlassian Administration, Apps, Sites, this site, Connected apps,
          Burnrate+, Details, <b>Enable tools</b>. They are off by default, and until then the sign-in page has no site to pick.
          Burnrate cannot read that switch, so nothing here says whether it is on.
          Then run <span className="mono">/mcp</span> in Claude Code and sign in. Tools run with that person&apos;s permissions.
        </p>
      </section>
      <details className="by-hand">
        <summary><Glyph name="chevron" size={16} />Set it up by hand instead</summary>
        <div className="steps">
          <section className="step">
            <h3>1. Cost reporting</h3>
            <p className="note">Set these before you start <span className="mono">claude</span>. Keep the secret out of git.</p>
            <CopyBlock title="Shell, 8 variables" text={env} label="Claude Code OpenTelemetry environment variables" />
          </section>
          <section className="step">
            <h3>2. Budget tools</h3>
            <CopyBlock title="Atlassian MCP, signed in as a person" text={forgeMcp} label="claude mcp add command for the Forge MCP server" />
            <CopyBlock title="Fallback, with the agent secret" text={hookMcp} label="claude mcp add command for the webtrigger MCP endpoint" />
          </section>
          <section className="step">
            <h3>3. The hook that stops the agent</h3>
            <p className="note">Save this file as <span className="mono">hooks/burnrate-hook.mjs</span> in your project.</p>
            <CopyBlock title="hooks/burnrate-hook.mjs" text={hookSource} label="The Burnrate hook, full source" />
            <CopyBlock title=".claude/settings.json (merge)" text={hookSettings} label="Claude Code hook settings" />
            <CopyBlock title="Shell, hook variables" text={hookEnv} label="Burnrate hook environment variables" />
          </section>
        </div>
      </details>
      <section className="step">
        <h3>What the hook does</h3>
        <p className="note">
          Before every tool call it checks this issue&apos;s budget. From 80% spent it tells the agent to finish and ask, and denies
          subagents. At 100% it denies every call except the four Burnrate tools that cannot spend, and records the stop on the issue.
          After a reserve call it redeems the ticket in the reply, which binds that reservation to the session.
          Atlassian adds <span className="mono">_development</span> or <span className="mono">_production</span> to those tool names; both pass.
          If the budget cannot be read, it denies too; <span className="mono">BURNRATE_FAIL_CLOSED=false</span> turns that off. It never approves anything.
        </p>
      </section>
    </div>
  );
}

// Where the figure's numbers come from. One tag per stage.
export function sourceTag(at, stale) {
  const t = at ? ` ${clock(at)}` : '';
  if (stale) return { kind: 'stale', text: `Stale${t}` };
  return __SHIM__ ? { kind: 'recorded', text: __SHIM__ === 'mirror' ? 'Web app, sample data' : 'Local harness' } : { kind: 'live', text: `Live${t}` };
}

// The rows of a receipt, every one from the approve resolver's answer.
export function slipRows(out) {
  const a = out.approved || {};
  return [
    { k: 'Issue', v: out.issueKey },
    { k: 'Asked by', v: a.who },
    { k: 'New budget', v: out.budgetUsd == null ? null : usd(out.budgetUsd) },
    { k: 'Spent', v: out.spentUsd == null ? null : usd(out.spentUsd) },
    { k: 'Remaining', v: out.remainingUsd == null ? null : usd(out.remainingUsd) },
    { k: 'Held', v: out.heldUsd > 0 ? `${usd(out.heldUsd)}, reported ${heldPhrase(out)}` : null },
    { k: 'Approved', v: out.updatedAt ? when(out.updatedAt) : null },
    { k: 'Self-approved', v: (out.selfApproved || a.selfApproved) ? 'Yes — project admin, solo-site exception' : null },
  ].filter((row) => row.v);
}

// What goes on the paper, in one place for the panel and the dashboard.
export function receipt(out) {
  const a = out.approved || {};
  const inc = out.grantedUsd ?? a.amountUsd;
  return {
    title: 'Increase approved',
    sub: __SHIM__ === 'mirror' ? 'By you, on the web page' : 'By a person, in Jira',
    rows: slipRows(out),
    total: inc == null ? null : { k: 'Increase', v: `+${usd(inc)}` },
    partial: out.partial,
    seed: `${out.issueKey}${a.id || ''}${out.updatedAt || ''}`,
    copyText,
  };
}

// The gate sentence, from verdict and doneGate. "Done is blocked" only when the validator has run here.
export function gateText(x) {
  const { verdict, doneGate } = x;
  if (verdict === 'unconfigured') return 'No budget set. Reservations are refused until a person sets one.';
  if (x.gapUsd > 0) return `${doneGate === 'attached' ? 'Done is blocked: the' : 'The'} provider billed ${usd(x.gapUsd)} that no agent reported. A person must count it.`;
  if (verdict === 'over') {
    return doneGate === 'attached'
      ? 'Done is blocked: spend is over budget. A human must approve an increase.'
      : 'Over budget. A person must approve more before the agent can continue.';
  }
  if (needsPerson(x)) return doneGate === 'attached' ? 'Done is blocked until a person confirms what the agent spent.' : 'A person must confirm what the agent spent.';
  if (verdict === 'at-risk') return 'Reservations plus spend exceed the budget. Spend so far is still within it.';
  if (waitsFor(x) === 'provider') return 'Inside budget. Done waits for a newer signed receipt from the provider.';
  if (waitsFor(x) === 'none') return 'Inside budget. No spend receipt yet, so Done waits for an agent’s reported cost or a person.';
  return doneGate === 'attached' ? 'Inside budget. The Done gate is open.' : 'Inside budget.';
}

// When the validator last actually ran. "Attached" alone would keep claiming
// a gate forever after an admin detaches it; the last-run time is the honest
// version of that claim.
export function gateLastText(x) {
  const at = x?.gateLastSeenAt || x?.gateSeenAt;
  return at ? `Done gate last ran ${when(at)}.` : 'Done gate has not run here yet: an admin adds the Burnrate validator to Done once (Setup).';
}

// Dev-only banner. __SHIM__ is a compile-time constant (vite define): false in production builds, so this and the
// shim text are removed from the production dist. The web page carries its own label (App.jsx).
export function ShimBanner() {
  return __SHIM__ === 'harness' ? <div className="shim" role="note">Local harness: production code, Jira edges faked, SAMPLE data badged. Not a live Forge site.</div> : null;
}
export const IS_SHIM = Boolean(__SHIM__);
