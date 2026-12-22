import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { Glyph, Meter, MoneyField, SampleBadge, plural, usd } from '../../shared/lib.jsx';
import { csvCell, simulateCap } from '../../../src/budget.js';

// Project caps, the pace sentence and CSV export, read defensively from the getDashboard payload.
// Every block renders only when its field is present and carries a value we can name; unknown shapes
// are skipped, never guessed into numbers.

const num = (...vals) => {
  for (const v of vals) if (v != null && Number.isFinite(Number(v))) return Number(v);
  return null;
};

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
        projectKey: c.projectKey, capUsd: set ? capUsd : null, spentUsd, reservedUsd, heldUsd: num(c.heldUsd) ?? 0,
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

// A projection is only worth a sentence when the record can carry it. Otherwise: nothing.
export function pace(ledger, events) {
  const f = ledger?.forecast;
  if (!f || ledger.verdict === 'over') return null;
  const window = num(f.windowDays);
  const n = num(f.basedOnEvents);
  const days = num(f.daysToExhaustion);
  const spendDays = new Set((events || []).filter((e) => e.kind === 'spend').map((e) => new Date(e.at).toDateString())).size;
  if (!(window >= 1 && n >= 10 && spendDays >= 2 && days >= 1 && days <= 90)) return null;
  return `At the recorded pace, about ${plural(Math.round(days), 'day')} left. Projection from ${n} requests over ${plural(Math.round(window), 'day')}.`;
}

// Replay this issue's recorded spend against a limit nobody set. Runs here on events already
// loaded and writes nothing.
export function WhatIf({ x, events }) {
  const [limit, setLimit] = useState('');
  if (events.filter((e) => e.kind === 'spend' && e.deltaUsd > 0).length < 2) return null;
  const r = simulateCap(events, limit, x.spentUsd);
  const presets = [...new Set([0.25, 0.5, 0.75].map((f) => Math.round(x.budgetUsd * f * 100) / 100))].filter((v) => v > 0);
  let say = null;
  if (r?.beforeRecord) say = 'Reached before the oldest event loaded here.';
  else if (r?.reached) say = <>Reached at spend event <b>{r.eventIndex} of {r.events}</b>, at {usd(r.reachedAtUsd)}. <b>{usd(r.afterUsd)}</b> landed after that.</>;
  else if (r) say = `Not reached. Recorded spend ends at ${usd(r.totalUsd)}.`;
  return (
    <section className="card">
      <div className="card-h"><h2>What if the budget had been different?</h2><SampleBadge x={x} /></div>
      <MoneyField
        value={limit} onChange={setLimit} presets={presets} spentUsd={x.spentUsd} preview={say}
        ariaLabel={`Budget to replay ${x.issueKey} against, in USD`} placeholder="Budget to try"
      />
      <p className="muted small">A replay of recorded spend, not a saving. With less budget the agent might have asked for more, and a person might have approved it.</p>
    </section>
  );
}

