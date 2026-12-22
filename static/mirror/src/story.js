import { fmtUsd as usd } from '../../../src/budget.js';

// The headline, one sentence and the key to press next. Always read from the ticket's real state, so any order of
// clicks still gets a true sentence. `key` names the lit key on the stage: agent, done, approve, dashboard or restart.
export function nextStep(x, { run, move, approve, confirm, dashboard, restart }) {
  const b = x.budget;
  const k = x.issueKey;
  const spent = usd(b.spentUsd);
  const limit = usd(b.budgetUsd);
  const agent = (label = 'Run next tool') => ({ key: 'agent', label, fn: run });
  const done = { key: 'done', label: 'Move to Done', fn: () => move('Done') };
  const yes = { key: 'approve', label: x.request ? `Approve +${usd(x.request.amountUsd)}` : 'Approve', fn: approve };
  // Approving first is allowed, in Jira too. It only means the visitor has not seen the stop or the refusal.
  const skipped = x.approvedUsd > 0 && !b.lastStop && !x.refusals;
  const held = b.heldUsd > 0 ? usd(b.heldUsd) : null; // reported beyond what a reservation covered

  if (x.status === 'Done') {
    if (skipped) return { h: 'Ticket closed.', p: `${k} is Done at ${spent} of ${limit}, and nothing was stopped, because you approved first. Go back and see the stop.`, key: 'restart', label: 'Start over', fn: restart };
    return {
      h: 'Ticket closed.',
      p: x.approvedUsd > 0 ? `${k} is Done at ${spent} of ${limit}. A person approved the last ${usd(x.approvedUsd)}, and the receipt stays on the ticket.` : `${k} is Done at ${spent} of ${limit}. It never passed the limit a person set.`,
      key: 'dashboard', label: 'See the dashboard', fn: dashboard,
    };
  }
  if (b.verdict === 'unconfigured') {
    return b.lastStop && x.request
      ? { h: 'No budget, no spend.', p: `Nobody has set a limit on ${k}, so the agent was stopped. It is asking a person for one.`, ...yes }
      : { h: 'No budget yet.', p: `Nobody has set a limit on ${k}, so the agent may not spend. Let it try.`, ...agent() };
  }
  if (b.verdict === 'over') {
    if (!b.lastStop) {
      return b.budgetUsd === 0 && !(b.spentUsd > 0)
        ? { h: 'No spending here.', p: `The limit is $0.00 on ${k}, so the agent may not spend. Let it try.`, ...agent() }
        : { h: 'Limit passed.', p: `${k} had ${limit} for its AI agent. The agent spent ${spent} and wants to keep going.`, ...agent() };
    }
    if (!x.refusals && !x.approvedUsd) return { h: 'Agent stopped.', p: `${k} had ${limit} for its AI agent and it spent ${spent}, so Burnrate+ denied its next tool call. Now try to close the ticket anyway.`, ...done };
    if (x.request) {
      const ask = `The agent is asking for +${usd(x.request.amountUsd)}. No agent can approve that. You can.`;
      return x.approvedUsd > 0
        ? { h: 'Stopped again.', p: `${held ? `${spent} spent and ${held} on hold reach` : `${spent} is past`} the ${limit} you approved. ${ask}`, ...yes }
        : { h: 'Done refused.', p: `Jira keeps ${k} open while it is over budget. ${ask}`, ...yes };
    }
    return { h: 'Still over.', p: `${spent} of ${limit}, and no request is waiting. The agent can ask again.`, ...agent('Let it ask') };
  }
  // Nothing left for the agent to run, so no new reservation will take the held cost over: a person confirms it.
  if (x.finished && held && b.verdict !== 'over') {
    return { h: 'Cost on hold.', p: `${held} was reported beyond what the agent reserved. Jira keeps ${k} open until a person confirms it.`, key: 'confirm', label: `Confirm ${held}`, fn: confirm };
  }
  if (!x.finished) {
    return x.approvedUsd > 0
      ? { h: 'Gate open.', p: skipped ? `You approved +${usd(x.approvedUsd)} before the agent was stopped. That is allowed. To see the stop, press Start over.` : `You approved +${usd(x.approvedUsd)}, so the limit is ${limit}. The agent can work again.`, ...agent('Let it continue') }
      : { h: 'Inside budget.', p: `${spent} of ${limit}. Nothing stands in the agent’s way.`, ...agent() };
  }
  return { h: 'Work finished.', p: `${spent} of ${limit}. Inside the limit, so Jira will let this ticket close.`, ...done };
}
