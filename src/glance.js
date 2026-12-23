// The status badge in the issue's right-hand column (jira:issueContext). It answers one question without a click: would Done
// be refused here, and why. Same rule as the validator (src/done.js). It writes nothing but
// the issue's first JQL copy (ensureProperty), which the workflow condition needs.
import { fmtUsd, isBudgetSet } from './budget.js';
import { doneStatus, receiptWaived, doneRulesOf } from './done.js';

const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const badge = (label, type) => ({ status: { type: 'lozenge', value: { label, type } } });
const REFUSED = {
  UNDER_REPORTED: 'Under-reported', OVER_BUDGET: 'Over budget', PROJECT_CAP: 'Project over cap', RECORD_ALTERED: 'Record altered',
  PROVIDER_PENDING: 'Waiting for provider', CANNOT_CHECK: 'Cannot check',
};

// Jira names the issue, not the viewer's browser, and shows this only to people who can open it.
export async function glanceOf(payload, deps) {
  const issueKey = payload?.extension?.issue?.key;
  if (typeof issueKey !== 'string' || !KEY.test(issueKey)) return badge('No issue', 'default');
  try {
    const l = await deps.load(issueKey);
    await deps.ensureProperty?.(l);
    const done = await doneStatus(l, deps);
    if (done.code) return badge(REFUSED[done.code] || 'Needs a person', done.code === 'PROVIDER_PENDING' ? 'inprogress' : 'removed');
    if (receiptWaived(l, await doneRulesOf(deps))) return badge('No AI work', 'default');
    return badge(isBudgetSet(l) ? `${fmtUsd(l.spentUsd)} of ${fmtUsd(l.budgetUsd)}` : `${fmtUsd(l.spentUsd)} confirmed`, 'success');
  } catch { return badge('Cannot check', 'removed'); }
}
