import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { fmtUsd } from '../../src/budget.js';
import { prefersReduced } from './motion.jsx';

// The one figure of this product: a fuse burning toward a gate.
// Length of the fuse = the budget. The burnt part = real spend. The ember = where spend is now. The gate = 100%.
// Everything is drawn in measured pixels, so strokes stay crisp. There are no words in the drawing.

const CAP = 200; // the scale never goes past 200% of budget; above that a break mark is drawn
const PAD_L = 4;
const PAD_R = 14;

const SIZES = {
  lg: { h: 72, cord: 4, step: 14, drop: 10, gateW: 16, gateH: 50, ember: [3.5, 7, 16] },
  row: { h: 52, cord: 3, step: 12, drop: 8, gateW: 12, gateH: 34, ember: [2.6, 5.2, 11] },
  sm: { h: 26, cord: 2, step: 10, drop: 5, gateW: 8, gateH: 18, ember: [1.6, 3.4, 6.5] },
};

// Spend as a percentage of budget. null: nothing to compare (no budget, no spend). Infinity: spend on a zero budget.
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

const reservedPct = ({ budgetUsd, reservedUsd }) => (budgetUsd > 0 ? ((reservedUsd || 0) / budgetUsd) * 100 : 0);

// End of the scale for one issue: at least 125%, otherwise a little past whatever has to be drawn.
export function scaleFor(x) {
  const pct = usedPct(x) ?? 0;
  return Math.min(CAP, Math.max(125, pct + reservedPct(x) + 8));
}

// One scale for many rows, so all their gates stand on the same vertical line.
export const sharedScale = (rows) => rows.reduce((m, x) => Math.max(m, scaleFor(x)), 125);

// CSS position of the gate inside an element as wide as the fuse.
export const gateLeft = (scaleMax) => `calc(${PAD_L}px + (100% - ${PAD_L + PAD_R}px) * ${100 / scaleMax})`;

const easeOut = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));

// Diagonal strands between the two edges of the cord.
function twist(x0, x1, y, half, step) {
  let d = '';
  for (let x = x0 + 2; x + step * 0.7 < x1; x += step) d += `M${x.toFixed(1)} ${y + half}L${(x + step * 0.7).toFixed(1)} ${y - half}`;
  return d;
}

