import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { confirmedUsd, fmtUsd } from '../../src/budget.js';

// Cumulative recorded spend (step-after, spend is discrete) against the budget.
// Data: events with kind === 'spend' and deltaUsd > 0 (the field budget.js writes per api_request), sorted by `at`,
// cumulated in order. Nothing is estimated or interpolated. Fewer than 2 spend events -> honest message, no curve.
// Points are computed in pixel space from the measured width (ResizeObserver).
const PAD = { l: 60, r: 14, t: 26, b: 6 };
const LOW = 0.4; // under this share of budget the y scale follows the spend instead

const px = (v) => Math.round(v) + 0.5;
const tm = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? '—' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function spendSeries(events) {
  const s = (events || [])
    .filter((e) => e && e.kind === 'spend' && Number(e.deltaUsd) > 0 && !Number.isNaN(+new Date(e.at)))
    .map((e) => ({ t: +new Date(e.at), at: e.at, d: Number(e.deltaUsd), issueKey: e.issueKey || null, e }))
    .sort((a, b) => a.t - b.t);
  let c = 0;
  return s.map((e) => ({ ...e, c: (c += e.d) }));
}

// Clean round steps (1, 2, 5 x 10^n). The scale ceiling is a round step at least
// 12% above the highest value drawn, so the end point and its label never sit on
// the top edge and the budget line never coincides with the frame.
function niceScale(rawTop) {
  const raw = rawTop / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw) || raw;
  let top = Math.ceil((rawTop * 1.12) / step) * step;
  if (top < rawTop * 1.12) top += step;
  const ticks = [];
  const seen = new Set();
  for (let v = 0; v <= top * 1.0001; v += step) {
    const t = fmtUsd(Number(v.toPrecision(6)));
    if (!seen.has(t)) { seen.add(t); ticks.push({ v, t }); }
  }
  return { top, ticks };
}

