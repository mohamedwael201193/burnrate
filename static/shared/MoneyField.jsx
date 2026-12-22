import React from 'react';
import { fmtUsd } from '../../src/budget.js';
import Meter from './Meter.jsx';

// The money control: the device's own readout with a step key on each side, preset keys under it,
// and the consequence of the number printed before anything is pressed.
// `spentUsd`: when given, a small meter shows where today's spend would stand against the typed limit.
export default function MoneyField({
  value, onChange, onSubmit, disabled, ariaLabel, placeholder, presets = [], preview = null, spentUsd = null, autoFocus = false,
}) {
  const num = Number(value);
  const valid = String(value).trim() !== '' && Number.isFinite(num) && num >= 0;
  const step = (dir) => {
    const cur = valid ? num : 0;
    const inc = cur < 1 ? 0.1 : cur < 10 ? 0.5 : 5;
    onChange(String(Math.max(0, Math.round((cur + dir * inc) * 100) / 100)));
  };
  return (
    <div className="mf">
      <div className="mf-win">
        <span aria-hidden="true">$</span>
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
        <button type="button" disabled={disabled} aria-label="Decrease amount" onClick={() => step(-1)}>−</button>
        <button type="button" disabled={disabled} aria-label="Increase amount" onClick={() => step(1)}>+</button>
      </div>
      {presets.length > 0 && (
        <div className="mf-pre" role="group" aria-label="Quick amounts">
          {presets.map((p) => (
            <button key={p} type="button" disabled={disabled} aria-pressed={valid && num === p} onClick={() => onChange(String(p))}>{fmtUsd(p)}</button>
          ))}
        </div>
      )}
      {spentUsd != null && valid && num > 0 && <Meter budgetUsd={num} spentUsd={spentUsd} verdict={spentUsd >= num ? 'over' : 'within'} size="sm" />}
      {preview && <p className="mf-say" role="status">{preview}</p>}
    </div>
  );
}
