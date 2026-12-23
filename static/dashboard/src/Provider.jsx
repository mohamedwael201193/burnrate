import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { CONNECTOR_CHECK, CopyBlock, when } from '../../shared/lib.jsx';

const SOURCE = 'https://burnrate-james32135s-projects.vercel.app/provider-receipt.mjs';

// The public key that signs provider receipts (src/provider.js). The private half never comes here.
export default function ProviderKey({ d, refresh }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const p = d.provider;
  if (p === undefined) return null; // this backend has no provider receipts
  const admin = d.secret?.isAdmin === true;
  const save = async (publicKey) => {
    setBusy(true);
    setMsg(null);
    try {
      const out = await invoke('setProviderKey', { publicKey });
      if (!out?.ok) throw new Error(out?.reason || 'The key was not changed.');
      setText('');
      await refresh?.();
    } catch (e) { setMsg(String(e?.message || e)); }
    setBusy(false);
  };
  return (
    <section className="card">
      <h2>Provider receipts</h2>
      <p>Agents report their own cost. Your LLM gateway or provider knows what was billed. A small job next to it signs the totals per issue, and Done is refused where they are higher than what was reported.</p>
      {p === null && <p className="err">The provider key could not be read. Reload to try again.</p>}
      {p?.configured && <p role="status">{p.through ? <>The {p.source} log has been read up to <b>{when(p.through)}</b>{p.unmappedUsd > 0 ? `, with $${p.unmappedUsd.toFixed(2)} that no issue could be named for` : ''}.</> : 'The key is set. No complete receipt has arrived yet.'}</p>}
      {p && !p.configured && (
        <>
          <p className="muted">On the server where the gateway runs, never where an agent works:</p>
          <CopyBlock title="Terminal" label="Commands that make a signing key" text={`curl -fsSLO ${SOURCE} &&\n${CONNECTOR_CHECK} &&\nnode provider-receipt.mjs new-key --key burnrate-provider.pem`} />
        </>
      )}
      {p?.configured && !p.through && (
        <CopyBlock title="On a schedule, for example every 10 minutes" label="Command that sends a receipt"
          text={`node provider-receipt.mjs send --key burnrate-provider.pem \\\n  --url "${d.connect?.mcpUrl || '<mcp webtrigger URL>'}" \\\n  --source litellm --since ${new Date().toISOString().slice(0, 8)}01`} />
      )}
      {p?.configured && (
        <p className="muted small">One gateway key per issue proves which issue spent it. With one shared key, add <span className="mono">--shared-key &lt;alias&gt; --projects BURN</span>: each request then names its issue in a header the gate sets. The total is still the gateway&apos;s, but the split is the word of the machine the agent runs on.</p>
      )}
      {p && admin && (
        <div className="keys">
          {!p.configured && <input className="note-in" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} spellCheck="false" autoComplete="off" aria-label="Public key" placeholder="brk_..." />}
          {!p.configured && <button type="button" className="btn primary" disabled={busy || !text.trim()} onClick={() => save(text)}>Save public key</button>}
          {p.configured && <button type="button" className="btn" disabled={busy} onClick={() => save(null)}>Remove the key</button>}
        </div>
      )}
      {p && !admin && <p className="muted small">Only a site admin can change the key.</p>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </section>
  );
}
