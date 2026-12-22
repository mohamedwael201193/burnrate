import React, { useRef } from 'react';
import { fmtUsd } from '../../src/budget.js';

// The money control, built as a physical thing (anatomy skill: the object is the explanation):
// a coin slot you type into, a ruler under it, stepper keys on the right, preset coins below,
// and a live preview line + mini fuse meter so the consequence is visible BEFORE the click.
// Pointer-answering glow (hairline skill): the ember light follows the hand across the slot.
// No library: CSS springs + one pointer handler. Forge Custom UI is a plain iframe, so this
// ships as-is; nothing here needs egress, a CDN font, or a UI-kit component.
export default function MoneyField({
  value, onChange, onSubmit, disabled, ariaLabel, placeholder,
  presets = [], preview = null, meter = null, autoFocus = false, compact = false,
}) {
  const ref = useRef(null);
  const num = Number(value);
  const valid = String(value).trim() !== '' && Number.isFinite(num) && num >= 0;

  const glow = (e) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
  };

  const step = (dir) => {
    const cur = valid ? num : 0;
    const inc = cur < 1 ? 0.1 : cur < 10 ? 0.5 : 5;
    const next = Math.max(0, Math.round((cur + dir * inc) * 100) / 100);
    onChange(String(next));
  };

  return (
    <div className={`mf${compact ? ' mf-compact' : ''}`} ref={ref} onPointerMove={glow}>
      <div className={`mf-slot${valid && num > 0 ? ' mf-live' : ''}`}>
        <span className="mf-coin" aria-hidden="true">$</span>
        <input
          autoFocus={autoFocus}
          inputMode="decimal"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onSubmit) onSubmit();
            if (e.key === 'ArrowUp') { e.preventDefault(); step(1); }
            if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
          }}
        />
        <span className="mf-keys">
          <button type="button" tabIndex={-1} disabled={disabled} aria-label="Increase amount" onClick={() => step(1)}>+</button>
          <button type="button" tabIndex={-1} disabled={disabled} aria-label="Decrease amount" onClick={() => step(-1)}>−</button>
        </span>
        <i className="mf-ruler" aria-hidden="true" />
      </div>
      {presets.length > 0 && (
        <div className="mf-presets" role="group" aria-label="Quick amounts">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              className={`mf-chip${valid && num === p ? ' on' : ''}`}
              disabled={disabled}
              aria-pressed={valid && num === p}
              onClick={() => onChange(String(p))}
            >
              {fmtUsd(p)}
            </button>
          ))}
        </div>
      )}
      {meter != null && (
        <div className="mf-meter" aria-hidden="true">
          <span className={meter > 1 ? 'past' : ''} style={{ width: `${Math.min(1, Math.max(0, meter)) * 100}%` }} />
          <i />
        </div>
      )}
      {preview && <p className="mf-preview" role="status">{preview}</p>}
    </div>
  );
}
