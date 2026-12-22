import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../shared/theme.css';
import './mirror.css';
import Shell from './Shell.jsx';
import { createMirror } from './backend.js';

const mirror = createMirror(window.sessionStorage); // per tab: a new visitor always starts at the beginning
// What the two app frames call instead of Jira (static/shared/mirror-bridge.js).
window.burnrateMirror = {
  invoke: mirror.invoke,
  open: (url) => { const key = String(url).match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)$/)?.[1]; if (key) window.location.hash = key; },
};
// A frame reloads when it gets focus, which is what happens in Jira when a person comes back to it.
let t;
mirror.subscribe(() => {
  clearTimeout(t);
  t = setTimeout(() => { for (const f of document.querySelectorAll('iframe')) f.contentWindow?.dispatchEvent(new Event('focus')); }, 60);
});
mirror.ready.then(() => createRoot(document.getElementById('root')).render(<Shell mirror={mirror} />));