export function Caps({ d, refresh }) {
  const caps = normalizeCaps(d);
  if (!caps.length) return null;
  return (
    <section className="card caps">
      <div className="card-h"><h2>Project caps</h2></div>
      <ul>{caps.map((c) => <CapRow key={c.projectKey} c={c} d={d} refresh={refresh} />)}</ul>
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
        {c.pct != null && <b className={tone}>{Math.round(c.pct)}%</b>}
        <span className="muted">
          {usd(c.spentUsd)} spent{c.reservedUsd > 0 ? ` + ${usd(c.reservedUsd)} held` : ''}
          {c.capUsd != null ? ` of ${usd(c.capUsd)} cap` : ', no cap set'}
        </span>
        {(c.alert80 || c.pct >= 80) && !c.overCap && c.pct < 100 && <b className="at-risk">Past 80% of cap</b>}
        {(c.overCap || c.pct >= 100) && <b className="over">Cap passed</b>}
      </p>
      {c.heldUsd > 0 && <p className="held-line num">{usd(c.heldUsd)} held: reported without a valid ticket</p>}
      {c.pct != null && <Meter budgetUsd={c.capUsd} spentUsd={c.spentUsd} reservedUsd={c.reservedUsd} verdict={c.pct >= 100 ? 'over' : 'within'} size="md" />}
      <div className="cap-set">
        <MoneyField
          value={value} onChange={setValue} onSubmit={setCap} disabled={busy}
          ariaLabel={`${c.capUsd != null ? 'New cap' : 'Cap'} for project ${c.projectKey}, in USD`}
          placeholder={c.capUsd != null ? 'New cap' : 'Cap in USD'}
          presets={[10, 25, 50, 100]}
          preview={Number(value) > 0
            ? <>{usd(c.spentUsd + c.reservedUsd)} committed is <b>{Math.round(((c.spentUsd + c.reservedUsd) / Number(value)) * 100)}%</b> of a {usd(Number(value))} cap.</>
            : null}
        />
        <button type="button" className="btn" disabled={busy} onClick={setCap}>
          {busy ? 'Working' : c.capUsd != null ? 'Update cap' : 'Set cap'}
        </button>
      </div>
      {msg && <p className={msg.bad ? 'err' : 'muted'} role="status">{msg.text}</p>}
    </li>
  );
}

// Totals across every issue the viewer can browse, from receiptTotals() on the backend. Real money and
// sample money are never added together, and "asked, not granted" is not called a saving.
// o: outcomeTotals(), the same money split by whether Jira says the issue is finished.
export function Totals({ t, o }) {
  if (!t?.real || !t?.sample) return null;
  const row = (label, key, fmt = usd, from = t) => (
    <tr><td>{label}</td><td>{fmt(from.real[key])}</td><td>{fmt(from.sample[key])}</td></tr>
  );
  const n = (v) => String(v ?? 0);
  return (
    <section className="tape-w" aria-label="Totals">
      <div className="tape">
        <h2>Totals so far</h2>
        <table>
          <thead><tr><th scope="col"><span className="sr">Total</span></th><th scope="col">Real</th><th scope="col">Sample</th></tr></thead>
          <tbody>
            {row('Issues', 'issues', n)}
            {row('Over the limit', 'overBudget', n)}
            {row('Agent stops', 'stops', n)}
            {row('Spent', 'spentUsd')}
            {row('Spent unreserved', 'unreservedUsd')}
            {row('Asked for', 'requestedUsd')}
            {row('Approved', 'grantedUsd')}
            {row('Asked, not granted', 'requestedNotGrantedUsd')}
            {o && row('Done issues with cost', 'done', n, o)}
            {o && row('Cost per Done issue', 'costPerDoneUsd', usd, o)}
            {o && row('Spent, not Done yet', 'notDoneSpentUsd', usd, o)}
          </tbody>
        </table>
        <p className="foot">Not granted includes requests still waiting. It is not a saving.{o && ' Cost per Done issue shows from 3 Done issues with reported cost.'}</p>
      </div>
    </section>
  );
}

// CSV of exactly what the dashboard shows. A payload-provided csv string wins;
// otherwise the rows are built from the visible ledgers, nothing added.
export function buildCsv(d) {
  if (typeof d?.csv === 'string' && d.csv.trim()) return d.csv;
  const head = ['issue_key', 'title', 'status', 'verdict', 'budget_usd', 'spent_usd', 'reserved_usd', 'remaining_usd', 'pending_increase_requests', 'tokens', 'updated_at'];
  const rows = (d.ledgers || []).map((x) => [
    x.issueKey, x.title, x.status, x.verdict, x.budgetUsd, x.spentUsd, x.reservedUsd,
    x.remainingUsd, x.pendingIncreases, x.tokens, x.updatedAt,
  ].map(csvCell).join(','));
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
