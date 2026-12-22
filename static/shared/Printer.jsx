import React, { useEffect, useRef, useState } from 'react';
import { Glyph } from './Glyphs.jsx';
import { prefersReduced } from './motion.jsx';

// The printer. It has one job: when a person approves, it prints what they approved.
// rows: [{ k, v }] from the resolver's answer; nothing on the paper is computed or assumed here.
const FEED_MS = 1900;

// Bars drawn from the receipt's own text, so two different approvals never carry the same strip.
function Bars({ seed }) {
  const bars = [];
  let x = 0;
  for (let i = 0; x < 260; i += 1) {
    const n = seed.charCodeAt(i % seed.length) + i * 7;
    const w = 1 + (n & 3);
    bars.push(<rect key={i} x={x} width={w} height="38" />);
    x += w + 1 + ((n >> 2) & 1) * 2;
  }
  return <svg className="pr-bars" viewBox={`0 0 ${x} 38`} preserveAspectRatio="none" aria-hidden="true">{bars}</svg>;
}

export default function Printer({ title = 'Increase approved', sub, rows, total, partial = false, seed, copyText, onDismiss }) {
  const [run, setRun] = useState(0);
  const [feeding, setFeeding] = useState(() => !prefersReduced());
  const [torn, setTorn] = useState(false);
  const [copied, setCopied] = useState(null);
  const timer = useRef(0);

  useEffect(() => {
    if (prefersReduced()) { setFeeding(false); return undefined; }
    setFeeding(true);
    timer.current = setTimeout(() => setFeeding(false), FEED_MS);
    return () => clearTimeout(timer.current);
  }, [run]);

  const tear = () => {
    setTorn(true);
    setTimeout(() => onDismiss?.(), prefersReduced() ? 0 : 460);
  };
  const copy = async () => {
    const lines = [`Burnrate+ ${title}`, ...rows.map((r) => `${r.k}: ${r.v}`), ...(total ? [`${total.k}: ${total.v}`] : [])];
    setCopied((await copyText(lines.join('\n'))) ? 'Copied' : 'Copy blocked');
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <section className="pr" data-feeding={feeding ? 1 : 0} data-torn={torn ? 1 : 0} aria-label={title}>
      <div className="pr-body">
        <p className="pr-head"><span>Burnrate+</span><i className="pr-led" aria-hidden="true" /></p>
        <p className="pr-win" role="status"><span>{feeding ? 'Printing' : partial ? 'Part approved' : 'Approved'}</span>{total && <b>{total.v}</b>}</p>
        <i className="pr-slot" aria-hidden="true" />
      </div>
      <div className="pr-out">
        <div className="pr-drop" key={run}>
          <div className="pr-paper">
            <p className="pr-h">{title}</p>
            {sub && <p className="pr-sub">{sub}</p>}
            <div className="pr-rule" />
            <dl>{rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}</dl>
            {total && <><div className="pr-rule" /><p className="pr-total"><span>{total.k}</span><span>{total.v}</span></p></>}
            <span className="pr-stamp">{partial ? 'Part approved' : 'Approved'}</span>
            <Bars seed={seed || title} />
          </div>
        </div>
      </div>
      <div className="pr-foot">
        {onDismiss && <button type="button" className="btn small" onClick={tear}>Tear off</button>}
        <button type="button" className="btn small" disabled={feeding} onClick={() => setRun((n) => n + 1)}>Print again</button>
        {copyText && <button type="button" className="btn small" onClick={copy}><Glyph name={copied === 'Copied' ? 'check' : 'copy'} size={16} />{copied || 'Copy'}</button>}
      </div>
    </section>
  );
}
