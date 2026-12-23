import React from 'react';
import { heldPhrase, waitsFor } from '../../src/budget.js';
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
        <p className={`dp-big ${x.verdict}`}>{usd(x.spentUsd)}</p>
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
  // The Done rule refuses for more than the budget: unconfirmed work, or a passed project cap on an issue an agent touched.
  const waiting = waitsFor(x) !== null;
  const capped = x.projectOverCap === true && (x.spentUsd > 0 || x.heldUsd > 0);
  const wait = waitsFor(x);
  const done = !attached ? 'Not checked yet' : over || capped || wait === 'gap' ? 'Refused' : wait === 'provider' ? 'Waits for the provider' : waiting ? 'Needs confirmation' : 'Open';
  return (
    <>
    <div className="lamps">
      <p className={`lamp ${over ? 'stop' : none ? '' : 'go'}`}><span>Next tool call</span><b>{over ? 'Denied by the hook' : none ? 'Denied until a budget is set' : 'Allowed'}</b></p>
      <p className={`lamp ${!attached ? '' : over || capped || waiting ? 'stop' : 'go'}`}><span>Move to Done</span><b>{done}</b></p>
      {(!brief || x.reservedUsd > 0) && <p className={`lamp ${x.reservedUsd > 0 ? 'hold' : ''}`}><span>Held by the agent</span><b className="num">{usd(x.reservedUsd || 0)}</b></p>}
      {(!brief || x.reservedUsd > 0) && <p className={`lamp ${x.remainingUsd < 0 ? 'stop' : x.remainingUsd > 0 ? 'go' : ''}`}><span>Left to spend</span><b className="num">{usd(x.remainingUsd)}</b></p>}
    </div>
    {x.gapUsd > 0 && <p className="held-line num"><b>{usd(x.gapUsd)} was billed and never reported.</b> The provider’s receipt says {usd(x.verified.usd)}{x.verified.sample ? ' (SAMPLE)' : ''}.</p>}
    {x.heldUsd > 0 && <p className="held-line num">{usd(x.heldUsd)} held: reported {heldPhrase(x)}</p>}
    </>
  );
}
