import { fmtUsd as usd } from '../../../src/budget.js';

// One sentence and one button, always read from the ticket's real state, so any order of clicks still makes sense.
export function nextStep(x, { run, move, showRequest, dashboard, restart }) {
  const b = x.budget;
  const k = x.issueKey;
  const done = () => move('Done');
  // Approving first is allowed, in Jira too. It only means the visitor has not seen the stop or the refusal.
  const skipped = x.approvedUsd > 0 && !b.lastStop && !x.refusals;
  if (x.status === 'Done' && skipped) {
    return {
      h: `${k} is Done at ${usd(b.spentUsd)} of ${usd(b.budgetUsd)}, and nothing was stopped.`,
      p: 'You approved before the agent was stopped, so nothing was refused.',
      label: 'Go back and see the stop', fn: restart, install: true,
    };
  }
  if (x.status === 'Done') {
    return {
      h: `${k} is Done at ${usd(b.spentUsd)} of ${usd(b.budgetUsd)}.`,
      p: x.approvedUsd > 0 ? `A person approved the last ${usd(x.approvedUsd)}. The receipt stays on the ticket.` : 'It never went past the amount a person set.',
      label: 'See it on the dashboard', fn: dashboard, install: true,
    };
  }
  if (b.verdict === 'unconfigured') {
    return b.lastStop
      ? { h: 'No budget, no spend. The agent asked for one.', p: 'Approve its request in the panel, or type a limit there yourself.', label: 'Show me the request', fn: showRequest }
      : { h: 'Nobody has set a budget here, so the agent may not spend.', p: 'Let it try, or press “Load sample” in the panel as you would in Jira.', label: 'Run the agent’s next tool', fn: run };
  }
  if (b.verdict === 'over') {
    if (b.budgetUsd === 0 && !(b.spentUsd > 0) && !b.lastStop) return { h: 'The limit is $0.00, so the agent may not spend here.', p: 'Let it try, or raise the limit in the panel.', label: 'Run the agent’s next tool', fn: run };
    if (!b.lastStop) return { h: `It spent ${usd(b.spentUsd)} of the ${usd(b.budgetUsd)} a person approved.`, p: 'The agent wants to keep going. Let it try its next tool.', label: 'Run the agent’s next tool', fn: run };
    if (!x.refusals) return { h: 'Stopped, before it could spend more.', p: 'The stop is on record in the panel. Now try to close the ticket anyway.', label: 'Move to Done', fn: done };
    if (b.pendingIncreases > 0) return { h: x.approvedUsd > 0 ? 'Past the limit again, so the agent is stopped again.' : 'Done is refused too. Only a person can change that: you.', p: 'The agent is asking for more. Approve it, approve part of it, or reject it.', label: 'Show me the request', fn: showRequest };
    return { h: 'Over budget, and no request is waiting.', p: 'Let the agent ask again, or set a new limit in the panel.', label: 'Let the agent ask', fn: run };
  }
  if (!x.finished) {
    return x.approvedUsd > 0
      ? { h: `You approved +${usd(x.approvedUsd)}. The agent can work again.`, p: skipped ? 'You did that before it was stopped, which is fine. To see the stop, press Start over.' : 'Every request it makes lands on this ticket as it is spent.', label: 'Let the agent continue', fn: run }
      : { h: 'Inside budget, so nothing is in the way.', p: 'Every request the agent makes lands on this ticket as it is spent.', label: 'Let the agent work', fn: run };
  }
  return { h: `The work is finished at ${usd(b.spentUsd)} of ${usd(b.budgetUsd)}.`, p: 'Inside the budget, so Done is open now.', label: 'Move to Done', fn: done };
}
