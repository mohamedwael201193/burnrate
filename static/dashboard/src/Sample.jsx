import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { SampleBadge } from '../../shared/lib.jsx';

// One-click labelled sample: real KVS ledger writes (badged SAMPLE), the two
// refusals tryable in place, and clear/reset. Seeding needs project admin on
// the target issues and refuses ledgers with real spend; the backend words
// are shown verbatim when it refuses.
export function SampleControls({ d, refresh }) {
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const [refusals, setRefusals] = useState({});
  const seeded = d?.sample?.seededIssueKeys?.length
    ? d.sample.seededIssueKeys
    : (d?.ledgers || []).filter((l) => l.sampleSeeded).map((l) => l.issueKey);
  const overKey = (d?.ledgers || []).find((l) => seeded.includes(l.issueKey) && l.verdict === 'over')?.issueKey || seeded[0];

  const run = async (name, fn) => {
    setBusy(name);
    setMsg(null);
    try {
      const out = await fn();
      if (out?.ok === false) throw new Error(out.reason || out.error || 'The backend refused that.');
      setMsg(out?.note || 'Done.');
      await refresh?.();
      return out;
    } catch (e) {
      setMsg(String(e?.message || e));
      return null;
    } finally {
      setBusy(null);
    }
  };
  const seed = () => run('seed', () => invoke('seedSampleData', {}));
  const clear = () => run('clear', () => invoke('clearSampleData', { issueKeys: seeded }));
  const reset = () => run('reset', async () => {
    const cleared = await invoke('clearSampleData', { issueKeys: seeded });
    if (cleared?.ok === false) return cleared;
    return invoke('seedSampleData', { issueKeys: seeded });
  });
  const tryRefusal = (kind) => run(kind, async () => {
    const out = await invoke('trySampleRefusal', { issueKey: overKey, kind });
    if (out?.ok !== false) setRefusals((r) => ({ ...r, [kind]: out }));
    return { ...out, note: null };
  });

  return (
    <div>
      <p>
        <SampleBadge amount={seeded.length ? undefined : 4.83} />{' '}
        <span className="muted">
          {seeded.length
            ? `Sample data is seeded on ${seeded.join(', ')} (real ledger writes, badged SAMPLE, not real spend).`
            : 'Seed the labelled sample onto your first issues: one over budget ($2.37 of $2.00, +$1.00 request pending), the rest within. Real ledger writes, badged SAMPLE everywhere; clear or reset any time. Needs project admin; issues with real spend are refused.'}
        </span>
      </p>
      <p>
        {!seeded.length && (
          <button type="button" className="btn primary" disabled={!!busy} onClick={seed}>
            {busy === 'seed' ? 'Seeding…' : 'Seed sample data'}
          </button>
        )}{' '}
        {seeded.length > 0 && (
          <>
            <button type="button" className="btn" disabled={!!busy || !overKey} onClick={() => tryRefusal('reserve')}>
              {busy === 'reserve' ? 'Trying…' : 'Try reserve $5 — refused'}
            </button>{' '}
            <button type="button" className="btn" disabled={!!busy || !overKey} onClick={() => tryRefusal('done')}>
              {busy === 'done' ? 'Trying…' : 'Try Done gate — refused'}
            </button>{' '}
            <button type="button" className="btn" disabled={!!busy} onClick={reset}>
              {busy === 'reset' ? 'Resetting…' : 'Reset sample'}
            </button>{' '}
            <button type="button" className="btn" disabled={!!busy} onClick={clear}>
              {busy === 'clear' ? 'Clearing…' : 'Clear sample'}
            </button>
          </>
        )}
      </p>
      {refusals.reserve && (
        <p role="status"><strong>Reserve refused:</strong> {refusals.reserve.reason} <span className="muted">{refusals.reserve.note}</span></p>
      )}
      {refusals.done && (
        <p role="status"><strong>{refusals.done.refused ? 'Done refused:' : 'Done gate:'}</strong> {refusals.done.reason}</p>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
