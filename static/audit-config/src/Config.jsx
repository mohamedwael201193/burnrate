import React, { useEffect, useState } from 'react';
import { view } from '@forge/bridge';

// Settings of the Confluence macro. Only these two values are stored on the page.
export default function Config() {
  const [projectKey, setProjectKey] = useState('');
  const [sprint, setSprint] = useState('');
  const [err, setErr] = useState(null);
  useEffect(() => {
    view.getContext().then(({ extension }) => {
      setProjectKey(String(extension?.config?.projectKey || ''));
      setSprint(String(extension?.config?.sprint || ''));
    }).catch(() => {});
  }, []);
  const save = async (e) => {
    e.preventDefault();
    const key = projectKey.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+$/.test(key)) { setErr('Type a Jira project key, such as BURN.'); return; }
    try { await view.submit({ config: { projectKey: key, sprint: sprint.trim() } }); } catch (x) { setErr(String(x?.message || x)); }
  };
  return (
    <form className="sf-form" onSubmit={save}>
      <label>Jira project key
        <input value={projectKey} onChange={(e) => { setProjectKey(e.target.value); setErr(null); }} spellCheck="false" autoComplete="off" placeholder="BURN" aria-invalid={Boolean(err)} aria-describedby="key-help" />
        <small id="key-help" className={err ? 'err' : undefined}>{err || 'The part before the number in an issue key.'}</small>
      </label>
      <label>Sprint (optional)
        <input value={sprint} onChange={(e) => setSprint(e.target.value)} maxLength={200} autoComplete="off" aria-describedby="sprint-help" />
        <small id="sprint-help">A sprint name or id. Leave empty for the whole project.</small>
      </label>
      <div className="sf-keys">
        <button type="submit" className="btn primary">Save</button>
        <button type="button" className="btn" onClick={() => view.close()}>Cancel</button>
      </div>
    </form>
  );
}
