import React, { useEffect, useRef, useState } from 'react';
import { Glyph } from '../../shared/lib.jsx';

// Parts every view is made of. One heading, one row of tabs, one drawer, so the views read as one product.

// The top of a view: what this is, one sentence, and at most one main action on the right.
export function Head({ title, children, action }) {
  return (
    <header className="head">
      <div><h1>{title}</h1>{children && <p>{children}</p>}</div>
      {action && <div className="head-act">{action}</div>}
    </header>
  );
}

// A row of pills. kind="tabs" swaps the panel below it; kind="filter" narrows a list.
// items: [{ id, label, count? }]
export function Pills({ items, value, onChange, label, kind = 'tabs' }) {
  const tabs = kind === 'tabs';
  const onKey = (e) => {
    if (!tabs) return;
    const i = items.findIndex((x) => x.id === value);
    const to = { ArrowRight: (i + 1) % items.length, ArrowLeft: (i - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onChange(items[to].id);
    e.currentTarget.children[to]?.focus();
  };
  return (
    <div className={`pills ${kind}`} role={tabs ? 'tablist' : 'group'} aria-label={label} onKeyDown={onKey}>
      {items.map((x) => (
        <button
          key={x.id} type="button" className="pill" onClick={() => onChange(x.id)}
          {...(tabs ? { role: 'tab', 'aria-selected': x.id === value, tabIndex: x.id === value ? 0 : -1 } : { 'aria-pressed': x.id === value })}
        >
          {x.label}{x.count != null && <span className="num">{x.count}</span>}
        </button>
      ))}
    </div>
  );
}

// Slides over the view from the right. Focus goes in, Escape and the ground close it, focus goes back.
export function Drawer({ title, onClose, children, head }) {
  const box = useRef(null);
  const [closing, setClosing] = useState(false);
  const close = useRef(null);
  close.current = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(onClose, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };
  useEffect(() => {
    const back = document.activeElement;
    box.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab') return;
      const all = [...box.current.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), summary, [tabindex="0"]')].filter((x) => x.offsetParent);
      const [first, last] = [all[0], all.at(-1)];
      if (!first) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    const kept = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.documentElement.style.overflow = kept; back?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div className={`drawer${closing ? ' closing' : ''}`}>
      <div className="drawer-ground" onClick={() => close.current()} />
      <section className="drawer-box" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1}>
        <header className="drawer-head"><div>{head || <h2>{title}</h2>}</div><button type="button" className="icon-btn" aria-label="Close" onClick={() => close.current()}><Glyph name="close" /></button></header>
        <div className="drawer-body">{children}</div>
      </section>
    </div>
  );
}

// A number that matters, its name, and where it comes from.
export function Metric({ label, value, note, tone, onClick }) {
  const inner = <><span className="metric-l">{label}</span><b className={`metric-v num${tone ? ` ${tone}` : ''}`}>{value}</b><span className="metric-n">{note}</span></>;
  return onClick ? <button type="button" className="metric" onClick={onClick}>{inner}</button> : <div className="metric">{inner}</div>;
}
