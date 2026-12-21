import React from 'react';

// Receipt that prints out of a slot after a person approved an increase.
// rows: [{ k, v }] taken from the resolver's answer; nothing here is computed or assumed.
const TEETH = 22;
// uneven tear, fixed so every receipt has the same shape: height of each point above the paper's end, in px
const BITE = [0, 5, 1, 7, 2, 4, 0, 6, 3, 8, 1, 5, 2];
const TORN = (() => {
  const pts = ['0 0', '100% 0', '100% calc(100% - 5px)'];
  for (let i = TEETH * 2 - 1; i >= 0; i -= 1) {
    const x = ((i / (TEETH * 2)) * 100).toFixed(2);
    pts.push(`${x}% calc(100% - ${BITE[i % BITE.length]}px)`);
  }
  return `polygon(${pts.join(', ')})`;
})();

export default function Slip({ title, rows, partial = false }) {
  return (
    <section className="slip" aria-label={title}>
      <div className="slip-slot" aria-hidden="true" />
      <div className="slip-clip">
        <div className="slip-paper" style={{ clipPath: TORN }}>
          <p className="slip-h">{title}</p>
          <dl>
            {rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}
          </dl>
          <span className="stamp">{partial ? 'Part approved' : 'Approved'}</span>
        </div>
      </div>
    </section>
  );
}
