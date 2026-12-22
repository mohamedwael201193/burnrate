import React from 'react';
import { fmtUsd as usd } from '../../../src/budget.js';
import { pctText } from '../../shared/Meter.jsx';

// The stage: the product's meter, drawn as a road. One tick is a slice of money. The cab is the agent, its nose is
// what has been spent, the white post is the limit, and the gate is the hook. Every position is read from the ledger.
const FLOOR_USD = 3.4;
export const scaleFor = (b) => Math.max(FLOOR_USD, (b.budgetUsd || 0) * 1.12, (b.spentUsd || 0) * 1.12);

export default function Road({ x, parked, driving, shut, hit, call }) {
  const b = x.budget;
  const max = scaleFor(b);
  const at = (v) => Math.min(1, Math.max(0, v / max));
  const limited = b.budgetUsd > 0;
  const cab = parked ? 0 : at(b.spentUsd);
  const red = b.verdict === 'over';
  const gate = Math.max(b.budgetUsd || 0, b.spentUsd);
  const label = `${x.issueKey}: ${usd(b.spentUsd)} spent, limit ${limited || b.budgetSet ? usd(b.budgetUsd) : 'not set'}. ${driving ? 'The agent is asking for its next tool call.' : `The gate is ${shut ? 'closed: the next tool call is denied' : 'open'}.`}`;
  return (
    <section className={`road${red ? ' red' : ''}${shut ? ' shut' : ''}${at(gate) < 0.45 ? ' early' : ''}${at(b.spentUsd) < 0.5 ? ' low' : ''}${b.spentUsd > 0 ? '' : ' zero'}`} style={{ '--spent': cab, '--limit-at': at(b.budgetUsd || 0), '--gate': at(gate) }}>
      <div className="road-read">
        <p className="road-usd">{usd(b.spentUsd)}</p>
        <p className="road-of">{limited || b.budgetSet ? <>spent of a <b>{usd(b.budgetUsd)}</b> limit<br />{x.issueKey}, <b>{pctText(b)}</b></> : <>spent on {x.issueKey}<br /><b>no limit set</b></>}</p>
      </div>
      <div className="lane" role="img" aria-label={label}>
        <i className="tk tk-off" /><i className="tk tk-on" /><i className="tk tk-past" />
        {limited && <span className="limit"><b>Limit {usd(b.budgetUsd)}</b></span>}
        <span className="gate" key={`g${hit}`} data-hit={hit ? 1 : 0}><i className="gate-bar" />{!driving && <b>{shut ? 'Closed' : 'Open'}</b>}</span>
        <span className="cab-at">
          <span className="cab-hit" key={hit} data-hit={hit ? 1 : 0}>
            {call && <span className="call-tag"><code>{call.tool}</code> <span>{call.arg}</span>{call.denied && <em>Denied</em>}</span>}
            <Cab />
          </span>
        </span>
      </div>
    </section>
  );
}

function Wheel({ cx }) {
  return (
    <g className="wheel" style={{ transformOrigin: `${cx}px 84px` }}>
      <circle cx={cx} cy="84" r="16" fill="#08090B" /><circle cx={cx} cy="84" r="8.5" fill="#D5D8DF" />
      <path d={`M${cx - 8} 84h16M${cx} 76v16`} stroke="#5E616B" strokeWidth="2.5" />
    </g>
  );
}
function Cab() {
  return (
    <svg className="cab" viewBox="0 0 224 102" aria-hidden="true">
      <path d="M212 62 250 50v32l-38-8z" fill="#FFF3C4" opacity=".28" />
      <rect x="82" y="3" width="42" height="18" rx="5" fill="#FFFFFF" /><text x="103" y="17" textAnchor="middle" fontFamily="Archivo, Arial, sans-serif" fontWeight="800" fontSize="14" fill="#14161B">AI</text>
      <path d="M8 80V58c0-7 5-11 12-12l27-4 18-17c4-4 9-5 14-5h50c7 0 12 2 17 7l18 17 36 6c10 2 15 7 16 15l1 15c0 3-2 5-5 5H13c-3 0-5-2-5-5z" fill="#FFCB1F" />
      <path d="M8 72h209l1 8c0 3-2 5-5 5H13c-3 0-5-2-5-5z" fill="#D9A400" />
      <path d="m60 43 13-12c2-2 5-3 8-3h17v15zM106 28h21c5 0 8 1 11 4l12 11h-44z" fill="#20303F" />
      <path d="m66 43 13-12c1-1 3-2 5-2l-11 14zM114 43l8-15h6l-8 15z" fill="#FFFFFF" opacity=".28" />
      <path d="M102 44v28M58 45v27" stroke="#B98A00" strokeWidth="1.5" />
      {Array.from({ length: 20 }, (_, i) => <rect key={i} x={22 + i * 8} y={i % 2 ? 57 : 51} width="8" height="6" fill="#14161B" />)}
      <rect x="203" y="54" width="12" height="9" rx="3.5" fill="#FFFFFF" /><rect x="8" y="54" width="7" height="10" rx="2.5" fill="#E5483C" />
      <Wheel cx={52} /><Wheel cx={172} />
    </svg>
  );
}
