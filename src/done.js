// The Done rule, no writes. The workflow validator, the panel's dry run, the reconcile_status tool, the Automation action
// and the JQL status all ask here, so each of them says what Jira would be told.
import { fmtUsd, outOfRange, gapUsd, heldPhrase, heldUsd, isAgentReservation, isBudgetSet, offLog, proofOf, reportedUsd, unreportedReservations, verdict } from './budget.js';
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
const confirmHere = (issueKey) => `A project admin opens the Burnrate panel on ${issueKey} and chooses Confirm spend.`;
const heldSentence = (seen) => `An agent reported ${fmtUsd(heldUsd(seen))} here ${heldPhrase(seen)}. A person must confirm.`;
const alteredMessage = (issueKey) => `The Burnrate record of ${issueKey} does not match its signature, so its amounts cannot be trusted. A person must check them and confirm. ${confirmHere(issueKey)}`;
const unticketedMessage = (issueKey, usd) => `${fmtUsd(usd)} was reported here with no reservation ticket behind it. A person must confirm. ${confirmHere(issueKey)}`;
const rangeMessage = (issueKey, q) => `${q.count === 1 ? 'A cost report' : `${q.count} cost reports`} on ${issueKey} named more than ${fmtUsd(q.limitUsd)} for one request, so ${q.count === 1 ? 'it was' : 'they were'} not counted. A person must check what the work cost and confirm. ${confirmHere(issueKey)}`;
const missingMessage = (issueKey) => `Burnrate has no spend receipt for ${issueKey}: no agent session reported its cost, and no person confirmed it. If no AI agent worked on it, 0 is the answer. ${confirmHere(issueKey)}`;
const minute = (iso) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
const gapMessage = (issueKey, l) => `Burnrate: reported ${fmtUsd(reportedUsd(l))} vs verified provider usage ${fmtUsd(l.verified.usd)} on ${issueKey}. ${fmtUsd(gapUsd(l))} was billed and never reported, so Done is BLOCKED${l.verified.sample ? ' (SAMPLE data)' : ''}. A person must count it. ${confirmHere(issueKey)}`;
const PENDING = {
  key: (k) => `This site closes work only on a signed provider receipt, and no provider key is set, so ${k} cannot be verified. A Jira site admin adds the key in Burnrate Setup.`,
  none: (k) => `This site closes work only on a signed provider receipt, and none has arrived yet, so ${k} cannot be verified.`,
  old: (k, t) => `The last signed provider receipt covers usage up to ${minute(t)}, more than ${MAX_COVERAGE_HOURS} hours ago, so ${k} cannot be verified. The receipt job may have stopped.`,
  behind: (k, t) => `The provider's log has been read up to ${minute(t)}, and an agent was active on ${k} after that. Done opens when a newer signed receipt arrives.`,
};
const offLogMessage = (issueKey, l) => `Agents reported ${fmtUsd(offLog(l))} on ${issueKey} that the provider's signed usage log does not show${l.verified ? ` (it shows ${fmtUsd(l.verified.usd)})` : ''}. A person must check it and confirm. ${confirmHere(issueKey)}`;
export const cannotCheckMessage = (issueKey) => `Burnrate could not check the AI budget of ${issueKey}, so Done is refused. Try again in a moment. If it keeps happening, a Jira site admin can see Burnrate Setup.`;

export const NEXT_ACTION = {
  OVER_BUDGET: 'request_increase', PROJECT_CAP: 'ask_project_admin', CANNOT_CHECK: 'retry',
  RECORD_ALTERED: 'ask_human_in_panel', UNREPORTED_SPEND: 'ask_human_in_panel', HELD_SPEND: 'ask_human_in_panel',
  UNTICKETED_SPEND: 'ask_human_in_panel', COST_OUT_OF_RANGE: 'ask_human_in_panel', RECEIPT_MISSING: 'ask_human_in_panel',
  UNDER_REPORTED: 'ask_human_in_panel', PROVIDER_PENDING: 'retry', NOT_IN_PROVIDER_LOG: 'ask_human_in_panel',
};

