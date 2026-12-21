import React from 'react';
import { Fuse, Ruler, SampleBadge, pctText, usd } from '../../shared/lib.jsx';

// The wall: a ruler and a stack of lanes with no vertical gap, so the gate posts form one continuous barrier.
// `after` (the dock on phones) goes directly beneath the focal lane.
export default function Wall({ rows, onOpen, after }) {
  return (
    <div className="wall">
      <div className="lane ruler-lane" aria-hidden="true"><span /><Ruler /><span /></div>
      <ul aria-label="Issues against their budget">
        {rows.map((x, i) => {
          const focal = i === 0;
          return (
            <React.Fragment key={x.issueKey}>
              <li className={`lane${focal ? ' focal' : ''}`} onClick={() => onOpen(x.issueKey)}>
                <span className="lane-label">
                  <button type="button" className="lane-key mono">{x.issueKey}</button>
                  <SampleBadge x={x} />
                  {x.title && <span className="lane-title">{x.title}</span>}
                </span>
                <span className="lane-field"><Fuse {...x} size={focal ? 'focal' : 'row'} i={i} /></span>
                <span className={`lane-value num ${x.verdict}`}>
                  <b>{pctText(x)}</b>
                  {focal && <span>{usd(x.spentUsd)}</span>}
                  {focal && <span className="muted">of {usd(x.budgetUsd)}</span>}
                </span>
              </li>
              {focal && after && <li className="lane-after">{after}</li>}
            </React.Fragment>
          );
        })}
      </ul>
    </div>
  );
}
