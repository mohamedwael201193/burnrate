import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmtUsd } from '../../src/budget.js';

// Signature hairline figure: cumulative recorded spend (step-after, spend is discrete) against a horizontal budget line.
// Data: events with kind === 'spend' and deltaUsd > 0 (the field budget.js writes per api_request), sorted by `at`,
// cumulated in order. Nothing is estimated or interpolated. Fewer than 2 spend events -> honest message, no curve.
// Points are computed in pixel space from the measured width (ResizeObserver), so every stroke is a true 1px line.
const PAD = { l: 58, r: 10, t: 10, b: 10 };
const px = (v) => Math.round(v) + 0.5; // pixel-centred => crisp 1px strokes
const tm = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '—' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };

export function spendSeries(events) {
  const s = (events || []).filter((e) => e && e.kind === 'spend' && Number(e.deltaUsd) > 0 && !Number.isNaN(+new Date(e.at)))
    .map((e) => ({ t: +new Date(e.at), at: e.at, d: Number(e.deltaUsd) }))
    .sort((a, b) => a.t - b.t);
  let c = 0;
  return s.map((e) => ({ ...e, c: (c += e.d) }));
}

export default function BurnCurve({ events, budgetUsd, totalSpentUsd, height = 150, name }) {
  const box = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const pts = useMemo(() => spendSeries(events), [events]);
  const cid = useRef(`bc${Math.random().toString(36).slice(2, 8)}`).current;

  if (pts.length < 2) {
    return <div className="callout bc-empty">Not enough spend events to draw a curve yet ({pts.length} recorded, at least 2 needed).</div>;
  }
  const budget = Number(budgetUsd) > 0 ? Number(budgetUsd) : 0;
  const cmax = pts[pts.length - 1].c;
  const ymax = Math.max(budget, cmax) * 1.1;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const innerW = Math.max(10, w - PAD.l - PAD.r), innerH = height - PAD.t - PAD.b;
  const X = (p, i) => px(PAD.l + (t1 > t0 ? (p.t - t0) / (t1 - t0) : i / (pts.length - 1)) * innerW);
  const Y = (v) => px(PAD.t + (1 - v / ymax) * innerH);
  const y0 = Y(0), yb = budget ? Y(budget) : null;
  let d = `M${X(pts[0], 0)} ${y0}V${Y(pts[0].c)}`;
  pts.slice(1).forEach((p, i) => { d += `H${X(p, i + 1)}V${Y(p.c)}`; });
  const crossI = budget ? pts.findIndex((p) => p.c > budget + 1e-12) : -1;
  const ticks = [{ v: 0, y: y0 }];
  if (yb != null) ticks.push({ v: budget, y: yb });
  const topY = Y(cmax);
  if (!ticks.some((k) => Math.abs(k.y - topY) < 16)) ticks.push({ v: cmax, y: topY });
  const windowed = totalSpentUsd != null && cmax < Number(totalSpentUsd) - 1e-6;
  const label = `${name || 'Cumulative recorded spend'} rose to ${fmtUsd(cmax)} across ${pts.length} spend events${budget ? `; budget ${fmtUsd(budget)}${cmax > budget ? ', exceeded' : ', not exceeded'}` : ''}.`;

  return (
    <figure className="bc" ref={box}>
      <div className="bc-legend">
        <span><i className="sw line" />Cumulative spend</span>
        {budget > 0 && <span><i className="sw bud" />Budget {fmtUsd(budget)}</span>}
        {crossI >= 0 && <span className="over"><i className="sw dot" />Crosses budget at {tm(pts[crossI].at)}</span>}
      </div>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={label} className="bc-svg">
          <defs><clipPath id={cid}><rect x="0" y="0" width={w} height={yb != null ? yb : 0} /></clipPath></defs>
          {ticks.map((k) => (
            <g key={k.y}>
              <line x1={PAD.l - 4} x2={PAD.l} y1={k.y} y2={k.y} className="bc-tick" />
              <text x={PAD.l - 8} y={k.y + 4} textAnchor="end" className="bc-txt">{fmtUsd(k.v)}</text>
            </g>
          ))}
          <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={y0} className="bc-axis" />
          <line x1={PAD.l} x2={w - PAD.r} y1={y0} y2={y0} className="bc-axis" />
          {yb != null && <line x1={PAD.l} x2={w - PAD.r} y1={yb} y2={yb} className="bc-budget" />}
          <path d={d} pathLength="1" className="bc-line" fill="none" />
          {crossI >= 0 && <path d={d} pathLength="1" className="bc-line bc-over" fill="none" clipPath={`url(#${cid})`} />}
          {crossI >= 0 && <circle cx={X(pts[crossI], crossI)} cy={yb} r="3.5" className="bc-dot" />}
        </svg>
      )}
      <div className="bc-axisx" style={{ paddingLeft: PAD.l, paddingRight: PAD.r }}><span className="num">{tm(pts[0].at)}</span><span className="muted">time of recorded spend events</span><span className="num">{tm(pts[pts.length - 1].at)}</span></div>
      {windowed && <p className="note">Shows the {pts.length} most recent recorded events; earlier spend ({fmtUsd(Number(totalSpentUsd) - cmax)}) is not drawn.</p>}
    </figure>
  );
}
