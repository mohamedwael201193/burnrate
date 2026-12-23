import React from 'react';
import { fmtUsd as usd } from '../../../src/budget.js';
import { Glyph } from '../../shared/Glyphs.jsx';
import { IS_WEB } from './web.js';

// What just happened, shown as the thing it is: the agent's terminal, Jira's refusal, or the receipt.
// The words are the hook's and the validator's own; the receipt is the approval event on the ledger.
// dry: in Jira these are dry runs on the sample ticket, and the card says so.
export default function Answer({ x, dry }) {
  const last = x.log.at(-1);
  const receipt = x.approval && x.budget.verdict !== 'over' && (!last || last.at <= x.approval.at || x.status === 'Done');
  if (receipt) return <Receipt x={x} dry={dry} />;
  if (x.refusal && x.budget.verdict === 'over') {
    return (
      <div className="answer jira-no" role="alert" key={`r${x.refusals}`}>
        <p className="answer-h"><Glyph name="lock" size={20} /><b>{dry ? `${x.issueKey} may not move to Done` : `Jira: ${x.issueKey} did not move to Done`}</b></p>
        <p>{x.refusal.message}</p>
        <span className="stamp no">Refused</span>
      </div>
    );
  }
  const rows = x.log.slice(-3);
  return (
    <div className="answer tty" key={`t${x.log.length}`}>
      <p className="answer-h"><b>Claude Code</b><span>{IS_WEB ? 'scripted agent, real hook' : dry ? 'dry run of the hook rule' : 'from the ledger'}</span></p>
      {rows.length ? rows.map((e, i) => <Entry key={`${e.at}-${i}`} e={e} />) : <p className="say">{x.requests ? `${x.requests} requests so far, ${usd(x.budget.spentUsd)} on this ticket.` : 'Ready to start.'}</p>}
    </div>
  );
}

// The hook's message ends with instructions written for the agent. The page quotes it up to the decision, on the stage and in the session log.
const DECISION = 'This tool call is denied.';
const quote = (text) => (text.includes(DECISION) ? text.slice(0, text.indexOf(DECISION) + DECISION.length) : text);

export function Entry({ e }) {
  if (e.t === 'say') return <p className="say">{e.text}</p>;
  if (e.t === 'reserved') return <div className="call ran"><p className="call-h"><b>{e.tool}</b>({e.arg})</p><p className="res">{e.text}</p></div>;
  return (
    <div className={`call ${e.t}`}>
      <p className="call-h"><b>{e.tool}</b>({e.arg})</p>
      {e.t === 'denied' ? <p className="res">{quote(e.text)}</p> : <p className="res">{e.text}, <b>+{usd(e.costUsd)}</b></p>}
    </div>
  );
}

function Receipt({ x, dry }) {
  const a = x.approval;
  return (
    <div className="answer printer" key={a.at}>
      <i className="slot" aria-hidden="true" />
      <div className="paper-out">
        <div className="paper">
          <p className="paper-h">Increase approved{x.budget.hasSampleSpend && <> <span>SAMPLE</span></>}</p>
          <dl>
            <div><dt>Ticket</dt><dd>{x.issueKey}</dd></div>
            <div><dt>Approved by</dt><dd>{IS_WEB ? 'You, a person' : 'A person'}</dd></div>
            <div><dt>New limit</dt><dd>{usd(x.budget.budgetUsd)}</dd></div>
            <div><dt>Spent</dt><dd>{usd(x.budget.spentUsd)}</dd></div>
            <div className="sum"><dt>Increase</dt><dd>+{usd(a.amountUsd)}</dd></div>
          </dl>
          <p className="paper-f"><span className="stamp yes">{x.status === 'Done' && !dry ? 'Done' : 'Approved'}</span></p>
        </div>
      </div>
    </div>
  );
}
