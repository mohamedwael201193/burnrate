import React from 'react';
import { Num } from './motion.jsx';
import Meter, { Scale, costUnknown, pctText } from './Meter.jsx';

// The device face: always ink, the same in light and dark Jira.
export default function Display({ className = '', children, ...rest }) {
  return <section className={`display ${className}`.trim()} {...rest}>{children}</section>;
}

// The reading: how much ran, against what limit, and the ticks under it.
export function Reading({ x, usd }) {
  if (costUnknown(x) && !(x.reservedUsd > 0)) {
    return (
      <>
        <div className="dp-read">
          <p className="dp-big none">{x.budgetUsd > 0 ? 'No agent cost reported yet' : 'No budget set'}</p>
          {x.budgetUsd > 0 && <p className="dp-of">Limit <b>{usd(x.budgetUsd)}</b>. Spend is unknown, not zero.</p>}
        </div>
        <div className="dp-meter"><Meter {...x} size="lg" /><Scale budgetUsd={x.budgetUsd} /></div>
      </>
    );
  }
  return (
    <>
      <div className="dp-read">
        <p className={`dp-big ${x.verdict}`}><Num value={x.spentUsd} fmt={usd} /></p>
        <p className="dp-of num">{x.budgetUsd > 0 ? <>of <b>{usd(x.budgetUsd)}</b> budget, <b>{pctText(x)}</b></> : <>spent, <b>no budget set</b></>}</p>
      </div>
      <div className="dp-meter"><Meter {...x} size="lg" /><Scale budgetUsd={x.budgetUsd} /></div>
    </>
  );
}

// What is allowed right now. "Refused" on Done is only claimed when the validator has run here;
// the agent stop needs the hook on the developer's machine, so it says so.
// brief: only the two gates, for the panel while a decision is waiting. Money held is never left out.
export function Lamps({ x, usd, brief = false }) {
  const over = x.verdict === 'over';
  const none = x.verdict === 'unconfigured';
  const attached = x.doneGate === 'attached';
  return (
    <div className="lamps">
      <p className={`lamp ${over ? 'stop' : none ? '' : 'go'}`}><span>Next tool call</span><b>{over ? 'Hook denies it' : none ? 'Denied until a budget is set' : 'Allowed'}</b></p>
      <p className={`lamp ${!attached ? '' : over ? 'stop' : 'go'}`}><span>Move to Done</span><b>{!attached ? 'Gate not seen yet' : over ? 'Refused' : 'Open'}</b></p>
      {(!brief || x.reservedUsd > 0) && <p className={`lamp ${x.reservedUsd > 0 ? 'hold' : ''}`}><span>Held by the agent</span><b className="num">{usd(x.reservedUsd || 0)}</b></p>}
      {(!brief || x.reservedUsd > 0) && <p className={`lamp ${x.remainingUsd < 0 ? 'stop' : x.remainingUsd > 0 ? 'go' : ''}`}><span>Left to spend</span><b className="num">{usd(x.remainingUsd)}</b></p>}
    </div>
  );
}
