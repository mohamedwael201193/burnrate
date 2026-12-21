import React from 'react';
import { Glyph } from './Glyphs.jsx';

// Receipt that prints out of a slot after a human approved an increase.
// rows: [{ k, v }] taken from the resolver's answer; nothing here is computed or assumed.

const TEETH = 24;

// Straight sides, zigzag bottom edge.
const TORN = (() => {
  const pts = ['0 0', '100% 0', '100% calc(100% - 8px)'];
  for (let i = TEETH * 2 - 1; i >= 0; i -= 1) {
    const x = ((i / (TEETH * 2)) * 100).toFixed(2);
    pts.push(i % 2 ? `${x}% 100%` : `${x}% calc(100% - 8px)`);
  }
  return `polygon(${pts.join(', ')})`;
})();

export default function Slip({ title, rows }) {
  return (
    <section className="slip" aria-label={title}>
      <div className="slip-slot" aria-hidden="true" />
      <div className="slip-clip">
        <div className="slip-paper" style={{ clipPath: TORN }}>
          <div className="slip-h"><Glyph name="check" size={16} draw />{title}</div>
          <dl>
            {rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}
          </dl>
        </div>
      </div>
    </section>
  );
}