// Any sign that AI work was planned or done here. A budget counts: setting one says an agent is meant to work on the issue,
// so an agent that then deletes its hooks and stays silent is still asked for a receipt.
const touched = (l) => isBudgetSet(l) || l.spentUsd > 0 || heldUsd(l) > 0 || Boolean(l.verified) || outOfRange(l) !== null || (l.stopCount || 0) > 0 || proofOf(l).basis !== null
  || [l.reservations, l.increaseRequests, l.confirmations].some((rows) => (rows || []).length > 0) || Object.keys(l.sessions || {}).length > 0;
// This site does not ask for a receipt on an issue with no such sign.
export const receiptWaived = (l, rules) => rules.doneProof === 'agent-touched' && !touched(l);

// --- Strict verification --------------------------------------------------------
// The provider's log arrives late: minutes for a gateway, hours for a provider's own cost API. So a receipt has to cover the
// last thing an agent was seen doing here, and a job that has stopped sending is noticed.
export const MAX_COVERAGE_HOURS = 24;
const AGENT_EVENTS = new Set(['spend', 'reserve', 'held', 'ticket', 'stop']);
const lastSeen = (l) => (l.events || []).reduce((t, e) => (AGENT_EVENTS.has(e?.kind) && !e.sample ? Math.max(t, Date.parse(e.at) || 0) : t), 0);
// An issue that holds the app's own sample and nothing real: no provider log can know about it.
const sampleOnly = (l) => Boolean(l.sampleSeed) && reportedUsd({ ...l, verified: null }) === 0 && !(l.reservations || []).some(isAgentReservation) && (!l.verified || l.verified.sample);
// provider: what src/provider.js coverageOf returns. -> a key of PENDING, or null when the log covers this issue.
export function coverageGap(l, provider, now = Date.now()) {
  if (sampleOnly(l)) return null;
  if (!provider?.configured) return 'key';
  if (!provider.through) return 'none';
  const through = Date.parse(provider.through);
  if (now - through > MAX_COVERAGE_HOURS * 3600e3) return 'old';
  return lastSeen(l) > through ? 'behind' : null;
}

// ctx.project = projectCapInfo for this ledger, or null when there is no cap.
// ctx.doneProof = 'agent-touched' or 'every-issue': whether an issue with no sign of AI work needs a receipt too. Left out, it does.
// ctx.provider = coverageOf(...) on a site with strict verification, else absent.
export function doneDecision(l, ctx = {}) {
  const seen = {
    issueKey: l.issueKey, verdict: verdict(l), spentUsd: l.spentUsd,
    budgetUsd: isBudgetSet(l) ? l.budgetUsd : 0, budgetSet: isBudgetSet(l), sampleSpendUsd: l.sampleSpendUsd || 0, verified: l.verified,
    held: (l.held || []).map((h) => ({ code: h.code, usd: h.usd })),
  };
  const held = heldUsd(seen);
  const unreported = unreportedReservations(l).length > 0;
  const project = ctx.project;
  const proof = proofOf(l);
  const worked = seen.spentUsd > 0 || held > 0 || (l.reservations || []).some(isAgentReservation);
  // Over only because of held money: confirming it, not raising the budget, is what a person has to do first.
  const gap = gapUsd(l);
  const heldOnly = seen.verdict === 'over' && seen.budgetSet && held + gap > 0 && seen.spentUsd < seen.budgetUsd;
  let code = null;
  let message = null;
  // First, because an approval cannot settle it: the figure itself is wrong. On every site, strict or not.
  if (gap > 0 && !proof.altered) [code, message] = ['UNDER_REPORTED', gapMessage(l.issueKey, l)];
  else if (seen.verdict === 'over' && !heldOnly) [code, message] = ['OVER_BUDGET', overMessage(l.issueKey, seen)];
  else if (!heldOnly && project?.projectOverCap && worked) [code, message] = ['PROJECT_CAP', `${capMessage(l.issueKey, project)}${sampleTail(seen)}`];
  else if (proof.altered) [code, message] = ['RECORD_ALTERED', alteredMessage(l.issueKey)];
  else if (!heldOnly && unreported) {
    code = 'UNREPORTED_SPEND';
    message = ['An agent reserved budget here, but no cost was reported. A person must confirm.', held > 0 ? heldSentence(seen) : null, confirmHere(l.issueKey)].filter(Boolean).join(' ');
  } else if (held > 0) [code, message] = ['HELD_SPEND', `${heldSentence(seen)} ${confirmHere(l.issueKey)}`];
  else if (proof.unticketedUsd > 0) [code, message] = ['UNTICKETED_SPEND', unticketedMessage(l.issueKey, proof.unticketedUsd)];
  else if (outOfRange(l)) [code, message] = ['COST_OUT_OF_RANGE', rangeMessage(l.issueKey, outOfRange(l))];
  // Only a record read from storage and found validly signed counts. Anything else is no receipt.
  else if (!(proof.proven && l.sealCheck === 'valid')) {
    if (!receiptWaived(l, { doneProof: ctx.doneProof })) [code, message] = ['RECEIPT_MISSING', missingMessage(l.issueKey)];
  }
  if (!code && ctx.provider) {
    const waits = coverageGap(l, ctx.provider);
    if (waits) [code, message] = ['PROVIDER_PENDING', PENDING[waits](l.issueKey, ctx.provider.through)];
    else if (offLog(l) > 0) [code, message] = ['NOT_IN_PROVIDER_LOG', offLogMessage(l.issueKey, l)];
  }
  return { ...seen, refused: code !== null, code, message };
}

