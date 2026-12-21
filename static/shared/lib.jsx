import React, { useState } from 'react';
import { fmtUsd } from '../../src/budget.js';
import { Num, useMounted, useSettled } from './motion.jsx';
export { Num };
export { default as BurnCurve } from './BurnCurve.jsx';

// One money formatter for backend messages and UI (2 decimals from $1, up to 4 below).
export const usd = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : fmtUsd(n));
export const when = (iso) => { if (!iso) return '—'; const d = new Date(iso); return Number.isNaN(+d) ? '—' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
export const LABEL = { within: 'Within budget', 'at-risk': 'At risk', over: 'Over budget' };
export const KIND = { spend: 'Spend', reserve: 'Reserved', release: 'Released', 'increase-request': 'Increase asked', approve: 'Approved', budget: 'Budget set' };

export function Chip({ verdict }) {
  return <span className={`chip ${verdict}`}>{LABEL[verdict] || '—'}</span>;
}

// Hairline strip: spent | reserved against the budget. Used large (meter) and small (tables).
// Fills grow from 0 on first mount (optionally staggered by row index `i`), then follow live updates.
export function Strip({ x, large = false, i = 0 }) {
  const go = useMounted();
  const settled = useSettled(1400);
  const total = Math.max(x.budgetUsd, x.spentUsd + x.reservedUsd, 1e-6);
  const p = (v) => `${Math.max(0, Math.min(100, (v / total) * 100))}%`;
  const delay = settled ? undefined : `${Math.min(i * 50, 350)}ms`;
  const t = delay ? { transitionDelay: delay } : null;
  const over = x.spentUsd + x.reservedUsd > x.budgetUsd;
  return (
    <div className={`strip${large ? ' lg' : ''}`} role="img" aria-label={`Spent ${usd(x.spentUsd)}, reserved ${usd(x.reservedUsd)} of ${usd(x.budgetUsd)} budget`}>
      <i className={`spent ${x.verdict}`} style={{ left: 0, width: go ? p(x.spentUsd) : 0, ...t }} />
      <i className="reserved" style={{ left: go ? p(x.spentUsd) : 0, width: go ? p(Math.min(x.reservedUsd, total - x.spentUsd)) : 0, ...t }} />
      {over && <i className="tick" style={{ left: p(x.budgetUsd), opacity: go ? 1 : 0 }} />}
    </div>
  );
}

export function Meter(x) {
  const pct = x.budgetUsd > 0 ? Math.round((x.spentUsd / x.budgetUsd) * 100) : null;
  return (
    <div>
      <Strip x={x} large />
      {pct != null && <div className="pct num">{pct}% of budget spent{x.spentUsd + x.reservedUsd > x.budgetUsd ? ', tick marks the budget' : ''}</div>}
      <div className="legend">
        <div><small>Spent</small><span className="v"><Num value={x.spentUsd} fmt={usd} /></span></div>
        <div><small>Reserved</small><span className="v"><Num value={x.reservedUsd} fmt={usd} /></span></div>
        <div><small>Remaining of <Num value={x.budgetUsd} fmt={usd} /></small><span className="v" style={x.remainingUsd < 0 ? { color: 'var(--bad)' } : undefined}><Num value={x.remainingUsd} fmt={usd} /></span></div>
      </div>
    </div>
  );
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* iframe may block clipboard */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}

export function CopyBlock({ text, label }) {
  const [s, setS] = useState('Copy');
  return (
    <div className="copywrap">
      <pre className="code" aria-label={label}>{text}</pre>
      <button className="btn" type="button" onClick={async () => { setS((await copyText(text)) ? 'Copied' : 'Select and copy'); setTimeout(() => setS('Copy'), 1800); }}>{s}</button>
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
    'export OTEL_EXPORTER_OTLP_HEADERS="x-burnrate-secret=<BURNRATE_SECRET>"',
    `export OTEL_RESOURCE_ATTRIBUTES="burnrate.issue=${issueKey || 'PROJ-123'}"`,
  ].join('\n');
  return {
    env,
    forgeMcp: `claude mcp add --transport http burnrate "${rovoMcpUrl || PH_ROVO}"`,
    hookMcp: `claude mcp add --transport http burnrate-backup "${mcpUrl || PH_MCP}" \\\n  --header "x-burnrate-secret: <BURNRATE_SECRET>"`,
  };
}

export function ConnectBlocks({ issueKey, info }) {
  const { env, forgeMcp, hookMcp } = connectText({ issueKey, ...(info || {}) });
  const noRovo = !info?.rovoMcpUrl;
  return (
    <div className="stack">
      <p className="note">Spend reaches this ticket only from a real Claude Code session. Set these before you start <span className="mono">claude</span>. <span className="mono">&lt;BURNRATE_SECRET&gt;</span> is the value an admin set with <span className="mono">forge variables set --encrypt BURNRATE_SECRET</span>.</p>
      <div className="b">1. Telemetry: real cost per request</div>
      <CopyBlock text={env} label="Claude Code OpenTelemetry environment variables" />
      <div className="b">2. Budget tools for the agent: Forge MCP (recommended)</div>
      <CopyBlock text={forgeMcp} label="claude mcp add command for the Forge MCP server" />
      <p className="note">Then run <span className="mono">/mcp</span> in Claude Code and sign in with Atlassian (OAuth); no secret goes in this command. An admin enables the app&apos;s tools once in Atlassian Administration, under the site&apos;s connected apps. Tools run with the signed-in user&apos;s permissions.{noRovo && ' The app id was not available here, so replace <APP_ID> with the id from the app manifest.'}</p>
      <div className="b">Fallback: webtrigger MCP with a shared secret</div>
      <CopyBlock text={hookMcp} label="claude mcp add command for the webtrigger MCP endpoint" />
      {!info?.ingestUrl && <p className="note err">Webtrigger URLs were not provided by the backend; replace the bracketed placeholders.</p>}
    </div>
  );
}

export async function enableTheme(view) {
  try { await view.theme.enable(); } catch { /* not in Forge (dev) */ }
}

// Dev-only banner. __SHIM__ is a compile-time constant (vite define): false in production builds, so this and the
// shim text are removed from the production dist.
export function ShimBanner() {
  return __SHIM__ ? <div className="shim" role="note">Local harness, recorded Claude Code spend. Not a live Forge site.</div> : null;
}
export const IS_SHIM = __SHIM__;
