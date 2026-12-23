// The Done rule, no writes. The workflow validator, the panel's dry run, the reconcile_status tool, the Automation action
// and the JQL status all ask here, so each of them says what Jira would be told.
import { fmtUsd, heldPhrase, heldUsd, isAgentReservation, isBudgetSet, proofOf, unreportedReservations, verdict } from './budget.js';
import { loadProjectCapInfo } from './project.js';
import { normalizeSettings } from './settings.js';

// Sample money can hold a real issue at Done, so the refusal says how to undo that.
const sampleTail = (seen) => (seen.sampleSpendUsd > 0
  ? ` This includes ${fmtUsd(seen.sampleSpendUsd)} of SAMPLE data: clear the sample in the Burnrate panel to remove it.` : '');
const heldNote = (seen) => (heldUsd(seen) > 0 ? `, and another ${fmtUsd(heldUsd(seen))} was reported ${heldPhrase(seen)}` : '');
const overReason = (issueKey, seen) => (seen.budgetSet === false
  ? `Burnrate: ${issueKey} has spent ${fmtUsd(seen.spentUsd)} with no AI budget set${heldNote(seen)}. A human must set a budget in the Burnrate panel before this can move on.`
  : `Burnrate: ${issueKey} has spent ${fmtUsd(seen.spentUsd)} of its ${fmtUsd(seen.budgetUsd)} AI budget${heldNote(seen)}. A human must approve a budget increase in the Burnrate panel before this can move on.`);
const overMessage = (issueKey, seen) => `${overReason(issueKey, seen)}${sampleTail(seen)}`;
const capMessage = (issueKey, p) => `Burnrate: project ${p.projectKey} has spent ${fmtUsd(p.projectSpentUsd)} of its ${fmtUsd(p.projectCapUsd)} AI cap${p.projectHeldUsd > 0 ? ` (and another ${fmtUsd(p.projectHeldUsd)} is held)` : ''}, so ${issueKey} cannot move on. A project admin must raise the cap in the Burnrate dashboard.`;
const confirmHere = (issueKey) => `Open the Burnrate panel on ${issueKey} and choose Confirm spend.`;
const heldSentence = (seen) => `An agent reported ${fmtUsd(heldUsd(seen))} here ${heldPhrase(seen)}. A person must confirm.`;
const alteredMessage = (issueKey) => `The Burnrate record of ${issueKey} does not match its signature, so its amounts cannot be trusted. A person must check them and confirm. ${confirmHere(issueKey)}`;
const unticketedMessage = (issueKey, usd) => `${fmtUsd(usd)} was reported here with no reservation ticket behind it. A person must confirm. ${confirmHere(issueKey)}`;
const missingMessage = (issueKey) => `Burnrate has no spend receipt for ${issueKey}: no agent session reported its cost, and no person confirmed it. If no AI agent worked on it, confirm 0. ${confirmHere(issueKey)}`;
export const cannotCheckMessage = (issueKey) => `Burnrate could not check the AI budget of ${issueKey}, so Done is refused. Try again in a moment. If it keeps happening, a Jira site admin can see Burnrate Setup.`;

export const NEXT_ACTION = {
  OVER_BUDGET: 'request_increase', PROJECT_CAP: 'ask_project_admin', CANNOT_CHECK: 'retry',
  RECORD_ALTERED: 'ask_human_in_panel', UNREPORTED_SPEND: 'ask_human_in_panel', HELD_SPEND: 'ask_human_in_panel',
  UNTICKETED_SPEND: 'ask_human_in_panel', RECEIPT_MISSING: 'ask_human_in_panel',
};

// Any sign that an agent was here.
const traced = (l) => l.spentUsd > 0 || heldUsd(l) > 0 || (l.reservations || []).some(isAgentReservation) || proofOf(l).basis !== null || (l.stopCount || 0) > 0;
// For the screens: this site does not ask for a receipt on an issue with no such sign.
export const receiptWaived = (l, rules) => rules.doneProof === 'agent-work' && !traced(l);

