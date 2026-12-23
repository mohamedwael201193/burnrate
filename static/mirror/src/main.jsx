import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../shared/theme.css';
import '../../dashboard/src/dash.css';
import App from '../../dashboard/src/App.jsx';
import { createMirror } from './backend.js';

// Kept per tab, so a new visitor always starts at the beginning. A browser that blocks storage starts over on reload.
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
let store;
try { store = window.sessionStorage; store.getItem('burnrate'); } catch { store = memory(); }

const mirror = createMirror(store);
window.burnrateMirror = mirror; // what static/shared/mirror-bridge.js calls instead of Jira

// The dashboard reads again when its page gets focus, which is what happens in Jira when a person comes back to it.
let t;
mirror.subscribe(() => { clearTimeout(t); t = setTimeout(() => window.dispatchEvent(new Event('focus')), 60); });

function Web() {
  const [round, setRound] = useState(0); // starting over also starts the screens over
  return <App key={round} restart={async () => { await mirror.reset(); setRound((n) => n + 1); }} />;
}
mirror.ready.then(() => createRoot(document.getElementById('app')).render(<Web />));
