import React from 'react';
import { router } from '@forge/bridge';
import { fmtUsd } from '../../src/budget.js';

// Words for burnrateStatus (src/property.js), shared by the gadget and the macro.
export const STATE = {
  ready: 'Ready for Done', 'over-budget': 'Over budget', 'over-project-cap': 'Project over cap', unreported: 'Cost not reported',
  held: 'Cost on hold', 'no-ticket': 'Cost without a ticket', 'no-receipt': 'No receipt', 'record-altered': 'Record altered', 'cannot-check': 'Could not check',
};
export const State = ({ of }) => <span className={`sf-state ${of === 'ready' ? 'ready' : 'blocked'}`}>{STATE[of] || of}</span>;
export const IssueLink = ({ issueKey }) => (
  <a className="mono" href={`/browse/${issueKey}`} onClick={(e) => { e.preventDefault(); router.open(`/browse/${issueKey}`); }}>{issueKey}</a>
);
export const time = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};
export const Sample = () => <span className="tag sample">Sample</span>;
export const budgetText = (x) => (x.budgetSet ? `${fmtUsd(x.spentUsd)} of ${fmtUsd(x.budgetUsd)}` : `${fmtUsd(x.spentUsd)}, no budget`);
export const More = ({ shown, total }) => (total > shown ? <p className="muted">{total - shown} more not shown here.</p> : null);
