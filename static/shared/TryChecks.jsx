import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

const CHECKS = [
  ['hook', 'Check the agent stop', 'Agent stop', 'The hook denies the next tool call'],
  ['reserve', 'Reserve $0.50 as the agent', 'Reserve', 'The agent asks before it spends'], // TRY_RESERVE_USD in src/resolvers.js
  ['done', 'Check the Done gate', 'Done gate', 'The ticket cannot close over budget'],
];

// The three gates, run dry against this issue's ledger: refused while over budget, allowed after a person
// approves. The backend writes nothing for either (see trySampleRefusal), so running them can never make
// the Done gate read as attached. Answers are dropped when the money changes: a stale "refused" would lie.
export default function TryChecks({ issueKey, budgetUsd, spentUsd }) {
  const [busy, setBusy] = useState(null);
  const [answers, setAnswers] = useState({});
  const [err, setErr] = useState(null);
  const [again, setAgain] = useState(false);
  const money = `${issueKey}|${budgetUsd}|${spentUsd}`;
  const last = useRef(money);

  useEffect(() => {
    if (last.current === money) return;
    last.current = money;
    setAgain(Object.keys(answers).length > 0);
    setAnswers({});
  }, [money, answers]);

  const run = async (kind) => {
    setBusy(kind);
    setErr(null);
    try {
      const out = await invoke('trySampleRefusal', { issueKey, kind });
      if (!out || out.ok === false) throw new Error(out?.reason || 'The check could not run.');
      setAnswers((a) => ({ ...a, [kind]: out }));
      setAgain(false);
    } catch (e) {
      setErr(String(e?.message || e));
    }
    setBusy(null);
  };
  const note = CHECKS.map(([k]) => answers[k]?.note).filter(Boolean).at(-1);

  return (
    <div className="try">
      <div className="try-row">
        {CHECKS.map(([kind, label, , hint]) => (
          <button key={kind} type="button" className={`btn gate-btn${busy === kind ? ' checking' : ''}`} disabled={!!busy} onClick={() => run(kind)}>
            <span className="gate-ico" aria-hidden="true" />
            <span>{busy === kind ? 'Checking the gate…' : label}<small>{hint}</small></span>
          </button>
        ))}
      </div>
      <div role="status">
        {CHECKS.filter(([kind]) => answers[kind]).map(([kind, , name]) => (
          <p key={kind} className={`try-answer${answers[kind].refused ? ' refused' : ''}`}>
            <b className={answers[kind].refused ? 'err' : 'ok'}>{name}: {answers[kind].refused ? (kind === 'hook' ? 'denied' : 'refused') : 'allowed'}.</b> {answers[kind].reason}
          </p>
        ))}
        {again && <p>The budget changed. Run the checks again.</p>}
        {note && <p className="muted">{note}</p>}
        {!note && !again && <p className="muted">Dry runs of the real rules on {issueKey}. Nothing is saved.</p>}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
