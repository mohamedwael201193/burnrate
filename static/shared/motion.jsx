import { useEffect, useState } from 'react';

// Motion helpers. Every animation has an instant final state under prefers-reduced-motion.
export const prefersReduced = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Money is never animated: a figure on screen is always one the ledger holds, in every frame.

// Load now, then every `ms` while the frame is visible, and at once when the person comes back to it
// (from the terminal, another tab, or the issue around the panel). A hidden frame costs no calls.
export function useLive(load, ms) {
  useEffect(() => {
    const visible = () => { if (!document.hidden) load(); };
    load();
    const t = setInterval(visible, ms);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [load, ms]);
}

// Live media query, used where the layout changes meaning (tab orientation, inline detail), not only looks.
export function useMedia(query) {
  const [hit, setHit] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const m = window.matchMedia(query);
    const on = () => setHit(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return hit;
}
