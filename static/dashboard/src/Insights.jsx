import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { Glyph, day, plural, usd } from '../../shared/lib.jsx';

// Project caps, the 80% alert, forecast and CSV export, read defensively from the
// getDashboard payload (projectCaps / alert80 / forecast). Every block renders only
// when its field is present and carries a value we can name; unknown shapes are
// skipped, never guessed into numbers. Field aliases cover the plausible spellings
// so a backend rename does not blank the section.

const num = (...vals) => {
  for (const v of vals) if (v != null && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const rowsOf = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : []);

// projectCaps: [{projectKey|project|key, capUsd|limitUsd|cap, spentUsd?}] or a map
// {PROJ: capUsd | {capUsd, spentUsd}}. Spent falls back to summing the visible
// ledgers of that project, which is the same spend the board shows.
export function normalizeCaps(d) {
  // Preferred: backend project totals (spent + reserved against the cap, pctOfCap).
  if (Array.isArray(d?.projects) && d.projects.length) {
    // Every visible project, cap set or not: an unset cap still gets its row (and
    // the set-cap control), otherwise the feature is invisible until configured.
    return d.projects.flatMap((c) => {
      if (!c?.projectKey) return [];
      const capUsd = num(c.capUsd);
      const spentUsd = num(c.spentUsd) ?? 0;
      const reservedUsd = num(c.reservedUsd) ?? 0;
      const set = capUsd != null && capUsd > 0;
      return [{
        projectKey: c.projectKey, capUsd: set ? capUsd : null, spentUsd, reservedUsd,
        pct: set ? num(c.pctOfCap) ?? ((spentUsd + reservedUsd) / capUsd) * 100 : null,
        alert80: c.alert80 === true, overCap: c.overCap === true,
      }];
    });
  }
  const raw = d?.projectCaps ?? d?.projectCap;
  if (!raw) return [];
  const list = Array.isArray(raw)
    ? raw
    : Object.entries(raw).map(([k, v]) => (v && typeof v === 'object' ? { projectKey: k, ...v } : { projectKey: k, capUsd: v }));
  return list.flatMap((c) => {
    if (!c || typeof c !== 'object') return [];
    const projectKey = c.projectKey || c.project || c.key || c.name;
    const capUsd = num(c.capUsd, c.limitUsd, c.cap, c.amountUsd);
    if (!projectKey || capUsd == null || capUsd <= 0) return [];
    const spentUsd = num(c.spentUsd, c.usedUsd) ?? (d.ledgers || [])
      .filter((x) => String(x.issueKey).split('-')[0] === projectKey)
      .reduce((s, x) => s + (Number(x.spentUsd) || 0), 0);
    return [{ projectKey, capUsd, spentUsd, reservedUsd: 0, pct: (spentUsd / capUsd) * 100 }];
  });
}

// alert80: true, a list of {issueKey|projectKey, pct|percent|usedPct, spentUsd,
// budgetUsd|capUsd, message}, or {issues|items: [...]}. `true` alone is named from
// the ledgers themselves (spent at or past 80% of budget), not left vague.
export function normalizeAlerts(d) {
  const raw = d?.alert80;
  if (!raw) {
    // Backend shape: alert80 per ledger (spent + reserved reached 80% of budget).
    return (d?.ledgers || []).filter((x) => x.alert80 === true).map((x) => ({
      label: x.issueKey,
      pct: num(x.committedPct, x.pctUsed),
      spentUsd: (Number(x.spentUsd) || 0) + (Number(x.reservedUsd) || 0),
      limitUsd: x.budgetUsd,
      message: null,
    }));
  }
  const pctOf = (a) => {
    const p = num(a.pct, a.percent, a.usedPct, a.pctUsed);
    if (p == null) return null;
    return p <= 2 ? p * 100 : p; // fraction (0.85) or percent (85)
  };
  const fromLedger = (x) => ({
    label: x.issueKey,
    pct: x.budgetUsd > 0 ? (x.spentUsd / x.budgetUsd) * 100 : null,
    spentUsd: x.spentUsd,
    limitUsd: x.budgetUsd,
    message: null,
  });
  if (raw === true) {
    return (d.ledgers || []).filter((x) => x.budgetUsd > 0 && x.spentUsd >= 0.8 * x.budgetUsd).map(fromLedger);
  }
  const list = Array.isArray(raw) ? raw : rowsOf(raw.issues || raw.items || raw);
  return list.flatMap((a) => {
    if (!a || typeof a !== 'object') return [];
    const label = a.issueKey || a.projectKey || a.project || a.key || a.name;
    const message = typeof (a.message || a.text) === 'string' ? a.message || a.text : null;
    if (!label && !message) return [];
    return [{
      label,
      pct: pctOf(a),
      spentUsd: num(a.spentUsd, a.usedUsd),
      limitUsd: num(a.budgetUsd, a.capUsd, a.limitUsd),
      message,
    }];
  });
}

// forecast: one object or a list per project/issue. Only named quantities render:
// a daily burn, days until the cap, the date it lands, a projected total.
export function normalizeForecast(d) {
  // Backend shape: forecast per project (against its cap) and per ledger (against
  // its budget). Project forecasts win; ledger ones fill in, soonest first.
  const fromProjects = (Array.isArray(d?.projects) ? d.projects : [])
    .filter((c) => c?.forecast && num(c.forecast.burnRateUsdPerDay) != null)
    .map((c) => ({ label: c.projectKey, forecast: c.forecast }));
  const fromLedgers = (d?.ledgers || [])
    .filter((x) => x.forecast && num(x.forecast.burnRateUsdPerDay) != null)
    .sort((a, b) => (num(a.forecast.daysToExhaustion) ?? Infinity) - (num(b.forecast.daysToExhaustion) ?? Infinity))
    .slice(0, 3)
    .map((x) => ({ label: x.issueKey, forecast: x.forecast }));
  const picked = fromProjects.length ? fromProjects : fromLedgers;
  if (picked.length) {
    return picked.flatMap(({ label, forecast: f }) => {
      const parts = forecastParts(f);
      return parts.length ? [{ label, parts }] : [];
    });
  }
  const raw = d?.forecast;
  if (!raw) return [];
  if (typeof raw === 'string') return [{ label: null, parts: [raw] }];
  return rowsOf(raw).flatMap((f) => {
    if (!f || typeof f !== 'object') return [];
    const parts = forecastParts(f);
    if (!parts.length) return [];
    return [{ label: f.projectKey || f.issueKey || f.project || f.key || f.name || null, parts }];
  });
}

function forecastParts(f) {
  const parts = [];
  const daily = num(f.burnRateUsdPerDay, f.dailyUsd, f.burnPerDayUsd, f.perDayUsd, f.rateUsdPerDay, f.dailyBurnUsd);
  if (daily != null) parts.push(`burning ${usd(daily)} a day`);
  const days = num(f.daysToExhaustion, f.daysToCap, f.daysUntilCap, f.daysLeft, f.etaDays);
  if (days != null && days <= 0) parts.push('no headroom left at this burn rate');
  else if (days != null && days < 1) parts.push('runs out within a day');
  else if (days != null) parts.push(`runs out in about ${plural(Math.round(days), 'day')}`);
  const at = f.projectedExhaustionAt || f.capHitAt || f.exhaustsAt || f.hitCapAt || f.eta;
  if (days > 0 && typeof at === 'string' && !Number.isNaN(+new Date(at))) parts.push(`around ${day(at)}`);
  const projected = num(f.projectedUsd, f.projectedSpendUsd, f.endUsd, f.forecastUsd);
  if (projected != null) parts.push(`projected ${usd(projected)}`);
  return parts;
}

export function Alert80({ d }) {
  const alerts = normalizeAlerts(d);
  if (!alerts.length) return null;
  return (
    <section className="alert80" role="alert" aria-label="80 percent budget alert">
      <Glyph name="ask" />
      <div>
        <p><b>80% alert</b> <span className="muted">spent plus reserved has reached 80% of budget</span></p>
        <ul>
          {alerts.map((a, i) => (
            <li key={`${a.label || 'alert'}-${i}`} className="num">
              {a.message || (
                <>
                  {a.label && <b className="mono">{a.label}</b>}
                  {a.pct != null && <> at {Math.round(a.pct)}% committed</>}
                  {a.spentUsd != null && a.limitUsd != null && <> ({usd(a.spentUsd)} of {usd(a.limitUsd)})</>}
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Insights({ d, refresh }) {
  const caps = normalizeCaps(d);
  const forecast = normalizeForecast(d);
  if (!caps.length && !forecast.length) return null;
  return (
    <section className="insights" aria-label="Project caps and forecast">
      {caps.length > 0 && (
        <div className="caps">
          <h2>Project cap</h2>
          <ul>
            {caps.map((c) => <CapRow key={c.projectKey} c={c} d={d} refresh={refresh} />)}
          </ul>
        </div>
      )}
      {forecast.length > 0 && (
        <div className="forecast">
          <h2>Forecast</h2>
          <ul>
            {forecast.map((f, i) => (
              <li key={`${f.label || 'forecast'}-${i}`} className="num">
                {f.label && <b className="mono">{f.label}</b>} {f.parts.join(' · ')}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// One project cap row. Setting a cap is project-admin work on the backend; the
// control is shown to everyone and the backend's refusal is shown verbatim.
function CapRow({ c, d, refresh }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const tone = c.pct == null ? 'within' : c.pct >= 100 ? 'over' : c.pct >= 80 ? 'at-risk' : 'within';

  const setCap = async () => {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0) {
      setMsg({ bad: true, text: 'Type a cap above $0.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const issueKey = (d.ledgers || []).find((x) => (x.projectKey || String(x.issueKey).split('-')[0]) === c.projectKey)?.issueKey;
      const out = await invoke('setProjectCap', { projectKey: c.projectKey, capUsd: v, issueKey });
      if (out?.ok === false) throw new Error(out.reason || out.error || 'The backend refused that.');
      setMsg({ text: `Cap set to ${usd(v)} for ${c.projectKey}.` });
      setValue('');
      await refresh?.();
    } catch (e) {
      setMsg({ bad: true, text: String(e?.message || e) });
    }
    setBusy(false);
  };

  return (
    <li>
      <p className="cap-top num">
        <b className="mono">{c.projectKey}</b>
        {c.pct != null && <span className={`cap-pct ${tone}`}>{Math.round(c.pct)}%</span>}
        <span className="muted">
          {usd(c.spentUsd)} spent{c.reservedUsd > 0 ? ` + ${usd(c.reservedUsd)} reserved` : ''}
          {c.capUsd != null ? ` of ${usd(c.capUsd)} cap` : ', no cap set'}
        </span>
        {(c.alert80 || c.pct >= 80) && !c.overCap && c.pct < 100 && <span className="cap-flag">Past 80% of cap</span>}
        {(c.overCap || c.pct >= 100) && <span className="cap-flag over">Cap passed</span>}
      </p>
      {c.pct != null && (
        <div className="cap-bar" role="img" aria-label={`${c.projectKey}: ${usd(c.spentUsd)} spent${c.reservedUsd > 0 ? ` and ${usd(c.reservedUsd)} reserved, held not spent` : ''}, ${Math.round(c.pct)} percent of its ${usd(c.capUsd)} cap`}>
          <span className={tone} style={{ width: `${Math.min(100, Math.max(0, (c.spentUsd / c.capUsd) * 100))}%` }} />
          {c.reservedUsd > 0 && (
            <span className="cap-res" style={{ width: `${Math.max(0, Math.min(100 - (c.spentUsd / c.capUsd) * 100, (c.reservedUsd / c.capUsd) * 100))}%` }} />
          )}
        </div>
      )}
      <div className="cap-set">
        <span className="muted" aria-hidden="true">$</span>
        <input
          inputMode="decimal"
          aria-label={`${c.capUsd != null ? 'New cap' : 'Cap'} for project ${c.projectKey}, in USD`}
          placeholder={c.capUsd != null ? 'New cap' : 'Cap'}
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && setCap()}
        />
        <button type="button" className="btn small" disabled={busy} onClick={setCap}>
          {busy ? 'Working…' : c.capUsd != null ? 'Update cap' : 'Set cap'}
        </button>
        {msg && <span className={`q-msg${msg.bad ? ' err' : ''}`} role="status">{msg.text}</span>}
      </div>
    </li>
  );
}

// CSV of exactly what the dashboard shows. A payload-provided csv string wins;
// otherwise the rows are built from the visible ledgers, nothing added.
export function buildCsv(d) {
  if (typeof d?.csv === 'string' && d.csv.trim()) return d.csv;
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const head = ['issue_key', 'title', 'status', 'verdict', 'budget_usd', 'spent_usd', 'reserved_usd', 'remaining_usd', 'pending_increase_requests', 'tokens', 'updated_at'];
  const rows = (d.ledgers || []).map((x) => [
    x.issueKey, x.title, x.status, x.verdict, x.budgetUsd, x.spentUsd, x.reservedUsd,
    x.remainingUsd, x.pendingIncreases, x.tokens, x.updatedAt,
  ].map(esc).join(','));
  return [head.join(','), ...rows].join('\n');
}

export function CsvButton({ d }) {
  const download = () => {
    const url = URL.createObjectURL(new Blob([buildCsv(d)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'burnrate-budgets.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <button type="button" className="btn" onClick={download} disabled={!d?.ledgers?.length}>
      <Glyph name="copy" size={16} />Export CSV
    </button>
  );
}
