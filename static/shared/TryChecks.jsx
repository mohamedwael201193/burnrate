import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

const CHECKS = [
  ['hook', 'Check the agent stop', 'Agent stop', 'The hook denies the next tool call'],
  ['reserve', 'Reserve $0.50 as the agent', 'Reserve', 'The agent asks before it spends'], // TRY_RESERVE_USD in src/resolvers.js
  ['done', 'Check the Done gate', 'Done gate', 'The ticket cannot close over budget'],
];
const ALL = CHECKS.map(([kind]) => kind);

// The three gates, run dry against this issue's ledger: refused while over budget, allowed after a person
// approves. The backend writes nothing for either (see trySampleRefusal), so running them can never make
// the Done gate read as attached, and they are safe to run unasked: once when the sample appears, and again
// whenever its money changes, so an approval turns the refusals around in front of the person who gave it.
// An answer from before a change is dropped: a stale "refused" would lie.
export default function TryChecks({ issueKey, budgetUsd, spentUsd }) {
  const [busy, setBusy] = useState(null);
  const [answers, setAnswers] = useState({});
  const [err, setErr] = useState(null);
  const [again, setAgain] = useState(false);
  const money = `${issueKey}|${budgetUsd}|${spentUsd}`;
  const last = useRef(null);
  const run = useRef(0);

  const check = async (kinds) => {
    const id = ++run.current;
    setErr(null);
    for (const kind of kinds) {
      setBusy(kind);
      let out;
      try {
        out = await invoke('trySampleRefusal', { issueKey, kind });
        if (!out || out.ok === false) throw new Error(out?.reason || 'The check could not run.');
      } catch (e) {
        if (id !== run.current) return;
        setErr(String(e?.message || e));
        setBusy(null);
        return;
      }
      if (id !== run.current) return;
      setAnswers((a) => ({ ...a, [kind]: out }));
    }
    setBusy(null);
  };

  useEffect(() => {
    if (last.current === money) return;
    setAgain(last.current !== null);
    last.current = money;
    setAnswers({});
    check(ALL);
  }); // no dependency list: the guard above is the dependency, and only a change of `money` passes it

  const note = CHECKS.map(([k]) => answers[k]?.note).filter(Boolean).at(-1);

  return (
    <div className="try">
      <div className="try-row">
        {CHECKS.map(([kind, label, , hint]) => (
          <button key={kind} type="button" className={`btn try-key${busy === kind ? ' busy' : ''}`} disabled={!!busy} onClick={() => check([kind])}>
            <span>{busy === kind ? 'Checking' : label}</span>
            <small>{hint}</small>
          </button>
        ))}
      </div>
      <div className="try-out" role="status">
        {again && <p>The numbers changed, so all three ran again.</p>}
        {CHECKS.filter(([kind]) => answers[kind]).map(([kind, , name]) => (
          <p key={kind} className={`ans${answers[kind].refused ? ' no' : ''}`}>
            <b className={answers[kind].refused ? 'err' : 'ok'}>{name}: {answers[kind].refused ? (kind === 'hook' ? 'denied' : 'refused') : 'allowed'}.</b> {answers[kind].reason}
          </p>
        ))}
        {note && <p className="muted">{note}</p>}
        {!note && <p className="muted">Dry runs of the real rules on {issueKey}. Nothing is saved.</p>}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
