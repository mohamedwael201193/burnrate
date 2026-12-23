import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// The projects this person can see and the state of the Done gate in the chosen one (src/demo.js getGate).
export function useProjects(once = false) {
  const [state, setState] = useState({});
  const [projectKey, pick] = useState(null);
  const load = async (key) => {
    try {
      const out = await invoke('getGate', key ? { projectKey: key } : {});
      setState(out?.ok ? out : { gone: true, reason: out?.reason });
      if (out?.ok) pick(out.projectKey);
    } catch (e) { setState({ gone: true, reason: String(e?.message || e) }); }
  };
  useEffect(() => { load(); }, []);
  return { ...state, projectKey, load, setProjectKey: (key) => { pick(key); if (!once) load(key); } };
}

// Setup, step 5. The app adds its validator to every transition into Done, or takes it off, as the person who pressed.
export function GateControls() {
  const { projects, projectKey, gate, gone, reason, setProjectKey, load } = useProjects();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [shared, setShared] = useState(false);
  const set = async (on, allowShared = false) => {
    setBusy(true);
    setMsg(null);
    setShared(false);
    try {
      const out = await invoke('setGate', { projectKey, on, allowShared });
      if (!out?.ok) { setShared(out?.shared !== undefined); throw new Error(out?.reason || 'The gate was not changed.'); }
      await load(projectKey);
    } catch (e) { setMsg(String(e?.message || e)); }
    setBusy(false);
  };
  if (gone) return reason && !/not available/.test(reason) ? <p className="err">{reason}</p> : null;
  if (!projects) return <p className="muted">Reading the workflow.</p>;
  return (
    <div className="stackish">
      <div className="keys">
        <label className="pick"><span className="sr">Project</span>
          <select value={projectKey || ''} disabled={busy} onChange={(e) => setProjectKey(e.target.value)}>{projects.map((p) => <option key={p.key} value={p.key}>{p.key} {p.name}</option>)}</select>
        </label>
        {!gate?.attached && <button type="button" className="btn primary" disabled={busy} onClick={() => set(true)}>{busy ? 'Changing the workflow' : 'Attach the gate to Done'}</button>}
        {(gate?.gated || gate?.attached) && <button type="button" className="btn" disabled={busy} onClick={() => set(false)}>Take the gate off</button>}
        {shared && <button type="button" className="btn" disabled={busy} onClick={() => set(true, true)}>Attach it for all of them</button>}
      </div>
      <p className="muted">{gate ? `${projectKey}: the gate is ${gate.attached ? 'on every way into Done' : gate.gated ? 'on some ways into Done' : 'off'}. ` : `${projectKey}: Jira does not let you read this workflow. `}Changing a workflow needs a Jira admin.</p>
      {msg && <p className="err" role="alert">{msg}</p>}
    </div>
  );
}
