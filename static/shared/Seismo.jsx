import React, { useLayoutEffect, useRef, useState } from 'react';
import { fmtUsd } from '../../src/budget.js';
import { spendSeries } from './BurnCurve.jsx';

// One bar per recorded spend event, oldest to newest. Height is that request's cost, from zero.
// Even spacing by order: it does not imply a time scale.
const MAX = 120;
const STEP = 6;

// Which requests landed after their issue had crossed its budget. Only from what the ledger can support.
function pastSet(events, ledgers) {
  const past = new Set();
  for (const l of ledgers) {
    const own = spendSeries(events.filter((e) => e.issueKey === l.issueKey));
    if (own.length && Math.abs(own[own.length - 1].c - l.spentUsd) < 1e-6) { // the feed holds the whole history: add it up
      own.filter((p) => p.c > l.budgetUsd + 1e-12).forEach((p) => past.add(p.e));
    } else if (l.overBudgetAt) {
      const t = +new Date(l.overBudgetAt);
      own.filter((p) => p.t >= t).forEach((p) => past.add(p.e));
    }
  }
  return past;
}

const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function Seismo({ events, all = events, ledgers, height = 120 }) {
  const box = useRef(null);
  const [w, setW] = useState(0);
  const [hot, setHot] = useState(null);
  const pts = spendSeries(events);
  const few = pts.length < 2;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [few]);

  if (few) return <p className="muted">{pts.length === 1 ? 'One request recorded so far.' : 'No spend requests to show.'}</p>;

  const width = w || 600;
  const fit = Math.min(MAX, Math.max(2, Math.floor(width / STEP)));
  const shown = pts.slice(-fit);
  const past = pastSet(all, ledgers);
  const top = Math.max(...shown.map((p) => p.d));
  const base = height - 8.5;
  const step = Math.min(30, Math.max(STEP, Math.floor(width / shown.length)));
  const bw = Math.min(22, Math.max(3, step - (step > 12 ? 5 : 2)));
  const H = (d) => Math.max(2, (d / top) * (base - 22));
  const big = shown.reduce((m, p, i) => (p.d > shown[m].d ? i : m), 0);
  const labelLeft = big * step > width / 2;
  const marks = events
    .filter((e) => e.kind !== 'spend' && +new Date(e.at) >= shown[0].t)
    .map((e) => shown.filter((p) => p.t <= +new Date(e.at)).length * step - 1.5);
  const at = Math.min(hot ?? big, shown.length - 1);
  const sel = shown[at];

  const onKey = (ev) => {
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: shown.length - 1 }[ev.key];
    if (next == null) return;
    ev.preventDefault();
    setHot(Math.max(0, Math.min(shown.length - 1, next)));
  };
  const point = (ev) => {
    const i = Math.floor((ev.clientX - box.current.getBoundingClientRect().left) / step);
    setHot(Math.max(0, Math.min(shown.length - 1, i)));
  };

  return (
    <figure className="sz">
      <div
        className="sz-plot"
        ref={box}
        tabIndex={0}
        role="group"
        aria-label={`${shown.length} requests, one bar each. Use the left and right arrow keys to read them.`}
        onKeyDown={onKey}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setHot(null)}
      >
        {w > 0 && (
          <svg width={w} height={height} aria-hidden="true">
            <line className="sz-base" x1="0" x2={w} y1={base} y2={base} />
            {shown.map((p, i) => (
              <rect key={`${p.at}-${i}`} className={`sz-bar${past.has(p.e) ? ' past' : ''}${hot === i ? ' hot' : ''}`} x={i * step} y={base - H(p.d)} width={bw} height={H(p.d)} rx={Math.min(3, bw / 3)} style={{ animationDelay: `${Math.min(i * 14, 500)}ms` }} />
            ))}
            {marks.map((x, i) => <line key={i} className="sz-mark" x1={Math.round(x) + 0.5} x2={Math.round(x) + 0.5} y1={base} y2={base + 7} />)}
            <text className="sz-label" x={labelLeft ? big * step + bw : big * step} y={base - H(shown[big].d) - 6} textAnchor={labelLeft ? 'end' : 'start'}>
              {fmtUsd(shown[big].d)}{shown[big].issueKey ? ` ${shown[big].issueKey}` : ''}
            </text>
          </svg>
        )}
      </div>
      <figcaption className="sz-cap num">
        <span aria-live="polite">
          {hot == null ? <span className="key">One bar per request, in order</span> : [fmtUsd(sel.d), sel.e.deltaTokens ? `${sel.e.deltaTokens.toLocaleString('en-US')} tokens` : null, sel.e.model, sel.issueKey, clock(sel.t)].filter(Boolean).join(' · ')}
        </span>
        {shown.some((p) => past.has(p.e)) && <span className="key past">Landed past the limit</span>}
        {pts.length > shown.length && <span>Latest {shown.length} of {pts.length}</span>}
      </figcaption>
    </figure>
  );
}
