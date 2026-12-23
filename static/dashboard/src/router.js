import { useSyncExternalStore } from 'react';

// Every view has an address: #/app, #/app/issues/BURN-1, #/app/proof/judges. The same in Jira, inside the app's frame.
export const VIEWS = [
  { id: 'home', name: 'Home', icon: 'overview' },
  { id: 'issues', name: 'Issues', icon: 'issues' },
  { id: 'gates', name: 'Gates & Demo', icon: 'lock' },
  { id: 'activity', name: 'Activity & Ledger', icon: 'activity' },
  { id: 'proof', name: 'Proof & Judges', icon: 'approve' },
  { id: 'setup', name: 'Setup & MCP', icon: 'setup' },
];

export function parse(hash) {
  const [root, view, sub] = String(hash || '').replace(/^#?\/?/, '').split('/');
  if (root !== 'app' || !VIEWS.some((v) => v.id === view)) return { view: 'home', sub: null };
  let name = sub || null;
  try { name = name && decodeURIComponent(name); } catch { name = null; }
  return { view, sub: view === 'home' ? null : name };
}
export const href = (view = 'home', sub = null) => `#/app${view === 'home' ? '' : `/${view}`}${sub ? `/${encodeURIComponent(sub)}` : ''}`;
export const go = (view, sub) => { window.location.hash = href(view, sub); };

const listen = (fn) => { window.addEventListener('hashchange', fn); return () => window.removeEventListener('hashchange', fn); };
export function useRoute() {
  const hash = useSyncExternalStore(listen, () => window.location.hash);
  return parse(hash);
}
