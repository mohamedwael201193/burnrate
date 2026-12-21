import React, { useEffect, useRef, useState } from 'react';

// Motion helpers (vanilla React + rAF). Every animation has an instant final state under prefers-reduced-motion.
export const prefersReduced = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Count-up: first mount runs 0 -> value; later value changes (resolver polls) run from the value currently shown.
// The last frame snaps to exactly `value`, so the settled text is always fmt(value).
export function useCountUp(value, { duration = 900 } = {}) {
  const v = Number(value);
  const ok = value != null && Number.isFinite(v);
  const cur = useRef(ok && prefersReduced() ? v : 0);
  const [shown, setShown] = useState(cur.current);

  useEffect(() => {
    if (!ok) return undefined;
    if (prefersReduced() || cur.current === v) {
      cur.current = v;
      setShown(v);
      return undefined;
    }
    const from = cur.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / duration));
      const val = p >= 1 ? v : from + (v - from) * (1 - (1 - p) ** 3); // ease-out cubic, snap on the last frame
      cur.current = val;
      setShown(val);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v, ok, duration]);

  return ok ? shown : value;
}

// Animated number. An invisible copy of the final string holds the width, so nothing around it moves.
// Screen readers only ever get the final value.
export function Num({ value, fmt = (v) => String(Math.round(v)), duration = 900, className = '' }) {
  const shown = useCountUp(value, { duration });
  const final = fmt(value);
  const text = fmt(shown);
  if (text === final) return <span className={`numc ${className}`.trim()}>{final}</span>;
  return (
    <span className={`numc ${className}`.trim()}>
      <span className="numc-hold" aria-hidden="true">{final}</span>
      <span className="numc-live" aria-hidden="true">{text}</span>
      <span className="sr">{final}</span>
    </span>
  );
}

// false on first paint, true one frame later (so CSS transitions start from the initial state). Instant when reduced.
export function useMounted() {
  const [go, setGo] = useState(prefersReduced());
  useEffect(() => {
    if (go) return undefined;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setGo(true)); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [go]);
  return go;
}

// true after `ms` (used to drop the first-mount stagger delay so later live updates are not delayed).
export function useSettled(ms = 1300) {
  const [s, setS] = useState(prefersReduced());
  useEffect(() => {
    if (s) return undefined;
    const t = setTimeout(() => setS(true), ms);
    return () => clearTimeout(t);
  }, [s, ms]);
  return s;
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
