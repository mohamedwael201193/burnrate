import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { fmtUsd } from '../../src/budget.js';
import { prefersReduced } from './motion.jsx';

// The one figure of this product: a fuse burning into a gate.
// Spent is solid, reserved is hatched, remaining is hollow, past the gate is red.
// Fixed scale: 0 to 100% of budget fills the first 78% of the field, 100 to 200% the last 22%.
export const GATE_AT = 78;

const SIZES = {
  focal: { h: 148, bar: 22, top: 51, gate: 28, r: 11, extras: true },
  lg: { h: 104, bar: 18, top: 36, gate: 22, r: 10, extras: true },
  row: { h: 56, bar: 14, top: 21, gate: 16, r: 7, extras: false },
  sm: { h: 24, bar: 10, top: 7, gate: 10, r: 5, extras: false },
};

// Position of a percentage of budget on the field, 0..1.
export function fieldAt(pct) {
  const p = Math.min(200, Math.max(0, pct));
  const g = GATE_AT / 100;
  return p <= 100 ? (p / 100) * g : g + ((p - 100) / 100) * (1 - g);
}

// Spend as a percentage of budget. null: nothing to compare. Infinity: spend on a zero budget.
export function usedPct({ budgetUsd, spentUsd }) {
  if (budgetUsd > 0) return (spentUsd / budgetUsd) * 100;
  return spentUsd > 0 ? Infinity : null;
}

// Printed percentage. Rounding never hides which side of the gate an issue is on.
export function pctText(x) {
  const pct = usedPct(x);
  if (pct == null) return '0%';
  if (pct === Infinity) return 'No budget';
  if (pct > 100 && Math.round(pct) <= 100) return 'Over 100%';
  if (pct < 100 && Math.round(pct) >= 100) return '99%';
  if (pct > 0 && pct < 1) return '<1%';
  return `${Math.round(pct).toLocaleString('en-US')}%`;
}

const easeOut = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));

// Labels of the two-zone scale. `short` leaves 80 as an unlabelled notch; a ruler narrower than 480px does the same in CSS.
export function Ruler({ short = false }) {
  const at = (p) => ({ left: `${fieldAt(p) * 100}%` });
  return (
    <div className="ruler" aria-hidden="true">
      <span style={at(0)}>0</span>
      <span style={at(50)}>50</span>
      <i className={short ? undefined : 'narrow'} style={at(80)} />
      {!short && <span className="wide" style={at(80)}>80</span>}
      <span className="gate" style={at(100)}>100{!short && <em className="wide"> Done</em>} gate</span>
      <span style={at(200)}>200%</span>
    </div>
  );
}