// ctx.project = projectCapInfo for this ledger, or null when there is no cap.
// ctx.doneProof = 'every-issue' (default) or 'agent-work': whether an issue with no sign of an agent needs a receipt too.
export function doneDecision(l, ctx = {}) {
  const seen = {
    issueKey: l.issueKey, verdict: verdict(l), spentUsd: l.spentUsd,
    budgetUsd: isBudgetSet(l) ? l.budgetUsd : 0, budgetSet: isBudgetSet(l), sampleSpendUsd: l.sampleSpendUsd || 0,
    held: (l.held || []).map((h) => ({ code: h.code, usd: h.usd })),
  };
  const held = heldUsd(seen);
  const unreported = unreportedReservations(l).length > 0;
  const project = ctx.project;
  const proof = proofOf(l);
  const worked = seen.spentUsd > 0 || held > 0 || (l.reservations || []).some(isAgentReservation);
  // Over only because of held money: confirming it, not raising the budget, is what a person has to do first.
  const heldOnly = seen.verdict === 'over' && seen.budgetSet && held > 0 && seen.spentUsd < seen.budgetUsd;
  let code = null;
  let message = null;
  if (seen.verdict === 'over' && !heldOnly) [code, message] = ['OVER_BUDGET', overMessage(l.issueKey, seen)];
  else if (!heldOnly && project?.projectOverCap && worked) [code, message] = ['PROJECT_CAP', `${capMessage(l.issueKey, project)}${sampleTail(seen)}`];
  else if (proof.altered) [code, message] = ['RECORD_ALTERED', alteredMessage(l.issueKey)];
  else if (!heldOnly && unreported) {
    code = 'UNREPORTED_SPEND';
    message = ['An agent reserved budget here, but no cost was reported. A person must confirm.', held > 0 ? heldSentence(seen) : null, confirmHere(l.issueKey)].filter(Boolean).join(' ');
  } else if (held > 0) [code, message] = ['HELD_SPEND', `${heldSentence(seen)} ${confirmHere(l.issueKey)}`];
  else if (proof.unticketedUsd > 0) [code, message] = ['UNTICKETED_SPEND', unticketedMessage(l.issueKey, proof.unticketedUsd)];
  // Only a record read from storage and found validly signed counts. Anything else is no receipt.
  else if (!(proof.proven && l.sealCheck === 'valid')) {
    if (!receiptWaived(l, { doneProof: ctx.doneProof })) [code, message] = ['RECEIPT_MISSING', missingMessage(l.issueKey)];
  }
  return { ...seen, refused: code !== null, code, message };
}

// The two Done settings as this running instance last read them, per deps. The store that holds them is the one most
// likely to have failed, so unreadable settings fall back to that, and to the strict ones if they were never read here.
const lastRules = new WeakMap();
export async function doneRulesOf(deps) {
  try {
    if (typeof deps.getSettings === 'function') {
      const { doneOnError, doneProof } = { ...normalizeSettings(null), ...(await deps.getSettings()) };
      const rules = { doneOnError, doneProof };
      lastRules.set(deps, rules);
      return rules;
    }
  } catch { /* fall back */ }
  return lastRules.get(deps) || normalizeSettings(null);
}

// The decision with the project cap read for this ledger. error: something needed could not be read, and nothing already
// on the ledger refuses, so this check could not be completed.
export async function checkDone(l, deps, rules) {
  const { project, error } = await loadProjectCapInfo(deps, l.issueKey, l);
  const { doneProof } = rules || await doneRulesOf(deps);
  const decision = doneDecision(l, { project, doneProof });
  // An unsigned-looking record whose signature simply could not be checked is an outage, not a missing receipt.
  const unchecked = l.sealCheck === 'unchecked' && (!decision.refused || decision.code === 'RECEIPT_MISSING')
    ? new Error('the receipt key could not be read') : null;
  if (unchecked) return { decision: { ...decision, refused: false, code: null, message: null }, project, error: unchecked };
  return { decision, project, error: decision.refused ? null : error || null };
}

// The same answer as one flat object, for readers that are not the validator.
export async function doneStatus(l, deps) {
  const rules = await doneRulesOf(deps);
  const { decision, project, error } = await checkDone(l, deps, rules);
  if (error) {
    const allowed = rules.doneOnError === 'allow';
    return { doneAllowed: allowed, code: 'CANNOT_CHECK', reason: allowed ? 'Burnrate could not check this, and this site lets Done through when that happens.' : cannotCheckMessage(l.issueKey), nextAction: NEXT_ACTION.CANNOT_CHECK, project };
  }
  return { doneAllowed: !decision.refused, code: decision.code, reason: decision.message, nextAction: decision.code ? NEXT_ACTION[decision.code] : null, project };
}
