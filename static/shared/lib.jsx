import React, { useState } from 'react';
import { fmtUsd } from '../../src/budget.js';
import { Glyph } from './Glyphs.jsx';

export { Glyph, Logo, KIND_GLYPH } from './Glyphs.jsx';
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

// Exact env vars + MCP commands for Claude Code. URLs come from getConnectInfo; when missing they are visible placeholders.
export function connectText({ issueKey, ingestUrl, mcpUrl, rovoMcpUrl }) {
  const ingest = ingestUrl || PH_INGEST;
  const env = [
    'export CLAUDE_CODE_ENABLE_TELEMETRY=1',
    'export OTEL_METRICS_EXPORTER=otlp',
    'export OTEL_LOGS_EXPORTER=otlp',
    'export OTEL_EXPORTER_OTLP_PROTOCOL=http/json',
    `export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT="${ingest}"`,
    `export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT="${ingest}"`,
    'export OTEL_EXPORTER_OTLP_HEADERS="x-burnrate-secret=<install secret from Setup>"',
    `export OTEL_RESOURCE_ATTRIBUTES="burnrate.issue=${issueKey || 'PROJ-123'}"`,
  ].join('\n');
  const hookEnv = [
    `export BURNRATE_MCP_URL="${mcpUrl || PH_MCP}"`,
    'export BURNRATE_SECRET="<install secret from Setup>"',
    `export BURNRATE_ISSUE="${issueKey || 'PROJ-123'}"`,
    'export BURNRATE_FAIL_CLOSED="true"',
  ].join('\n');
  const hooks = [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/hooks/burnrate-hook.mjs"' }];
  const hookSettings = JSON.stringify({
    hooks: { SessionStart: [{ hooks }], PreToolUse: [{ matcher: '.*', hooks }] },
  }, null, 2);
  return {
    env,
    forgeMcp: `claude mcp add --transport http burnrate "${rovoMcpUrl || PH_ROVO}"`,
    hookMcp: `claude mcp add --transport http burnrate-backup "${mcpUrl || PH_MCP}" \\\n  --header "x-burnrate-secret: <install secret from Setup>"`,
    hookEnv,
    hookSettings,
  };
}

export function ConnectBlocks({ issueKey, info }) {
  const { env, forgeMcp, hookMcp, hookEnv, hookSettings } = connectText({ issueKey, ...(info || {}) });
  const noRovo = !info?.rovoMcpUrl;
  return (
    <div className="steps">
      <p className="note">
        Spend reaches this ticket only from a real Claude Code session. Set these before you start <span className="mono">claude</span>.{' '}
        <span className="mono">&lt;install secret from Setup&gt;</span> is generated in this app: a site admin reveals or rotates it in the
        dashboard Setup tab (no Forge variable or terminal needed; a legacy <span className="mono">BURNRATE_SECRET</span> variable is still accepted if set).
      </p>
      <section className="step">
        <h3>Telemetry: real cost per request</h3>
        <CopyBlock title="Shell, 8 variables" text={env} label="Claude Code OpenTelemetry environment variables" />
      </section>
      <section className="step">
        <h3>Budget tools for the agent: Forge MCP (recommended)</h3>
        <p className="note">
          <b>First, once per install, an admin turns the tools on:</b> Atlassian Administration, Apps, Sites, this site, Connected apps,
          Burnrate+, Details, <b>Enable tools</b>. They are off by default, and until then the sign-in page has no site to pick.
          Burnrate cannot read that switch, so nothing here says whether it is on.
        </p>
        <CopyBlock title="Shell" text={forgeMcp} label="claude mcp add command for the Forge MCP server" />
        <p className="note">
          Then run <span className="mono">/mcp</span> in Claude Code and sign in with Atlassian (OAuth); no secret goes in this command.
          Tools run with the signed-in user&apos;s permissions.
          {noRovo && ' The app id was not available here, so replace <APP_ID> with the id from the app manifest.'}
        </p>
      </section>
      <section className="step">
        <h3>Fallback: webtrigger MCP with a shared secret</h3>
        <CopyBlock title="Shell" text={hookMcp} label="claude mcp add command for the webtrigger MCP endpoint" />
        {!info?.ingestUrl && <p className="note err">Webtrigger URLs were not provided by the backend; replace the bracketed placeholders.</p>}
      </section>
      <section className="step">
        <h3>Hard stop: install the PreToolUse hook</h3>
        <p className="note">
          The hook is what stops the agent mid-session: before every tool call it checks this issue&apos;s budget and denies the call
          while over budget. The Burnrate tools that cannot spend (get-budget, spend-report, request-increase, release-budget, including
          the <span className="mono">_development</span>/<span className="mono">_production</span> suffixed Forge MCP names) always pass, so the agent can ask a human. It never auto-approves.
        </p>
        <p className="note">
          From 80% spent it tells the agent to finish, summarise and ask, and denies starting subagents.
          The <span className="mono">SessionStart</span> entry opens each session with the budget and these rules.
        </p>
        <ol className="note">
          <li>Copy <span className="mono">hooks/burnrate-hook.mjs</span> from the Burnrate repo into your project at the same path.</li>
          <li>Merge this into <span className="mono">.claude/settings.json</span> (or copy <span className="mono">.claude/settings.example.json</span> from the repo):</li>
        </ol>
        <CopyBlock title=".claude/settings.json (merge)" text={hookSettings} label="Claude Code PreToolUse hook settings" />
        <p className="note">Then set the hook environment before starting <span className="mono">claude</span> (same install secret as above; keep it out of git — use <span className="mono">.claude/settings.local.json</span> or your shell):</p>
        <CopyBlock title="Shell, hook variables" text={hookEnv} label="Burnrate hook environment variables" />
        <p className="note">
          Fail-closed is the default: if the budget cannot be checked, tool calls are denied. Set <span className="mono">BURNRATE_FAIL_CLOSED=false</span> only
          if you would rather work continue unchecked. Verify: seed the sample (Setup), point <span className="mono">BURNRATE_ISSUE</span> at the over-budget
          sample issue, and ask Claude Code to run any tool — it is denied with the over-budget message, the stop is recorded on the
          issue (this panel and the dashboard then show “Agent stopped before &lt;tool&gt; — $x of $y”), while request-increase still works.
        </p>
      </section>
    </div>
  );
}

export async function enableTheme(view) {
  try {
    await view.theme.enable();
  } catch { /* not in Forge (dev) */ }
}

// Where the figure's numbers come from. One tag per stage.
export function sourceTag(at, stale) {
  const t = at ? ` ${clock(at)}` : '';
  if (stale) return { kind: 'stale', text: `Stale${t}` };
  return __SHIM__ ? { kind: 'recorded', text: __SHIM__ === 'mirror' ? 'Demo mirror' : 'Local harness' } : { kind: 'live', text: `Live${t}` };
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
    sub: __SHIM__ === 'mirror' ? 'By you, in the demo mirror' : 'By a person, in Jira',
    rows: slipRows(out),
    total: inc == null ? null : { k: 'Increase', v: `+${usd(inc)}` },
    partial: out.partial,
    seed: `${out.issueKey}${a.id || ''}${out.updatedAt || ''}`,
    copyText,
  };
}

// The gate sentence, from verdict and doneGate. "Done is blocked" only when the validator has run here.
export function gateText({ verdict, doneGate }) {
  if (verdict === 'unconfigured') return 'No budget set. Reservations are refused until a person sets one.';
  if (verdict === 'over') {
    return doneGate === 'attached'
      ? 'Done is blocked: spend is over budget. A human must approve an increase.'
      : 'Over budget. A person must approve more before the agent can continue.';
  }
  if (verdict === 'at-risk') return 'Reservations plus spend exceed the budget. Spend so far is still within it.';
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
// shim text are removed from the production dist. The mirror needs none: the page around the frame carries its label.
export function ShimBanner() {
  return __SHIM__ === 'harness' ? <div className="shim" role="note">Local harness: production code, Jira edges faked, SAMPLE data badged. Not a live Forge site.</div> : null;
}
export const IS_SHIM = Boolean(__SHIM__);