export default function Fuse({ budgetUsd, spentUsd, reservedUsd = 0, verdict, size = 'lg', i = 0, loading = false }) {
  const root = useRef(null);
  const burnClip = useRef(null);
  const restClip = useRef(null);
  const front = useRef(null);
  const pos = useRef(null); // ember position now, in percent of budget
  const [w, setW] = useState(0);
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');

  const S = SIZES[size] || SIZES.lg;
  const raw = loading ? null : usedPct({ budgetUsd, spentUsd });
  const nobudget = raw === Infinity;
  const pct = raw == null ? 0 : Math.min(raw, 200);
  const broken = raw != null && !nobudget && raw > 200;
  const over = !loading && (verdict === 'over' || spentUsd > budgetUsd);
  const lit = !loading && spentUsd > 0;
  const resPct = !loading && budgetUsd > 0 ? ((reservedUsd || 0) / budgetUsd) * 100 : 0;

  const X = (p) => fieldAt(p) * w;
  const emberAt = (p) => Math.min(w - S.r, Math.max(S.r * 0.6, X(p)));
  const gx = Math.round(w * (GATE_AT / 100));
  const gl = gx - S.gate / 2;
  const gr = gx + S.gate / 2;
  const { top, bar, h } = S;
  const mid = top + bar / 2;
  const lintel = Math.max(1, top - (size === 'sm' ? 4 : 8));
  const gateBottom = Math.min(h - 1, top + bar + (size === 'sm' ? 3 : 5));
  const up = -(gateBottom - lintel) + (size === 'sm' ? 3 : 6);
  const resW = Math.max(0, Math.min(w, X(pct + resPct)) - X(pct));
  const teeth = size === 'sm' || size === 'row' ? [0.3, 0.7] : [0.22, 0.5, 0.78];

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Move the ember and with it the edge between spent and remaining. Only transforms change.
  useLayoutEffect(() => {
    const el = root.current;
    if (!w || !el) return undefined;
    const place = (p) => {
      pos.current = p;
      const at = p > 0 ? emberAt(p) : 0;
      burnClip.current?.setAttribute('transform', `translate(${(p >= 200 || nobudget ? w : at) - w} 0)`);
      restClip.current?.setAttribute('transform', `translate(${at} 0)`);
      front.current?.setAttribute('transform', `translate(${at} ${mid})`);
      el.dataset.past = p > 100.0001 ? '1' : '0';
    };
    const settle = () => { place(pct); el.dataset.settled = '1'; };
    const first = pos.current == null;
    const from = pos.current ?? 0;
    if (prefersReduced() || Math.abs(from - pct) < 0.01) { settle(); return undefined; }
    const delay = first ? 120 + Math.min(i * 40, 160) : 80;
    const t0 = performance.now() + delay;
    let raf = 0;
    if (first) el.dataset.settled = '0';
    place(from);
    const step = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 900));
      if (p >= 1) { settle(); return; }
      place(from + (pct - from) * easeOut(p));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const fallback = setTimeout(settle, delay + 1100); // a throttled frame must not leave the figure half burnt
    return () => { cancelAnimationFrame(raf); clearTimeout(fallback); };
  }, [w, pct, i, size, nobudget]);

  const label = loading ? 'Loading budget'
    : budgetUsd > 0
      ? `Spent ${fmtUsd(spentUsd)} of ${fmtUsd(budgetUsd)} budget, ${pctText({ budgetUsd, spentUsd })}${reservedUsd > 0 ? `, ${fmtUsd(reservedUsd)} reserved` : ''}. ${over ? 'Past the gate at 100% of budget.' : 'Before the gate at 100% of budget.'}`
      : spentUsd > 0 ? `No budget. ${fmtUsd(spentUsd)} spent.` : 'No budget set.';

  // words under their own segment, dropped when the segment is narrower than the word
  const words = [];
  if (S.extras && w > 0 && budgetUsd > 0) {
    const add = (word, a, b) => { if (b - a >= word.length * 7.3 + 8) words.push({ word, x: (a + b) / 2 }); };
    add('spent', 0, X(pct));
    add('reserved', X(pct), X(pct) + resW);
    add('left', X(pct) + resW, X(100) - S.gate / 2);
  }
  const none = !loading && !(budgetUsd > 0) ? (spentUsd > 0 ? 'No budget' : 'No budget set') : null;
  const braid = () => {
    let d = '';
    for (let x = 4; x + bar * 0.6 < X(100); x += 12) d += `M${x} ${top + bar}l${bar * 0.6} ${-bar}`;
    return d;
  };

  return (
    <span className={`fz fz-${size}${nobudget ? ' fz-nobudget' : ''}`} ref={root} role="img" aria-label={label} style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} aria-hidden="true">
          <defs>
            <clipPath id={`b${id}`}><rect ref={burnClip} x="0" y="0" width={w} height={h} transform={`translate(${-w} 0)`} /></clipPath>
            <clipPath id={`r${id}`}><rect ref={restClip} x="0" y="0" width={w} height={h} /></clipPath>
            <clipPath id={`g${id}`}><rect x={gl} y={lintel} width={S.gate} height={gateBottom - lintel + 1} /></clipPath>
            <linearGradient id={`e${id}`} gradientUnits="userSpaceOnUse" x1="0" x2={Math.max(1, emberAt(Math.min(pct, 100)))} y1="0" y2="0">
              <stop offset="0" style={{ stopColor: 'var(--ember-deep)' }} />
              <stop offset=".72" style={{ stopColor: 'var(--ember-fill)' }} />
              <stop offset="1" style={{ stopColor: size === 'sm' ? 'var(--ember-fill)' : 'var(--ember-lit)' }} />
            </linearGradient>
            <linearGradient id={`s${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#FFF" stopOpacity=".28" />
              <stop offset=".35" stopColor="#FFF" stopOpacity="0" />
              <stop offset=".55" stopColor="#000" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity=".38" />
            </linearGradient>
            <pattern id={`t${id}`} x="0" y={top} width="11" height={bar} patternUnits="userSpaceOnUse">
              <path className="fz-strand" d={`M1 ${bar}C3 ${bar * 0.6} 7 ${bar * 0.4} 9 0`} />
            </pattern>
            <pattern id={`h${id}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5" className="fz-hatch" /></pattern>
          </defs>

          {/* remaining: hollow casing up to the budget */}
          <g clipPath={`url(#r${id})`}>
            <rect className="fz-casing" x="0.75" y={top + 0.75} width={Math.max(0, X(100) - 1.5)} height={bar - 1.5} />
            {S.extras && !loading && <path className="fz-braid" d={braid()} />}
          </g>
          {/* spent: solid; past the gate: red, same height */}
          {lit && (
            <g clipPath={`url(#b${id})`}>
              <rect className="fz-spent" x="0" y={top} width={nobudget ? w : gx} height={bar} style={nobudget ? undefined : { fill: `url(#e${id})` }} />
              {!nobudget && <rect className="fz-past" x={gx} y={top} width={w - gx} height={bar} />}
              {/* twisted cord and a rounded section, over the flat fill */}
              {size !== 'sm' && <rect x="0" y={top} width={w} height={bar} fill={`url(#t${id})`} />}
              {size !== 'sm' && <rect x="0" y={top} width={w} height={bar} fill={`url(#s${id})`} />}
            </g>
          )}

          <g className={over ? 'fz-shut' : 'fz-open'} style={{ '--up': `${up}px` }}>
            <path className="fz-post" d={`M${gl} 0V${h}M${gr} 0V${h}M${gl - 3} ${lintel}H${gr + 3}`} />
            <g clipPath={`url(#g${id})`}>
              <path className="fz-grille" d={`${teeth.map((t) => `M${gl + S.gate * t} ${lintel - h}V${gateBottom}`).join('')}M${gl} ${gateBottom - 1}H${gr}`} />
            </g>
          </g>

          {broken && <path className="fz-break" d={`M${gr + 6} ${top + bar + 4}l8 ${-bar - 8}M${gr + 12} ${top + bar + 4}l8 ${-bar - 8}`} />}

          <g ref={front}>
            {resPct > 0 && resW > 1 && (
              <g>
                <rect x="0" y={-bar / 2} width={resW} height={bar} fill={`url(#h${id})`} />
                <rect className="fz-res" x="0" y={-bar / 2 + 0.75} width={resW} height={bar - 1.5} />
                <path className="fz-res" d={`M${resW - 4} ${-bar / 2 - 3}h4v${bar + 6}h-4`} />
              </g>
            )}
            {lit && !nobudget && <Ember r={S.r} sparks={S.extras} />}
          </g>

          {words.map((t) => <text key={t.word} className="fz-word" x={t.x} y={top + bar + 20} textAnchor="middle">{t.word}</text>)}
          {none && size !== 'sm' && <text className="fz-none" x="0" y={Math.max(12, top - 6)}>{none}</text>}
        </svg>
      )}
    </span>
  );
}

function Ember({ r, sparks }) {
  const at = [[-8, -r - 7, 1.4], [5, -r - 12, 1.2], [r + 2, -r - 3, 1.5], [-r - 6, -r - 12, 1], [r + 9, -r + 1, 1.1], [-1, -r - 18, 0.9]];
  return (
    <g>
      <circle className="fz-halo" r={r * 1.9} />
      <circle className="fz-ember" r={r} />
      <circle className="fz-hot" r={r * 0.46} />
      {sparks && at.map(([x, y, s], n) => <circle key={x} className="fz-spark" cx={x} cy={y} r={s} style={{ animationDelay: `${n * -0.43}s` }} />)}
    </g>
  );
}
