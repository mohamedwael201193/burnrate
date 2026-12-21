import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  BurnCurve, Chip, ConnectBlocks, EventMeta, Fuse, Glyph, KIND, KIND_GLYPH, LABEL, Num, ShimBanner, Slip,
  eventAmount, pctText, usd, when,
} from '../../shared/lib.jsx';

const SHORT = 5;

export default function Panel() {
  const [l, setL] = useState(null);
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [slip, setSlip] = useState(null);
  const [budget, setBudget] = useState('');
  const edited = useRef(false);

  const load = useCallback(async () => {
    try {
      const d = await invoke('getLedger');
      if (d?.ok === false) throw new Error(d.reason || 'No issue in context');
      setL(d);
      setErr(null);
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

  const approve = async (r) => {
    const before = { verdict: l.verdict, budgetUsd: l.budgetUsd };
    setBusy(true);
    setMsg(null);
    setSlip(null);
    try {
      const out = await invoke('approve', { id: r.id });
      if (!out?.ok) {
        setMsg({ bad: true, text: out?.reason || 'Approval failed' });
      } else {
        setMsg({ move: { from: before.verdict, to: out.verdict }, text: approvedText(r, before, out) });
        setSlip(out);
      }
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
        <div role="alert"><p className="b err">Burnrate could not load</p><p className="note">{err}</p></div>
      </div>
    );
  }
  if (!l) return <Loading />;

  const pending = (l.increaseRequests || []).filter((r) => r.status === 'pending');
  const events = [...(l.events || [])].reverse();
  const noSignal = !(l.events || []).length && !l.spentUsd && !l.reservedUsd;

  return (
    <div className="card">
      <ShimBanner />
      <header className="head">
        <h2><span className="mono">{l.issueKey}</span> AI budget</h2>
        <Chip verdict={l.verdict} />
      </header>

      <div className="figure">
        <Verdict l={l} />
        <Fuse {...l} size="lg" />
      </div>

      {l.verdict === 'over' && (
        <p className="alert" role="alert">
          {l.doneGate === 'attached'
            ? 'Done is blocked: spend is over budget. A human must approve an increase.'
            : 'Over budget. Done gate: not attached yet — an admin must attach the Burnrate validator to Done.'}
        </p>
      )}
      {l.verdict === 'at-risk' && <p className="alert risk">Reservations plus spend exceed the budget. Spend so far is still within it.</p>}

      {msg && <Message msg={msg} />}
      {slip && <Slip key={slip.approved?.id} title="Increase approved" rows={slipRows(slip)} />}

      {pending.length > 0 && (
        <section className="requests">
          <h3>Agent requests an increase</h3>
          {pending.map((r, i) => (
            <Request key={r.id} r={r} first={i === 0} busy={busy} approve={approve} />
          ))}
        </section>
      )}

      <Balance l={l} />

      {(l.events || []).some((e) => e.kind === 'spend') && (
        <section>
          <h3>Spend over time</h3>
          <BurnCurve events={l.events} budgetUsd={l.budgetUsd} totalSpentUsd={l.spentUsd} height={150} />
        </section>
      )}

      <section>
        <h3>Set budget</h3>
        <div className="field">
          <span className="muted" aria-hidden="true">$</span>
          <input
            inputMode="decimal"
            aria-label="Budget in USD"
            value={budget}
            onChange={(e) => { edited.current = true; setBudget(e.target.value); }}
            onKeyDown={(e) => e.key === 'Enter' && saveBudget()}
          />
          <button type="button" className="btn" disabled={busy} onClick={saveBudget}>Set</button>
        </div>
      </section>

      <Recent events={events} />

      <details className="connect" open={noSignal}>
        <summary><Glyph name="chevron" size={16} />Connect Claude Code</summary>
        <ConnectBlocks issueKey={l.issueKey} info={info} />
      </details>
    </div>
  );
}

function approvedText(r, before, out) {
  const tail = out.verdict === 'over'
    ? ' Still over budget: Done stays blocked.'
    : out.doneGate === 'attached'
      ? ' Done gate is attached and budget now allows Done.'
      : ' Budget raised. Done gate: not attached yet — attach validator in workflow.';
  return `Approved +${usd(r.amountUsd)}: budget ${usd(before.budgetUsd)} to ${usd(out.budgetUsd)}.${tail}`;
}

// Every line comes from the approve resolver's answer.
function slipRows(out) {
  const a = out.approved || {};
  return [
    { k: 'Issue', v: out.issueKey },
    { k: 'Request', v: a.id },
    { k: 'Asked by', v: a.who },
    { k: 'Increase', v: a.amountUsd == null ? null : `+${usd(a.amountUsd)}` },
    { k: 'New budget', v: usd(out.budgetUsd) },
    { k: 'Spent', v: usd(out.spentUsd) },
    { k: 'Remaining', v: usd(out.remainingUsd) },
    { k: 'Approved', v: when(out.updatedAt) },
  ].filter((row) => row.v);
}

// The one large figure of the panel, with the two amounts it is made of right under it.
function Verdict({ l }) {
  const tone = l.verdict === 'within' ? '' : l.verdict;
  return (
    <div className="verdict">
      <p className={`big num ${tone}`}>{l.budgetUsd > 0 ? `${pctText(l)} of budget` : 'No budget to spend from'}</p>
      <p className="muted"><Num value={l.spentUsd} fmt={usd} /> of <Num value={l.budgetUsd} fmt={usd} /></p>
    </div>
  );
}

function Message({ msg }) {
  return (
    <div className={`alert${msg.bad ? '' : ' ok'}`} role="status">
      {msg.move && (
        <div className="move" aria-label={`Verdict changed from ${LABEL[msg.move.from]} to ${LABEL[msg.move.to]}`}>
          <Chip verdict={msg.move.from} />
          <Glyph name="arrow" size={16} className="muted" />
          <Chip verdict={msg.move.to} />
        </div>
      )}
      <p>{msg.text}</p>
    </div>
  );
}

function Request({ r, first, busy, approve }) {
  return (
    <div className="req">
      <p className="num"><b>+<Num value={r.amountUsd} fmt={usd} /></b> <span className="muted">from {r.who || 'agent'} · {when(r.at)}</span></p>
      {r.reason && <p className="why">&ldquo;{r.reason}&rdquo;</p>}
      <button type="button" className={`btn${first ? ' primary' : ''}`} disabled={busy} onClick={() => approve(r)}>Approve +{usd(r.amountUsd)}</button>
    </div>
  );
}

function Balance({ l }) {
  const open = l.openReservations || [];
  return (
    <section>
      <dl className="balance num">
        <div><dt>Remaining</dt><dd className={l.remainingUsd < 0 ? 'err' : ''}><Num value={l.remainingUsd} fmt={usd} /></dd></div>
        <div><dt>Reserved</dt><dd><Num value={l.reservedUsd} fmt={usd} /></dd></div>
      </dl>
      {open.length > 0 && (
        <ul className="holds" aria-label="Open reservations">
          {open.map((r) => <li key={r.id}><span className="mono">{r.id}</span><span className="num">{usd(r.remainingUsd)} held</span></li>)}
        </ul>
      )}
    </section>
  );
}

function Recent({ events }) {
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, SHORT);
  return (
    <section>
      <h3>Recent activity</h3>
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
    </section>
  );
}

function Loading() {
  return (
    <div className="card" aria-busy="true" aria-label="Loading budget">
      <ShimBanner />
      <div className="skel" style={{ width: '45%', height: 16 }} />
      <div className="skel" style={{ width: '65%', height: 32 }} />
      <div className="skel" style={{ height: 64 }} />
      <div className="skel" style={{ width: '80%', height: 16 }} />
    </div>
  );
}