// The Done settings as this running instance last read them, per deps. The store that holds them is the one most
// likely to have failed, so unreadable settings fall back to that, and to the strictest ones if they were never read here.
// spendProof has no safe guess: 'unknown' makes the check itself count as failed.
const lastRules = new WeakMap();
const STRICTEST = { ...normalizeSettings(null), doneProof: 'every-issue', spendProof: 'unknown' };
export async function doneRulesOf(deps) {
  try {
    if (typeof deps.getSettings === 'function') {
      const { doneProof, spendProof, selfConfirm } = { ...normalizeSettings(null), ...(await deps.getSettings()) };
      const rules = { doneProof, spendProof, selfConfirm };
      lastRules.set(deps, rules);
      return rules;
    }
  } catch { return lastRules.get(deps) || STRICTEST; }
  return normalizeSettings(null);
}
// ctx.provider for these rules: undefined unless the site verifies strictly.
export async function providerFor(deps, rules) {
  if (rules.spendProof === 'unknown') throw new Error('the site settings could not be read');
  if (rules.spendProof !== 'provider') return undefined;
  return typeof deps.getProviderCoverage === 'function' ? deps.getProviderCoverage() : { configured: false, through: null };
}

// The decision with the project cap read for this ledger. error: something needed could not be read, and nothing already
// on the ledger refuses, so this check could not be completed.
export async function checkDone(l, deps, rules) {
  const { project, error } = await loadProjectCapInfo(deps, l.issueKey, l);
  const known = rules || await doneRulesOf(deps);
  let provider;
  let blind = null;
  try { provider = await providerFor(deps, known); } catch (e) { blind = e; }
  const decision = doneDecision(l, { project, doneProof: known.doneProof, provider });
  // An unsigned-looking record whose signature simply could not be checked is an outage, not a missing receipt.
  const unchecked = l.sealCheck === 'unchecked' && (!decision.refused || decision.code === 'RECEIPT_MISSING')
    ? new Error('the receipt key could not be read') : null;
  if (unchecked) return { decision: { ...decision, refused: false, code: null, message: null }, project, error: unchecked };
  return { decision, project, error: decision.refused ? null : error || blind };
}

// The same answer as one flat object, for readers that are not the validator.
export async function doneStatus(l, deps) {
  const rules = await doneRulesOf(deps);
  const { decision, project, error } = await checkDone(l, deps, rules);
  if (error) return { doneAllowed: false, code: 'CANNOT_CHECK', reason: cannotCheckMessage(l.issueKey), nextAction: NEXT_ACTION.CANNOT_CHECK, project };
  return { doneAllowed: !decision.refused, code: decision.code, reason: decision.message, nextAction: decision.code ? NEXT_ACTION[decision.code] : null, project };
}
