import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  BurnCurve, Chip, ConnectBlocks, Dock, EventMeta, Fuse, Glyph, KIND, KIND_GLYPH, MoneyField, Num, Ruler, SampleBadge, ShimBanner, Slip, Stage, StopBanner, TryChecks,
  eventAmount, gateLastText, gateText, pctText, slipRows, sourceTag, usd, when,
} from '../../shared/lib.jsx';

const SHORT = 5;

export default function Panel() {
  const [l, setL] = useState(null);
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState(null);
  const [at, setAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [refused, setRefused] = useState(null);
  const [slip, setSlip] = useState(null);
  const [budget, setBudget] = useState('');
  const edited = useRef(false);

  const load = useCallback(async () => {
    try {
      const d = await invoke('getLedger');
      if (d?.ok === false) throw new Error(d.reason || 'No issue in context');
      setL(d);
      setErr(null);
      setAt(new Date().toISOString());
      if (!edited.current) setBudget(String(d.budgetUsd));
    } catch (e) {
      setErr(String(e?.message || e));
    }
  }, []);

  useEffect(() => {
    load();
    invoke('getConnectInfo').then(setInfo).catch(() => setInfo(null));
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  // amountUsd given: approve only that part of the request.
  const decide = async (kind, r, amountUsd) => {
    const before = l.budgetUsd;
    setBusy(true);
    setMsg(null);
    setRefused(null);
    try {
      const out = await invoke(kind, amountUsd === undefined ? { id: r.id } : { id: r.id, amountUsd });
      if (!out?.ok) {
        setRefused(out?.reason || `Could not ${kind} the request`);
      } else if (kind === 'reject') {
        setMsg({ text: `Rejected the +${usd(r.amountUsd)} request. The budget stays ${usd(out.budgetUsd)}.` });
      } else {
        setSlip(out);
        setMsg({ text: approvedText(r, before, out) });
      }
      await load();
    } catch (e) {
      setRefused(String(e?.message || e));
    }
    setBusy(false);
  };

  // Labelled sample on this issue only. The backend refuses it on an issue that already has a budget,
  // a request or real spend, and clearing restores exactly what was there.
  const sample = async (name) => {
    setBusy(true);
    setMsg(null);
    setSlip(null);
    setRefused(null);
    try {
      const out = await invoke(name, { issueKeys: [l.issueKey] });
      if (out?.ok === false) throw new Error(out.reason);
      if (out?.skipped?.length) throw new Error(`Not changed: ${out.skipped[0].reason}.`);
      edited.current = false;
      const kept = name === 'clearSampleData' && out?.cleared?.[0]?.budgetRestored === false;
      setMsg({
        text: name !== 'clearSampleData' ? 'Sample loaded and badged SAMPLE. No Jira comment was posted.'
          : kept ? 'Sample cleared. The budget was changed since, so it stays as set.'
            : 'Sample cleared. Budget and spend are back to what they were.',
      });
      await load();
    } catch (e) {
      setMsg({ bad: true, text: String(e?.message || e) });
    }
    setBusy(false);
  };

  const saveBudget = async () => {
    const v = Number(budget);
    if (String(budget).trim() === '' || !Number.isFinite(v) || v < 0) {
      setMsg({ bad: true, text: 'Budget must be a number of at least 0.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    setSlip(null);
    try {
      const out = await invoke('setBudget', { budgetUsd: v });
      if (out?.ok === false) {
        setMsg({ bad: true, text: out.reason });
      } else {
        edited.current = false;
        setMsg({ text: `Budget set to ${usd(v)}.` });
      }
      await load();
    } catch (e) {
      setMsg({ bad: true, text: String(e?.message || e) });
    }
    setBusy(false);
  };

  if (err && !l) {
    return (
      <div className="card">
        <ShimBanner />
        <Stage>
          <div role="alert"><p className="b err">Burnrate could not load</p><p className="note">{err}</p></div>
          <p><button type="button" className="btn" onClick={load}>Retry</button></p>
        </Stage>
      </div>
    );
  }
  if (!l) return <Loading />;

  const pending = (l.increaseRequests || []).filter((r) => r.status === 'pending');
  const ask = pending[0];
  const events = [...(l.events || [])].reverse();
  const noSignal = !(l.events || []).length && !l.spentUsd && !l.reservedUsd;
  const hasSpend = (l.events || []).some((e) => e.kind === 'spend');
  const open = l.openReservations || [];
  const untouched = l.verdict === 'unconfigured' && !pending.length && !open.length;

  return (
    <div className="card">
      <ShimBanner />
      <header className="head">
        <h2>AI budget</h2>
        <SampleBadge x={l} />
        <Chip verdict={l.verdict} />
      </header>
      {err && <p className="err" role="alert">Burnrate could not refresh: {err} <button type="button" className="link" onClick={load}>Retry</button></p>}

      <Stage tag={sourceTag(at, !!err)} beam={l.verdict === 'over'} aria-label="Budget fuse">
        <div className="figure">
          {l.budgetUsd > 0
            ? <p className={`big num ${l.verdict}`}>{pctText(l)}</p>
            : <p className="big none">No budget to spend from</p>}
          <p className="muted of"><Num value={l.spentUsd} fmt={usd} /> of <Num value={l.budgetUsd} fmt={usd} /></p>
        </div>
        <div>
          <Ruler short />
          <Fuse {...l} size="lg" />
        </div>
        <p className="consequence" role={l.verdict === 'over' ? 'alert' : undefined}>{gateText(l)}</p>
        <StopBanner x={l} usd={usd} when={when} />
        {gateLastText(l) && <p className="muted">{gateLastText(l)}</p>}

        {slip ? (
          <div className="receipt">
            <Slip key={slip.approved?.id} title="Increase approved" rows={slipRows(slip)} partial={slip.partial} />
            <div className="slip-foot">
              <button type="button" className="link" onClick={() => setSlip(null)}>Dismiss receipt</button>
            </div>
          </div>
        ) : ask && (
          <Dock
            key={ask.id}
            request={ask}
            unblock={l.cheapestUnblock}
            issueKey={l.issueKey}
            busy={busy}
            refused={refused}
            when={when}
            onApprove={() => decide('approve', ask)}
            onPart={(v) => decide('approve', ask, v)}
            onReject={() => decide('reject', ask)}
            more={pending.length > 1 && <p className="muted">{pending.length - 1} more waiting after this one.</p>}
          />
        )}
        {untouched && (
          <div className="dock">
            <p className="muted">See it work first: {usd(2.37)} spent of a {usd(2)} budget, and an agent asking for +{usd(1)}. Labelled SAMPLE, no Jira comment, removed in one click. Needs project admin.</p>
            <div className="dock-actions">
              <button type="button" className="btn primary" disabled={busy} onClick={() => sample('seedSampleData')}>Load sample</button>
            </div>
          </div>
        )}
      </Stage>

      {msg && <p className={`msg${msg.bad ? ' err' : ''}`} role="status">{msg.text}</p>}

      {l.sampleSeeded && (
        <section>
          <h3>Try the gates</h3>
          <TryChecks issueKey={l.issueKey} budgetUsd={l.budgetUsd} spentUsd={l.spentUsd} />
          <p><button type="button" className="link" disabled={busy} onClick={() => sample('clearSampleData')}>Clear sample</button></p>
        </section>
      )}

      <div className="money">
        <dl className="num">
          <div><dt>Remaining</dt><dd className={l.remainingUsd < 0 ? 'err' : ''}><Num value={l.remainingUsd} fmt={usd} /></dd></div>
          {l.reservedUsd > 0 && <div><dt>Reserved</dt><dd><Num value={l.reservedUsd} fmt={usd} /></dd></div>}
        </dl>
        {open.length > 1 && (
          <ul className="holds" aria-label="Open reservations">
            {open.map((r) => <li key={r.id}><span>Held reservation</span><span className="num">{usd(r.remainingUsd)} held</span></li>)}
          </ul>
        )}
      </div>

      <section>
        <h3>Set budget</h3>
        <div className="set-budget">
          <MoneyField
            value={budget}
            onChange={(v) => { edited.current = true; setBudget(v); }}
            onSubmit={saveBudget}
            disabled={busy}
            ariaLabel="Budget in USD"
            placeholder="Budget for this ticket"
            presets={[1, 2, 5, 10, 25]}
            meter={Number(budget) > 0 ? l.spentUsd / Number(budget) : null}
            preview={Number(budget) > 0 ? (
              Number(budget) >= l.spentUsd
                ? <>{usd(l.spentUsd)} spent is <b>{Math.round((l.spentUsd / Number(budget)) * 100)}%</b> of {usd(Number(budget))} — <b>{usd(Number(budget) - l.spentUsd)} left</b>, the Done gate opens.</>
                : <>{usd(l.spentUsd)} spent is <b>{Math.round((l.spentUsd / Number(budget)) * 100)}%</b> of {usd(Number(budget))} — still over, <b>Done stays shut</b>.</>
            ) : null}
          />
          <button type="button" className="btn primary" disabled={busy} onClick={saveBudget}>
            <span className="gate-ico" aria-hidden="true" />Set budget
          </button>
        </div>
      </section>

      {hasSpend && (
        <Fold title="Spend over time">
          <BurnCurve events={l.events} budgetUsd={l.budgetUsd} totalSpentUsd={l.spentUsd} height={150} hideEnd />
        </Fold>
      )}
      <Fold title="Recent activity"><Recent events={events} /></Fold>
      <Fold title="Connect Claude Code" open={noSignal && !untouched}><ConnectBlocks issueKey={l.issueKey} info={info} /></Fold>
    </div>
  );
}

// Closed by default; content mounts when first opened, so figures measure a real width.
function Fold({ title, open = false, children }) {
  const [on, setOn] = useState(open);
  return (
    <details className="fold" open={open || undefined} onToggle={(e) => setOn(e.currentTarget.open)}>
      <summary><Glyph name="chevron" size={16} />{title}</summary>
      {on && <div className="fold-body">{children}</div>}
    </details>
  );
}

function approvedText(r, before, out) {
  const tail = out.verdict === 'over'
    ? (out.doneGate === 'attached' ? ' Still over budget: Done stays blocked.' : ' Still over budget.')
    : ' Back inside budget, so the agent can continue and Done is allowed.';
  return `Approved +${usd(out.grantedUsd ?? r.amountUsd)}: budget ${usd(before)} to ${usd(out.budgetUsd)}.${tail}`;
}

function Recent({ events }) {
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, SHORT);
  return (
    <>
      {events.length === 0 && (
        <p className="muted">
          No Claude Code spend has reached this ticket yet. Open Connect Claude Code below, set the variables, then run{' '}
          <span className="mono">claude</span>. Real cost per request appears here.
        </p>
      )}
      <ul className="ev">
        {shown.map((e, i) => (
          <li key={`${e.at}-${e.requestId || e.id || i}`}>
            <Glyph name={KIND_GLYPH[e.kind]} size={16} />
            <div>
              <p className="ev-top"><b>{KIND[e.kind] || e.kind}</b> <span className="muted num">{when(e.at)}</span></p>
              <p className="meta"><EventMeta e={e} /></p>
            </div>
            <span className="b num">{eventAmount(e)}</span>
          </li>
        ))}
      </ul>
      {events.length > SHORT && (
        <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${events.length}`}</button>
      )}
    </>
  );
}

function Loading() {
  return (
    <div className="card" aria-busy="true" aria-label="Loading budget">
      <ShimBanner />
      <header className="head"><h2>AI budget</h2></header>
      <Stage>
        <div className="figure" style={{ minHeight: 53 }} />
        <div><Ruler short /><Fuse loading size="lg" /></div>
        <p className="consequence muted">Loading the ledger</p>
      </Stage>
    </div>
  );
}
