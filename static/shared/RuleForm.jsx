import React, { useEffect, useRef, useState } from 'react';
import { events, view } from '@forge/bridge';

// The settings of one Jira Automation action. Automation owns the Next button: it announces the click, and the form then
// hands over its values. Every change is handed over too, so nothing typed is lost.
export default function RuleForm({ fields }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.start])));
  const [bad, setBad] = useState({});
  const latest = useRef(values);
  latest.current = values;

  useEffect(() => {
    view.getContext().then(({ extension }) => {
      const saved = extension?.data?.inputs;
      const next = { ...latest.current, ...(saved && typeof saved === 'object' ? saved : {}) };
      latest.current = next;
      setValues(next);
      setBad(extension?.errors?.invalidInputs || {});
      view.submit(next); // the starting values count even if the person changes nothing
    }).catch(() => {});
    const sub = events.on('AUTOMATION_ACTION_SUBMIT', () => view.submit(latest.current));
    return () => { sub.then((s) => s.unsubscribe()).catch(() => {}); };
  }, []);

  const change = (f, raw) => {
    const value = f.type === 'number' && raw !== '' ? Number(raw) : raw;
    const next = { ...latest.current, [f.name]: value };
    latest.current = next;
    setValues(next);
    setBad(({ [f.name]: _, ...rest }) => rest);
    view.submit(next);
  };

  return (
    <form className="sf-form" onSubmit={(e) => { e.preventDefault(); view.submit(latest.current); }}>
      {fields.map((f) => {
        const missing = f.required && String(values[f.name] ?? '').trim() === '';
        const error = bad[f.name]?.message || (missing ? 'This is needed.' : null);
        const note = <small id={`${f.name}-help`} className={error ? 'err' : undefined}>{error || f.help}</small>;
        return f.type === 'checkbox' ? (
          <label key={f.name} className="tick">
            <input type="checkbox" checked={values[f.name] === true || values[f.name] === 'true'} onChange={(e) => change(f, e.target.checked)} aria-describedby={`${f.name}-help`} />
            <span>{f.label}<br />{note}</span>
          </label>
        ) : (
          <label key={f.name}>
            {f.label}
            <input type={f.type || 'text'} {...(f.type === 'number' ? { min: 0.01, max: 1000, step: 'any' } : {})} value={values[f.name] ?? ''} onChange={(e) => change(f, e.target.value)} aria-describedby={`${f.name}-help`} aria-invalid={Boolean(error)} />
            {note}
          </label>
        );
      })}
    </form>
  );
}
