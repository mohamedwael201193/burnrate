import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  Ask, BurnCurve, Chip, ConnectBlocks, Display, EventMeta, Glyph, KIND, KIND_GLYPH, Lamps, Logo, Meter, MoneyField, Printer, Reading, SampleBadge, ShimBanner, StopBanner, TryChecks,
  eventAmount, gateLastText, gateText, receipt, sourceTag, usd, when,
} from '../../shared/lib.jsx';
import { MAX_CONFIRM_NOTE, heldPhrase, needsPerson, waitsFor } from '../../../src/budget.js';
import { useLive } from '../../shared/motion.jsx';

const SHORT = 5;

export default function Panel() {
  const [l, setL] = useState(null);
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState(null);
  const [at, setAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [refused, setRefused] = useState(null);
  const [printed, setPrinted] = useState(null); // resolver answer of the last approval
  const [budget, setBudget] = useState('');
  const edited = useRef(false);

  const seq = useRef(0); // only the newest answer may paint: a slow older one must not undo an approval
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await invoke('getLedger');
      if (n !== seq.current) return;
      if (d?.ok === false) throw new Error(d.reason || 'No issue in context');
      setL(d);
      setErr(null);
      setAt(new Date().toISOString());
      if (!edited.current) setBudget(String(d.budgetUsd));
    } catch (e) {
      if (n === seq.current) setErr(String(e?.message || e));
    }
  }, []);

  useLive(load, 20000);
  useEffect(() => { invoke('getConnectInfo').then(setInfo).catch(() => setInfo(null)); }, []);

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
        setPrinted(out);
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
    setPrinted(null);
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
      setMsg({ at: 'budget', bad: true, text: 'Type an amount in dollars, 0 or more.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    setPrinted(null);
    try {
      const out = await invoke('setBudget', { budgetUsd: v });
      if (out?.ok === false) {
        setMsg({ at: 'budget', bad: true, text: out.reason });
      } else {
        edited.current = false;
        setMsg({ at: 'budget', text: v === 0 ? `Budget set to ${usd(0)}. The agent may not spend on this ticket.` : `Budget set to ${usd(v)}.` });
      }
      await load();
    } catch (e) {
      setMsg({ at: 'budget', bad: true, text: String(e?.message || e) });
    }
    setBusy(false);
  };

  if (err && !l) {
    return (
      <div className="panel">
        <ShimBanner />
        <Display>
          <div role="alert"><p className="dp-big none">Burnrate could not load</p><p className="muted">{err}</p></div>
          <p><button type="button" className="btn primary" onClick={load}>Retry</button></p>
        </Display>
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

  const tag = sourceTag(at, !!err);
  const deciding = !!ask && !printed; // the approve key stays on the first screen
  const foot = (
    <p className="dp-foot">
      <span role={l.verdict === 'over' ? 'alert' : undefined}>{gateText(l)}{gateLastText(l) ? ` ${gateLastText(l)}` : ''}</span>
      <span className={`tag ${tag.kind}`}>{tag.text}</span>
    </p>
  );

  return (
    <div className="panel">
      <ShimBanner />
      {err && <p className="err" role="alert">Burnrate could not refresh: {err} <button type="button" className="link" onClick={load}>Retry</button></p>}

      <Display className={deciding ? 'brief' : ''} aria-label="Budget meter">
        <div className="dp-top">
          <Logo size={26} />
          <span className="dp-key">{l.issueKey}</span>
          <SampleBadge x={l} />
          <Chip verdict={l.verdict} />
        </div>
        <Reading x={l} usd={usd} />
        <Lamps x={l} usd={usd} brief={deciding} />
        {!deciding && foot}
      </Display>
      {!deciding && <StopBanner x={l} usd={usd} when={when} />}

      {printed ? (
        <section className="card printing"><Printer key={printed.approved?.id || printed.updatedAt} {...receipt(printed)} onDismiss={() => setPrinted(null)} /></section>
      ) : ask && (
        <section className="card">
          <h3>The agent asks, you decide</h3>
          <Ask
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
        </section>
      )}
      {deciding && <StopBanner x={l} usd={usd} when={when} />}
      {deciding && foot}
      {msg && msg.at !== 'budget' && <p className={`say${msg.bad ? ' bad' : ''}`} role="status">{msg.text}</p>}
      {needsPerson(l) && <ConfirmSpend x={l} onDone={load} />}
      {l.lastConfirmation && <Confirmed c={l.lastConfirmation} />}

      {untouched && (
        <section className="card">
          <h3>See it stop an agent first</h3>
          <p className="muted">{usd(2.37)} spent of a {usd(2)} budget, and an agent asking for +{usd(1)}. Labelled SAMPLE, no Jira comment, removed in one click. Needs project admin.</p>
          <p><button type="button" className="btn primary" disabled={busy} onClick={() => sample('seedSampleData')}>Load sample</button></p>
        </section>
      )}

      {waitsFor(l) === 'none' && !needsPerson(l) && <ConfirmSpend x={l} onDone={load} />}

      {l.sampleSeeded && (
        <section className="card">
          <div className="card-h"><h3>Try the gates</h3><button type="button" className="link" disabled={busy} onClick={() => sample('clearSampleData')}>Clear sample</button></div>
          <TryChecks issueKey={l.issueKey} budgetUsd={l.budgetUsd} spentUsd={l.spentUsd} />
        </section>
      )}

      <section className="card">
        <h3>Set the limit</h3>
        <MoneyField
          value={budget}
          onChange={(v) => { edited.current = true; setBudget(v); }}
          onSubmit={saveBudget}
          disabled={busy}
          ariaLabel="Budget in USD"
          placeholder="Budget for this ticket"
          presets={[1, 2, 5, 10, 25]}
          spentUsd={l.spentUsd}
          preview={Number(budget) > 0 ? (
            Number(budget) > l.spentUsd
              ? <>{usd(l.spentUsd)} spent is <b>{Math.round((l.spentUsd / Number(budget)) * 100)}%</b> of {usd(Number(budget))}, <b>{usd(Number(budget) - l.spentUsd)} left</b>.</>
              : <>{usd(l.spentUsd)} spent is <b>{Math.round((l.spentUsd / Number(budget)) * 100)}%</b> of {usd(Number(budget))}: <b>still over the limit</b>.</>
          ) : String(budget).trim() !== '' && Number(budget) === 0 ? (
            <><b>{usd(0)} means no agent spending here.</b> Every tool call is denied and Done is refused until a person raises it.</>
          ) : null}
        />
        <p><button type="button" className="btn primary" disabled={busy} onClick={saveBudget}>Set budget</button></p>
        {msg?.at === 'budget' && <p className={`say${msg.bad ? ' bad' : ''}`} role="status">{msg.text}</p>}
        {open.length > 1 && (
          <ul className="holds" aria-label="Open reservations">
            {open.map((r) => <li key={r.id}><span>Held reservation</span><span className="num">{usd(r.remainingUsd)} held</span></li>)}
          </ul>
        )}
      </section>

      <div className="card folds">
        {hasSpend && (
          <Fold title="Spend over time">
            <BurnCurve events={l.events} budgetUsd={l.budgetUsd} totalSpentUsd={l.spentUsd} height={170} hideEnd />
          </Fold>
        )}
        <Fold title="Recent activity"><Recent events={events} /></Fold>
        <Fold title="Connect Claude Code" open={noSignal && !untouched}><ConnectBlocks issueKey={l.issueKey} info={info} /></Fold>
      </div>
    </div>
  );
}

// A project admin whose own agent did not do the work says what it cost. No agent tool can do this. confirmBlock is the
// backend's reason why this viewer may not; the backend refuses them too.
function ConfirmSpend({ x, onDone }) {
  const { reservations, heldUsd } = x.unreported || { reservations: [], heldUsd: 0 };
  const why = waitsFor(x);
  const [typed, setTyped] = useState(null); // null: nothing typed, so the held amount is offered
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const gap = x.gapUsd || 0;
  const missing = Math.round((heldUsd + gap) * 1e8) / 1e8; // confirming replaces what is held, so both are in the amount
  const amount = typed ?? (missing > 0 ? String(missing) : why === 'unticketed' || why === 'offlog' ? '0' : '');
  const open = reservations.some((r) => r.status === 'open');

  const submit = async () => {
    const v = Number(amount);
    if (amount.trim() === '' || !Number.isFinite(v) || v < 0) {
      setError('Type an amount in dollars, 0 or more.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const out = await invoke('confirmSpend', { amountUsd: v, note });
      if (out?.ok === false) throw new Error(out.reason);
      setTyped(null);
      setNote('');
      await onDone();
    } catch (e) {
      setError(String(e?.message || e));
    }
    setBusy(false);
  };

  if (x.confirmBlock) {
    return (
      <section className="card">
        <h3>Another person confirms this</h3>
        <p className="muted">{x.confirmBlock}</p>
      </section>
    );
  }
  return (
    <section className="card">
      <h3>Confirm spend</h3>
      <p className="muted">
        {x.proof?.altered && 'This record does not match its signature, so something other than Burnrate changed it. Check the figures above first. '}
        {gap > 0 && `The provider billed ${usd(x.verified.usd)} for this issue and ${usd(x.verified.usd - gap)} was reported. The other ${usd(gap)} is filled in below. A smaller amount keeps Done blocked. `}
        {x.proof?.offLogUsd > 0 && `${usd(x.proof.offLogUsd)} was reported that the provider’s log does not show. Confirm 0 to accept it as it is. `}
        {x.proof?.unticketedUsd > 0 && `${usd(x.proof.unticketedUsd)} was reported with no reservation ticket. It is already counted. `}
        {x.outOfRange && `${x.outOfRange.count === 1 ? 'A cost report' : `${x.outOfRange.count} cost reports`} named more than ${usd(x.outOfRange.limitUsd)} for one request and ${x.outOfRange.count === 1 ? 'was' : 'were'} not counted. `}
        {x.unreported && `${heldUsd > 0 ? `${usd(heldUsd)} was reported here ${heldPhrase(x)}${reservations.length ? ', and an agent reservation has no reported cost' : ''}` : 'An agent reserved budget here and no cost was reported'}. Type what that work cost in total, or 0 if nothing${open ? ' (the open reservation is then closed)' : ''}.`}
        {!x.unreported && !gap && why !== 'offlog' && (why === 'none' && !(x.spentUsd > 0)
          ? 'No agent reported any cost here. If no AI agent worked on this issue, confirm 0. If one did, type what it cost.'
          : `Type what is missing from the ${usd(x.spentUsd)} counted so far, or 0 if nothing is.`)}
      </p>
      <MoneyField value={amount} onChange={setTyped} onSubmit={submit} disabled={busy} ariaLabel="What the unreported work cost in total, in USD" placeholder="What it cost" />
      <input className="note-in" value={note} maxLength={MAX_CONFIRM_NOTE} disabled={busy} onChange={(e) => setNote(e.target.value)} aria-label="Note, optional" placeholder="Note (optional)" />
      <p><button type="button" className="btn primary" disabled={busy} onClick={submit}>{busy ? 'Confirming' : 'Confirm spend'}</button></p>
      {error && <p className="say bad" role="alert">{error}</p>}
    </section>
  );
}

function Confirmed({ c }) {
  return (
    <p className="say" role="status">
      Confirmed by {c.byYou ? 'you' : 'another person'} on {when(c.at)}: {usd(c.amountUsd)}.
      {c.sameAccount ? ' That is the account the agent reserved as (single-user mode).' : ''}
    </p>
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
    : needsPerson(out)
      ? ' Back inside budget, so the agent can continue. Done waits until a person confirms spend.'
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
            <Glyph name={KIND_GLYPH[e.kind]} size={18} />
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

// Same shape as the loaded panel: an unlit meter, no digits, no spinner.
function Loading() {
  return (
    <div className="panel" aria-busy="true" aria-label="Loading budget">
      <ShimBanner />
      <Display>
        <div className="dp-top"><Logo size={26} /><span className="dp-key">AI budget</span></div>
        <div className="dp-read"><p className="dp-big none">Reading the meter</p></div>
        <div className="dp-meter"><Meter loading size="lg" /></div>
      </Display>
    </div>
  );
}