// quietTotals: the page already prints the total and the budget, so the curve does not repeat them.
export default function BurnCurve({ events, budgetUsd, totalSpentUsd, height = 150, name, quietTotals = false, hideEnd = false }) {
  const box = useRef(null);
  const [w, setW] = useState(0);
  const [hot, setHot] = useState(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const pts = useMemo(() => spendSeries(events), [events]);
  const empty = pts.length < 2;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [empty]);

  if (empty) {
    return <p className="muted">Not enough spend events to draw a curve yet ({pts.length} recorded, at least 2 needed).</p>;
  }

  const n = pts.length;
  const budget = Number(budgetUsd) > 0 ? Number(budgetUsd) : 0;
  const cmax = pts[n - 1].c;
  const low = budget > 0 && cmax < budget * LOW;
  const drawBudget = budget > 0 && !low;
  const { top, ticks } = niceScale(Math.max(drawBudget ? budget : 0, cmax));

  const t0 = pts[0].t;
  const t1 = pts[n - 1].t;
  const right = Math.max(PAD.l + 10, w - PAD.r);
  const base = px(height - PAD.b);
  const X = (i) => PAD.l + (t1 > t0 ? (pts[i].t - t0) / (t1 - t0) : i / (n - 1)) * (right - PAD.l);
  const Y = (v) => PAD.t + (1 - v / top) * (base - PAD.t);

  let line = `M${X(0)} ${base}V${Y(pts[0].c)}`;
  for (let i = 1; i < n; i += 1) line += `H${X(i)}V${Y(pts[i].c)}`;
  const area = `${line}V${base}Z`;

  const cross = budget ? pts.findIndex((p) => p.c > budget + 1e-12) : -1;
  const over = cross >= 0;
  const yb = drawBudget ? px(Y(budget)) : null;
  const confirmed = confirmedUsd(events); // in the total, but not a request, so not a step on this curve
  const windowed = totalSpentUsd != null && cmax + confirmed < Number(totalSpentUsd) - 1e-6;

  // The budget line is labelled at its right end: under it once the curve is above, over it otherwise.
  const endY = Y(cmax);
  const endBelow = drawBudget && !over && endY - yb < 40;
  const label = `${name || 'Cumulative recorded spend'} rose to ${fmtUsd(cmax)} across ${n} spend events${budget ? `; budget ${fmtUsd(budget)}${over ? ', exceeded' : ', not exceeded'}` : ''}.`;

  const nearest = (clientX) => {
    const at = clientX - box.current.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < n; i += 1) if (Math.abs(X(i) - at) < Math.abs(X(best) - at)) best = i;
    setHot(best);
  };
  const onKey = (e) => {
    const cur = hot ?? n - 1;
    const next = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: n - 1 }[e.key];
    if (e.key === 'Escape') setHot(null);
    if (next == null) return;
    e.preventDefault();
    setHot(Math.max(0, Math.min(n - 1, next)));
  };
  const sel = hot != null && hot < n ? pts[hot] : null;
  const sameDay = day(t0) === day(t1);

  return (
    <figure className="bc">
      <div
        className="bc-plot"
        ref={box}
        style={{ height }}
        tabIndex={0}
        role="group"
        aria-label={`${label} Use the left and right arrow keys to read each request.`}
        onPointerMove={(e) => nearest(e.clientX)}
        onPointerDown={(e) => nearest(e.clientX)}
        onPointerLeave={() => setHot(null)}
        onFocus={(e) => { if (e.target.matches(':focus-visible')) setHot(n - 1); }}
        onBlur={() => setHot(null)}
        onKeyDown={onKey}
      >
        {w > 0 && (
          <svg width={w} height={height} aria-hidden="true">
            <defs>
              <linearGradient id={`a${id}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" style={{ stopColor: 'var(--run)' }} stopOpacity=".16" />
                <stop offset="1" style={{ stopColor: 'var(--run)' }} stopOpacity="0" />
              </linearGradient>
              <clipPath id={`o${id}`}><rect x="0" y="-10" width={w} height={yb != null ? yb + 10 : 0} /></clipPath>
              <clipPath id={`u${id}`}><rect x="0" y={yb != null ? yb : -10} width={w} height={height + 20} /></clipPath>
            </defs>

            {ticks.map(({ v, t }) => {
              const y = v === 0 ? base : px(Y(v));
              const hidden = yb != null && v !== 0 && Math.abs(y - yb) < 3;
              return (
                <g key={t}>
                  {!hidden && <line className={v === 0 ? 'bc-base' : 'bc-grid'} x1={PAD.l} x2={right} y1={y} y2={y} />}
                  <text className="bc-txt" x={PAD.l - 10} y={y + 4} textAnchor="end">{t}</text>
                </g>
              );
            })}

            <path className="bc-area" d={area} fill={`url(#a${id})`} />
            {yb != null && <line className="bc-budget" x1={PAD.l} x2={right} y1={yb} y2={yb} />}
            <path className="bc-line" d={line} pathLength="1" clipPath={over && yb != null ? `url(#u${id})` : undefined} />
            {over && yb != null && <path className="bc-line past" d={line} pathLength="1" clipPath={`url(#o${id})`} />}

            {yb != null && (
              <text className="bc-txt bc-halo" x={right} y={over ? yb + 18 : yb - 8} textAnchor="end">
                {quietTotals ? 'Total budget' : `Budget ${fmtUsd(budget)}`}
              </text>
            )}
            {over && yb != null && <circle className="bc-cross" cx={X(cross)} cy={yb} r="5" />}
            <circle className={`bc-end${over ? ' past' : ''}`} cx={X(n - 1)} cy={endY} r="5" />
            {!quietTotals && !hideEnd && (
              <text className="bc-txt strong bc-halo" x={X(n - 1) - (endBelow ? 12 : 0)} y={endBelow ? endY + 20 : endY - 11} textAnchor="end">{fmtUsd(cmax)}</text>
            )}

            {sel && (
              <g>
                <line className="bc-hair" x1={px(X(hot))} x2={px(X(hot))} y1={PAD.t - 8} y2={base} />
                <circle className="bc-at" cx={X(hot)} cy={Y(sel.c)} r="5" />
              </g>
            )}
          </svg>
        )}
        {sel && (
          <div
            className="bc-tip num"
            aria-live="polite"
            style={{ transform: `translate(${X(hot) > w / 2 ? Math.max(0, X(hot) - 192) : Math.min(w - 180, X(hot) + 12)}px, 0)` }}
          >
            <div><b>{fmtUsd(sel.c)}</b> so far</div>
            <div>+{fmtUsd(sel.d)} this request</div>
            <div>{tm(sel.at)}{sel.issueKey ? ` on ${sel.issueKey}` : ''}</div>
          </div>
        )}
      </div>
      <div className="bc-x num" style={{ paddingLeft: PAD.l }}>
        <span>{sameDay ? tm(t0) : `${day(t0)}, ${tm(t0)}`}</span>
        <span>{sameDay ? tm(t1) : `${day(t1)}, ${tm(t1)}`}</span>
      </div>
      {(over || low || windowed || confirmed > 0) && (
        <figcaption className="bc-notes num">
          {over && <span className="past">Crosses budget at {tm(pts[cross].at)}</span>}
          {low && <span>{quietTotals ? 'The total budget is above this range.' : `Budget ${fmtUsd(budget)} is above this range.`}</span>}
          {windowed && <span>Shows the {n} most recent recorded events; earlier spend ({fmtUsd(Number(totalSpentUsd) - cmax - confirmed)}) is not drawn.</span>}
          {confirmed > 0 && <span>{fmtUsd(confirmed)} confirmed by a person is not drawn.</span>}
        </figcaption>
      )}
    </figure>
  );
}
