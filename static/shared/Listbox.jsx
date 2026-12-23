import React, { useEffect, useId, useRef, useState } from 'react';
import { Glyph } from './Glyphs.jsx';

// The one way to pick from a list. A button and a listbox: arrows, Home, End, a typed letter, Enter, Escape, Tab.
// options: [{ value, label, hint? }]. `label` names the control for a screen reader.
export default function Listbox({ value, options, onChange, label, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [up, setUp] = useState(false);
  const root = useRef(null);
  const typed = useRef({ text: '', t: 0 });
  const id = useId();
  const current = options.findIndex((o) => o.value === value);

  const show = () => {
    if (disabled || !options.length) return;
    const r = root.current.getBoundingClientRect();
    const need = Math.min(320, options.length * 42 + 20);
    setUp(window.innerHeight - r.bottom < need && r.top > need);
    setAt(Math.max(0, current));
    setOpen(true);
  };
  const pick = (i) => {
    setOpen(false);
    const o = options[i];
    if (o && o.value !== value) onChange(o.value);
  };

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  useEffect(() => { if (open) document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [open, at]);

  const onKey = (e) => {
    const last = options.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
      return;
    }
    if (e.key === 'Tab') { setOpen(false); return; }
    const to = { ArrowDown: Math.min(last, at + 1), ArrowUp: Math.max(0, at - 1), Home: 0, End: last }[e.key];
    if (to !== undefined) { e.preventDefault(); setAt(to); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(at); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = typed.current;
      k.text = e.timeStamp - k.t < 700 ? k.text + e.key.toLowerCase() : e.key.toLowerCase();
      k.t = e.timeStamp;
      const hit = options.findIndex((o) => String(o.label).toLowerCase().startsWith(k.text));
      if (hit >= 0) setAt(hit);
    }
  };

  const chosen = options[current];
  return (
    <div className="lb" ref={root}>
      <button
        type="button" className="lb-btn" role="combobox" aria-haspopup="listbox" aria-label={`${label}: ${chosen?.label ?? 'choose'}`}
        aria-expanded={open} aria-controls={`${id}-l`} aria-activedescendant={open ? `${id}-${at}` : undefined}
        disabled={disabled} onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKey} onBlur={() => setOpen(false)}
      >
        <span>{chosen?.label ?? 'Choose'}</span><Glyph name="chevron" size={16} />
      </button>
      {open && (
        // Pressing a row must not take focus from the button, or the blur would close the list first.
        <ul className={`lb-list${up ? ' up' : ''}`} role="listbox" id={`${id}-l`} aria-label={label} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value === value} className={i === at ? 'on' : ''} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(i)}>
              <span>{o.label}</span>{o.hint && <small>{o.hint}</small>}{o.value === value && <Glyph name="check" size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
