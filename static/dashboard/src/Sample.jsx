import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { SampleBadge, TryChecks } from '../../shared/lib.jsx';

// One-click labelled sample: real KVS ledger writes (badged SAMPLE), the gates
// tryable as dry runs (refused, approve, allowed), and clear/reset. Seeding needs
// project admin and an untouched issue; the backend words are shown verbatim when
// it refuses.
export function SampleControls({ d, refresh }) {
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const seeded = d?.sample?.seededIssueKeys?.length
    ? d.sample.seededIssueKeys
    : (d?.ledgers || []).filter((l) => l.sampleSeeded).map((l) => l.issueKey);
  // The issue that starts over budget stays the one to try after it is approved.
  const tryKey = d?.sample?.tryIssueKey || seeded[0];
  const tryRow = (d?.ledgers || []).find((l) => l.issueKey === tryKey);

  const run = async (name, fn) => {
    setBusy(name);
    setMsg(null);
    try {
      const out = await fn();
      if (out?.ok === false) throw new Error(out.reason || out.error || 'The backend refused that.');
      setMsg(out?.note || 'Done.');
      await refresh?.();
    } catch (e) {
      setMsg(String(e?.message || e));
    }
    setBusy(null);
  };
  const seed = () => run('seed', () => invoke('seedSampleData', {}));
  const clear = () => run('clear', () => invoke('clearSampleData', { issueKeys: seeded }));
  const reset = () => run('reset', async () => {
    const cleared = await invoke('clearSampleData', { issueKeys: seeded });
    if (cleared?.ok === false) return cleared;
    return invoke('seedSampleData', { issueKeys: seeded });
  });

  return (
    <div className="stackish">
      <p>
        <SampleBadge amount={seeded.length ? undefined : 4.83} />{' '}
        <span className="muted">
          {seeded.length
            ? `Sample data is on ${seeded.join(', ')}: ledger writes badged SAMPLE, not real spend. Run the checks on ${tryKey}, approve its request, then run them again.`
            : 'Seed the labelled sample onto up to three untouched recent issues: one over budget ($2.37 of $2.00, +$1.00 request pending), the rest within. Badged SAMPLE everywhere, no Jira comment, clear or reset any time. Needs project admin; an issue with a budget, a request or real spend is skipped.'}
        </span>
      </p>
      {seeded.length > 0 && tryKey && <TryChecks issueKey={tryKey} budgetUsd={tryRow?.budgetUsd} spentUsd={tryRow?.spentUsd} />}
      <p className="keys">
        {!seeded.length && (
          <button type="button" className="btn primary" disabled={!!busy} onClick={seed}>
            {busy === 'seed' ? 'Seeding' : 'Seed sample data'}
          </button>
        )}
        {seeded.length > 0 && (
          <>
            <button type="button" className="btn" disabled={!!busy} onClick={reset}>
              {busy === 'reset' ? 'Resetting' : 'Reset sample'}
            </button>
            <button type="button" className="btn" disabled={!!busy} onClick={clear}>
              {busy === 'clear' ? 'Clearing' : 'Clear sample'}
            </button>
          </>
        )}
      </p>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