export default function Fuse({ budgetUsd, spentUsd, reservedUsd = 0, verdict, size = 'lg', scaleMax, i = 0 }) {
  const root = useRef(null);
  const burnClip = useRef(null);
  const cordClip = useRef(null);
  const front = useRef(null);
  const pos = useRef(null); // ember position now, in scale percent
  const [w, setW] = useState(0);
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');

  const x = { budgetUsd, spentUsd, reservedUsd };
  const S = SIZES[size];
  const max = scaleMax || scaleFor(x);
  const pct = usedPct(x) ?? 0;
  const over = verdict === 'over' || spentUsd > budgetUsd;
  const lit = spentUsd > 0;
  const broken = pct > max; // off the scale: draw a break and park the ember near the end
  const shown = broken ? max * 0.97 : pct;

  const inner = Math.max(10, w - PAD_L - PAD_R);
  const X = (p) => PAD_L + (p / max) * inner;
  const ground = S.h - 6.5;
  const y = ground - S.drop - S.cord;
  const gx = Math.round(X(100)) + 0.5;
  const top = ground - S.gateH;
  const end = X(max);
  const emberX = X(shown);
  const resEnd = Math.min(end, emberX + (reservedPct(x) / max) * inner);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Move the ember, and with it the edge between burnt and unburnt cord. Only transforms are touched.
  useLayoutEffect(() => {
    const el = root.current;
    if (!w || !el) return undefined;
    const place = (p) => {
      const at = X(p);
      pos.current = p;
      burnClip.current?.setAttribute('transform', `translate(${at - w} 0)`);
      cordClip.current?.setAttribute('transform', `translate(${at} 0)`);
      front.current?.setAttribute('transform', `translate(${at} ${y})`);
      el.dataset.past = over && p >= 100 ? '1' : '0';
    };
    const settle = () => {
      place(shown);
      el.dataset.settled = '1';
    };
    const from = pos.current ?? 0;
    if (prefersReduced() || Math.abs(from - shown) < 0.01) {
      settle();
      return undefined;
    }
    const first = pos.current == null;
    const delay = first ? Math.min(i * 60, 360) : 0;
    const t0 = performance.now() + delay;
    let raf = 0;
    place(from);
    const step = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 900));
      if (p >= 1) { settle(); return; }
      place(from + (shown - from) * easeOut(p));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const fallback = setTimeout(settle, delay + 1300); // a throttled frame must not leave the figure half burnt
    return () => { cancelAnimationFrame(raf); clearTimeout(fallback); };
  }, [w, shown, max, over, i, size]);

  const label = budgetUsd > 0
    ? `Spent ${fmtUsd(spentUsd)} of ${fmtUsd(budgetUsd)} budget, ${pctText(x)}${reservedUsd > 0 ? `, ${fmtUsd(reservedUsd)} reserved` : ''}. ${over ? 'Past the gate at 100% of budget.' : 'Before the gate at 100% of budget.'}`
    : `Spent ${fmtUsd(spentUsd)} against a budget of ${fmtUsd(budgetUsd || 0)}.`;

  return (
    <span className={`fz fz-${size}`} ref={root} role="img" aria-label={label} style={{ height: S.h }}>
      {w > 0 && (
        <svg width={w} height={S.h} aria-hidden="true">
          <defs>
            <clipPath id={`b${id}`}><rect ref={burnClip} width={w} height={S.h} /></clipPath>
            <clipPath id={`c${id}`}><rect ref={cordClip} width={w} height={S.h} /></clipPath>
            <clipPath id={`g${id}`}><rect x={gx} y={top} width={S.gateW} height={S.gateH} /></clipPath>
            <pattern id={`h${id}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <path d="M0 0V5" className="fz-res-hatch" />
            </pattern>
          </defs>

          <line className="fz-ground" x1={PAD_L} x2={end} y1={ground} y2={ground} />
          {size === 'lg' && [0, 25, 50, 75].map((p) => (
            <line key={p} className="fz-mark" x1={Math.round(X(p)) + 0.5} x2={Math.round(X(p)) + 0.5} y1={ground} y2={ground + 5} />
          ))}

          <Gate gx={gx} top={top} ground={ground} S={S} over={over} clip={`url(#g${id})`} />

          {/* unburnt cord, from the ember to the gate */}
          <g clipPath={`url(#c${id})`}>
            <path className="fz-cord" d={`M${PAD_L} ${y - S.cord}H${gx}M${PAD_L} ${y + S.cord}H${gx}`} />
            <path className="fz-twist" d={twist(PAD_L, gx, y, S.cord, S.step)} />
          </g>

          {/* burnt cord: broken strands of ash; past the gate the trail is red */}
          <g clipPath={`url(#b${id})`}>
            <path className="fz-ash" strokeWidth={S.cord * 0.8} strokeDasharray="26 4 7 3 34 5 12 3" d={`M${PAD_L} ${y - S.cord * 0.35}H${gx}`} />
            <path className="fz-ash fz-ash-low" strokeWidth={S.cord * 0.55} strokeDasharray="14 6 30 4 9 5" d={`M${PAD_L + 6} ${y + S.cord * 0.6}H${gx}`} />
            {over && <path className="fz-past" strokeWidth={S.cord * 0.8} strokeDasharray="20 3 9 2 26 3" d={`M${gx} ${y}H${end}`} />}
          </g>

          {!lit && <path className="fz-cord" d={`M${PAD_L} ${y - S.cord}q-4 0 -4 -4M${PAD_L} ${y}h-4M${PAD_L} ${y + S.cord}q-4 0 -4 4`} />}

          {broken && <BreakMark x={(gx + S.gateW + emberX - S.ember[1]) / 2} y={y} cord={S.cord} />}

          <g ref={front}>
            {reservedUsd > 0 && resEnd > emberX && (
              <g>
                <rect className="fz-res-bed" x="0.500" y={-S.cord - 0.5} width={resEnd - emberX} height={S.cord * 2 + 1} />
                <rect fill={`url(#h${id})`} x="0.500" y={-S.cord - 0.5} width={resEnd - emberX} height={S.cord * 2 + 1} />
              </g>
            )}
            {lit && <Ember r={S.ember} sparks={size === 'lg'} />}
          </g>
        </svg>
      )}
    </span>
  );
}

// Two posts, a bar across the top, and a grille that is lifted (open) or dropped (shut).
function Gate({ gx, top, ground, S, over, clip }) {
  const right = gx + S.gateW;
  const third = S.gateW / 3;
  const bottom = ground - 2;
  const teeth = [gx + third, gx + third * 2];
  const vars = { '--up': `${-S.gateH * 0.74}px`, '--rest': `${-S.gateH * 0.4}px` };
  return (
    <g className={over ? 'fz-shut' : 'fz-open'} style={vars}>
      <g clipPath={clip}>
        <path
          className="fz-grille"
          d={`${teeth.map((t) => `M${t} ${top - S.gateH}V${bottom}`).join('')}M${gx} ${bottom - 1}H${right}`}
        />
      </g>
      <path className="fz-post" d={`M${gx} ${ground}V${top}H${right}V${ground}`} />
      {S.gateH > 24 && <path className="fz-post" d={`M${gx - 3} ${top}H${right + 3}`} />}
    </g>
  );
}

function Ember({ r, sparks }) {
  const [core, mid, halo] = r;
  const at = [[-5, -15, 1.3], [6, -21, 1.1], [11, -12, 1.4], [-11, -25, 0.9]];
  return (
    <g>
      <circle className="fz-halo" r={halo} />
      <circle className="fz-ember" r={mid} />
      <circle className="fz-hot" r={core} />
      {sparks && at.map(([dx, dy, s]) => (
        <circle key={dx} className="fz-spark" cx={dx} cy={dy} r={s} style={{ '--sx': `${-dx}px`, '--sy': `${-dy}px` }} />
      ))}
    </g>
  );
}

function BreakMark({ x, y, cord }) {
  const h = cord + 5;
  return (
    <g>
      <path className="fz-break-gap" d={`M${x - 5} ${y + h}L${x + 1} ${y - h}h6L${x + 1} ${y + h}z`} />
      <path className="fz-break" d={`M${x - 5} ${y + h}L${x + 1} ${y - h}M${x + 1} ${y + h}L${x + 7} ${y - h}`} />
    </g>
  );
}

// Words for the drawing, wherever a fuse is the main figure: reserved is held, not spent.
export function FuseLegend() {
  return (
    <ul className="fz-legend" aria-label="How to read the fuse">
      <li><span className="fz-sw spent" aria-hidden="true" />Spent (burnt)</li>
      <li><span className="fz-sw reserved" aria-hidden="true" />Reserved (held, not spent)</li>
      <li><span className="fz-sw remaining" aria-hidden="true" />Remaining</li>
      <li><span className="fz-sw gate" aria-hidden="true" />Done gate, 100%</li>
    </ul>
  );
}
