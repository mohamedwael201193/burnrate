// Forge-free resolver + validator logic (dependency-injected like ingest.js). src/index.js only wires Forge APIs in.
//
// deps = {
//   load(issueKey) -> ledger, save(ledger), transact(issueKey, fn) -> value   (all mutations go through transact)
//   listLedgers() -> [ledger]            all ledgers (KVS query, cursor paged)
//   jira: {
//     bulkFetch(keys) -> [{key, summary, status, statusCategory?}]   issues the CALLING USER can browse (asUser), max 100 keys per call
//     canBrowse(issueKey) -> boolean                caller has BROWSE_PROJECTS on the issue (asUser)
//     canEdit(issueKey) -> boolean                  caller has EDIT_ISSUES on the issue (asUser)
//     canAdmin(issueKey) -> boolean                 caller is a budget admin on the issue (asUser, see budgetAdmin)
//     canAdminProject?(projectKey) -> boolean       caller is a budget admin on the project (asUser)
//     comment?(issueKey, text) -> boolean           post a Jira comment as the app (fail-soft: never blocks the action)
//   },
//   getProjectCap?(projectKey) -> capUsd|{capUsd}|null     KVS key project-cap:<KEY> (wired in index.js)
//   setProjectCap?(projectKey, capUsd|null, who)            capUsd null clears the cap
//   listProjectCaps?() -> {KEY: capUsd|{capUsd}}            all stored caps (dashboard filters to visible projects)
//   claimOverComment?(issueKey, overBudgetAt) -> boolean    atomic once-per-crossing claim for the over-budget comment
//   connect: { webTriggerUrl(moduleKey) -> Promise<string>, appId() -> string|undefined }
//   jira.canSiteAdmin?() -> boolean          caller has the global ADMINISTER permission (secret reveal/rotate)
//   jira.listRecentIssues?(limit) -> [{key}] issues the caller can browse, newest first (sample seed targets)
//   secretStore?: { list() -> [{projectKey, record}], get(projectKey) -> record | null, reveal(projectKey) -> secret | null,
//                   put(projectKey, secret, record), remove(projectKey) }      one agent secret per project (src/secret.js)
//   getSettings?() -> {ticketsRequired, doneOnError, doneProof, spendProof, selfConfirm, explicit}   src/settings.js; throws when unreadable
//   setSettings?(record)                                          stores the settings with updatedAt and updatedBy
//   withProjectLock?(projectKey, issueKey, fn), listProjectLedgers?(projectKey)   src/project.js
//   syncProject?(projectKey)                     republish the JQL properties of a project (src/property.js)
// }
import { callTool, ISSUE_KEY_RE, READONLY } from './mcp.js';
import { inProject, loadProjectCapInfo } from './project.js';
import { cannotCheckMessage, checkDone, coverageGap, doneDecision, doneRulesOf, providerFor, receiptWaived } from './done.js';
import { confirmRefusal, waitsFor, summary, verdict, isBudgetSet, fmtUsd, setBudget as applyBudget, approveIncrease, rejectIncrease, release, seedSampleLedger, clearSampleLedger, forecast, projectTotals, receiptTotals, outcomeTotals, refusal, projectKeyOf, exportCsv, syncOverBudget, isGenericIdentity, increaseIdentityVerified, holdsSample, confirmSpend as applyConfirm, DEFAULT_BUDGET_USD, MAX_PROJECT_CAP_USD, heldUsd, heldPhrase, gapUsd, offLog } from './budget.js';
import { TICKET_MODES, DONE_ON_ERROR, DONE_PROOF, SPEND_PROOF, SELF_CONFIRM } from './settings.js';
import { isPublicKey, keyRecord } from './provider.js';
import { generateInstallSecret, hashSecret, secretRecord, secretStatus } from './secret.js';
import { mutate } from './transact.js';

export { doneDecision };

const PANEL_EVENTS = 20;
export const SAMPLE_TARGET_JQL = 'created >= -3650d ORDER BY created DESC'; // bounded: see listRecentIssues in index.js
const DASH_EVENTS = 200;
const MAX_LEDGERS = 1000; // 10 bulkfetch calls at 100 keys
const issueKeyOf = (context) => context?.extension?.issue?.key;
// Identity: Forge puts the calling user at context.principal.accountId
// (resolver + rovo action contexts); context.accountId is the older shape and
// is only a fallback. Never from payload fields — those are LLM-extracted /
// client-supplied and spoofable. Never invent a person: a missing accountId
// is 'unknown' (unverified), and for approve/setBudget there is no fallback
// at all — a verified accountId or refusal.
export function accountIdOf(context) {
  if (typeof context === 'string') return context.trim() ? context : null;
  const id = context?.principal?.accountId ?? context?.accountId;
  return typeof id === 'string' && id.trim() ? id : null;
}
const who = (context) => accountIdOf(context) || 'unknown';
export const verifiedActor = (context) => {
  const id = accountIdOf(context);
  return id && !isGenericIdentity(id) ? id : null;
};
export const NO_ACTOR = { ok: false, reason: 'This needs a verified Jira account; no account identity was provided, so it was refused.' };

// Who counts as "project admin" everywhere in Burnrate, from Jira's mypermissions answer: the project's own
// administrators, or a Jira administrator who can see the project (they can make themselves project admin at any
// moment, so refusing them protected nothing). A Jira admin the project is hidden from stays refused.
export const budgetAdmin = (p) => p?.ADMINISTER_PROJECTS?.havePermission === true
  || (p?.ADMINISTER?.havePermission === true && p?.BROWSE_PROJECTS?.havePermission === true);

// Fail closed: any error or a missing answer means "no".
export async function may(deps, fn, issueKey) {
  try { return (await deps.jira[fn](issueKey)) === true; } catch { return false; }
}
const mayEdit = (deps, k) => may(deps, 'canEdit', k);
const NO_ACCESS = refusal('NO_ACCESS', 'Issue not found, or you do not have permission for this in Jira.');

// rovo:mcp actions: the caller is a Jira user. Reads need Browse, writes need Edit; checked BEFORE any ledger load, fail closed,
// and the denial is identical whether or not a ledger exists (no ledger numbers leak).
// `who` must come from the Forge function context argument (index.js passes the
// whole context; principal.accountId is read here) — never from payload fields,
// which are LLM-extracted inputs and spoofable.
export async function runAction(name, payload, deps, who) {
  // No accountId -> recorded as 'unknown' with identityVerified:false, never as a
  // fake person. Approving such a request then requires a project admin, because
  // the approver cannot be proven different from the requester.
  who = accountIdOf(who) || 'unknown';
  const identityVerified = !isGenericIdentity(who);
  payload = payload && typeof payload === 'object' ? payload : {};
  // Input issueKey is LLM-extracted; fall back to the platform context's issue when it is unusable.
  // Either way the asUser permission check below is the real authorization.
  const ctxKey = payload.context?.jira?.issueKey;
  const issueKey = ISSUE_KEY_RE.test(payload.issueKey || '') ? payload.issueKey
    : (typeof ctxKey === 'string' && ISSUE_KEY_RE.test(ctxKey) ? ctxKey : payload.issueKey);
  if (typeof issueKey === 'string' && ISSUE_KEY_RE.test(issueKey)) {
    const allowed = await may(deps, READONLY.has(name) ? 'canBrowse' : 'canEdit', issueKey);
    if (!allowed) return NO_ACCESS;
  }
  const out = await callTool(name, { ...payload, issueKey }, deps, who, { identityVerified, via: 'atlassian' });
  if (!out) return { ok: false, reason: `unknown tool ${name}` };
  return JSON.parse(out.content[0].text);
}

// Fail-soft Jira comment: a comment failure must never fail the budget action itself.
export async function notify(deps, issueKey, text) {
  try {
    if (typeof deps.jira?.comment !== 'function') return false;
    return (await deps.jira.comment(issueKey, text)) !== false;
  } catch { return false; }
}

// One comment per over-budget crossing. Production dedupes atomically via deps.claimOverComment
// (KVS create-if-absent, wired in index.js) so ingest-mirror and validator cannot both post;
// without a claim fn the ledger stamp is used (caller persists it).
export async function notifyOverBudget(deps, ledger) {
  if (!ledger || verdict(ledger) !== 'over' || !ledger.overBudgetAt || ledger.overBudgetCommentedAt) return false;
  // Sample money is not a real overrun: no comment while the issue holds any. The
  // claim is not taken either, so real spend still over after a clear comments then.
  if (holdsSample(ledger)) return false;
  if (typeof deps.claimOverComment === 'function') {
    let claimed = false;
    try { claimed = (await deps.claimOverComment(ledger.issueKey, ledger.overBudgetAt)) === true; } catch { return false; }
    if (!claimed) return false;
  }
  const held = heldUsd(ledger);
  const unticketed = held > 0 ? `, and another ${fmtUsd(held)} was reported ${heldPhrase(ledger)}` : '';
  // Over only because of held money: a person can settle that by confirming it.
  const gap = gapUsd(ledger);
  const billed = gap > 0 ? `, and the provider billed another ${fmtUsd(gap)} that nobody reported` : '';
  const heldOnly = held + gap > 0 && ledger.budgetSet !== false && ledger.spentUsd < ledger.budgetUsd;
  const ask = heldOnly
    ? `A person can confirm the spend: open the Burnrate panel on ${ledger.issueKey} and choose Confirm spend. If it is still over budget after that, a human must approve a budget increase before this issue can move to Done.`
    : 'A human must approve a budget increase in the Burnrate panel before this issue can move to Done.';
  const ok = await notify(deps, ledger.issueKey,
    (ledger.budgetUsd === 0 && ledger.budgetSet && !(ledger.spentUsd > 0) && !(held + gap > 0)
      ? `Burnrate: the AI budget on ${ledger.issueKey} is ${fmtUsd(0)}, so an agent may not spend on it. `
      : `Burnrate: ${ledger.issueKey} is over its AI budget — spent ${fmtUsd(ledger.spentUsd)} of ${fmtUsd(ledger.budgetUsd)}${unticketed}${billed}. `) +
    ask);
  if (ok && typeof deps.claimOverComment !== 'function') ledger.overBudgetCommentedAt = new Date().toISOString();
  return ok;
}

const denied = async (deps, issueKey) => {
  try { return { ok: false, reason: 'You need the Edit issues permission on this issue to do that.', ...summary(await deps.load(issueKey)) }; }
  catch { return { ok: false, reason: 'You need the Edit issues permission on this issue to do that.' }; }
};
const noIssue = { ok: false, reason: 'No issue in context.' };

// What this site's rules add to the record's own proof: no receipt needed here, or on a strict site what the provider's log
// still leaves open.
const withRules = (s, l, rules, provider) => {
  const wait = provider ? coverageGap(l, provider) : null;
  return { ...s, proof: { ...s.proof, ...(receiptWaived(l, rules) ? { waived: true } : {}), ...(wait ? { providerWait: wait } : {}), ...(provider && !wait && offLog(l) > 0 ? { offLogUsd: offLog(l) } : {}) } };
};
const rulesFor = async (deps) => {
  const rules = await doneRulesOf(deps);
  try { return [rules, await providerFor(deps, rules)]; } catch { return [rules, undefined]; } // the gate itself then refuses as "cannot check"
};

export async function getLedger({ context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  // Defense in depth: the panel context implies the user is viewing the issue, but verify
  // Browse as the caller when the check is wired (production always wires it; the local
  // harness has no Jira and omits it).
  if (typeof deps.jira?.canBrowse === 'function' && !(await may(deps, 'canBrowse', issueKey))) return NO_ACCESS;
  const l = await deps.load(issueKey);
  const { project } = await loadProjectCapInfo(deps, issueKey, l); // fail-soft here: panel still shows the issue budget
  const [rules, provider] = await rulesFor(deps);
  const s = withRules(summary(l, project), l, rules, provider);
  // Whether the caller is the one who confirmed is worked out here, so the summary itself names no account.
  const by = (l.confirmations || []).at(-1)?.by;
  const lastConfirmation = s.lastConfirmation && { ...s.lastConfirmation, byYou: Boolean(by) && by === accountIdOf(context) };
  // While something waits for a person: whether that can be this person, so the panel never offers a button that is refused.
  const confirmBlock = waitsFor(s) && waitsFor(s) !== 'provider'
    ? confirmRefusal(l, accountIdOf(context), { isAdmin: await isBudgetAdmin(deps, issueKey), selfConfirm: rules.selfConfirm }) : null;
  return { ...s, confirmBlock, lastConfirmation, events: (l.events || []).slice(-PANEL_EVENTS), increaseRequests: (l.increaseRequests || []).slice(-20) };
}

const isBudgetAdmin = async (deps, issueKey) => (typeof deps.jira?.canAdmin === 'function' ? may(deps, 'canAdmin', issueKey) : false);

export async function setBudget({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await mayEdit(deps, issueKey))) return denied(deps, issueKey);
  const admin = await isBudgetAdmin(deps, issueKey);
  return inProject(deps, issueKey, () => changeBudget(deps, issueKey, payload, actor, admin));
}
async function changeBudget(deps, issueKey, payload, actor, admin) {
  const { project, error: capError } = await loadProjectCapInfo(deps, issueKey);
  // Permission checks run before the transaction; the raising decision uses the fresh
  // ledger inside it, so a concurrent change cannot slip a raise past the admin rule.
  return mutate(deps, issueKey, (l) => {
    const target = Number(payload?.budgetUsd);
    // The stored flag, not the event list: events are trimmed to the last 200, so an
    // old budget event can fall off and must not reopen the editor path.
    const everSet = isBudgetSet(l);
    // Raising above the current budget (or above $5 when first configuring an
    // issue — there is no default budget any more) needs project admin;
    // otherwise any editor could bypass human approval by typing a number.
    // Lowering, and first-setting up to $5, stay editor-level. The agent path is
    // request_increase + a different human approving.
    const raising = Number.isFinite(target) && target > l.budgetUsd && (everSet || target > DEFAULT_BUDGET_USD);
    if (raising && !admin) {
      return { ok: false, reason: 'Raising a budget needs project admin, or use the agent request + human approve flow.', ...summary(l, project) };
    }
    if (capError && Number.isFinite(target) && target > l.budgetUsd) { // any increase, not only admin-level raises
      return { ok: false, reason: 'Could not verify the project cap, so raising the budget was refused rather than risk passing the cap. Retry.', ...summary(l) };
    }
    return applyBudget(l, payload?.budgetUsd, actor, { project });
  });
}

// Human-only: the approver is the Jira user clicking in the panel/dashboard. Not reachable from MCP/webtrigger.
// approveIncrease also refuses self-approval (requester == approver). payload.amountUsd = partial grant.
async function doApprove(deps, issueKey, payload, approver) {
  const admin = await isBudgetAdmin(deps, issueKey);
  const out = await inProject(deps, issueKey, async () => {
    const { project, error: capError } = await loadProjectCapInfo(deps, issueKey);
    if (capError) return { ok: false, reason: 'Could not verify the project cap, so approving was refused rather than risk passing the cap. Retry.' };
    return mutate(deps, issueKey, (l) => approveIncrease(l, payload?.id || payload?.requestId, approver, payload?.amountUsd, { approverIsAdmin: admin, project }));
  });
  if (out.ok && !holdsSample(out)) {
    await notify(deps, issueKey,
      `Burnrate: budget increase approved for ${issueKey} — granted ${fmtUsd(out.grantedUsd)}` +
      `${out.partial ? ` of the ${fmtUsd(out.approved.amountUsd)} requested (partial approval)` : ''}. ` +
      `New AI budget ${fmtUsd(out.budgetUsd)} (spent ${fmtUsd(out.spentUsd)}).`);
  }
  return out;
}
async function doReject(deps, issueKey, payload, rejecter) {
  const out = await mutate(deps, issueKey, (l) => rejectIncrease(l, payload?.id || payload?.requestId, rejecter, payload?.reason || ''));
  if (out.ok && !holdsSample(out)) {
    await notify(deps, issueKey,
      `Burnrate: budget increase of ${fmtUsd(out.rejected.amountUsd)} for ${issueKey} was rejected. ` +
      `AI budget stays ${fmtUsd(out.budgetUsd)} (spent ${fmtUsd(out.spentUsd)}).`);
  }
  return out;
}

export async function approve({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const approver = verifiedActor(context);
  if (!approver) return NO_ACTOR;
  if (!(await mayEdit(deps, issueKey))) return denied(deps, issueKey);
  return doApprove(deps, issueKey, payload, approver);
}
export async function reject({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  if (!(await mayEdit(deps, issueKey))) return denied(deps, issueKey);
  return doReject(deps, issueKey, payload, who(context));
}

// Dashboard queue: no issue in context, so the payload names it — {issueKey, id, amountUsd?} for
// approve (amountUsd = partial grant), {issueKey, id, reason?} for reject. Edit permission is
// checked on that issue BEFORE any ledger load, and a denial carries no ledger numbers.
const queueIssueKey = (payload) => (typeof payload?.issueKey === 'string' && ISSUE_KEY_RE.test(payload.issueKey) ? payload.issueKey : null);
const EDIT_DENIED = { ok: false, reason: 'You need the Edit issues permission on this issue to do that.' };
export async function approveForIssue({ payload, context }, deps) {
  const issueKey = queueIssueKey(payload);
  if (!issueKey) return { ok: false, reason: 'issueKey must look like BURN-1' };
  const approver = verifiedActor(context);
  if (!approver) return NO_ACTOR;
  if (!(await mayEdit(deps, issueKey))) return EDIT_DENIED;
  return doApprove(deps, issueKey, payload, approver);
}
export async function rejectForIssue({ payload, context }, deps) {
  const issueKey = queueIssueKey(payload);
  if (!issueKey) return { ok: false, reason: 'issueKey must look like BURN-1' };
  if (!(await mayEdit(deps, issueKey))) return EDIT_DENIED;
  return doReject(deps, issueKey, payload, who(context));
}

// Project cap (admin only): payload {projectKey, capUsd, issueKey?}; capUsd null clears it.
// Admin is checked on the project when wired, else on a named issue in that project; fail closed.
const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]+$/;
export async function setProjectCap({ payload, context }, deps) {
  const projectKey = typeof payload?.projectKey === 'string' ? payload.projectKey : null;
  if (!projectKey || !PROJECT_KEY_RE.test(projectKey)) return { ok: false, reason: 'projectKey must look like BURN' };
  const clearing = payload.capUsd === null;
  const raw = payload.capUsd !== undefined ? payload.capUsd : payload.amountUsd;
  const capUsd = clearing ? null : (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '') ? Number(raw) : NaN);
  if (!clearing && (!Number.isFinite(capUsd) || capUsd < 0 || capUsd > MAX_PROJECT_CAP_USD)) {
    return { ok: false, reason: `capUsd must be a number between 0 and ${MAX_PROJECT_CAP_USD}, or null to clear` };
  }
  if (typeof deps.setProjectCap !== 'function') return { ok: false, reason: 'Project caps are not available on this installation.' };
  let admin = false;
  if (typeof deps.jira?.canAdminProject === 'function') {
    try { admin = (await deps.jira.canAdminProject(projectKey)) === true; } catch { admin = false; }
  } else if (queueIssueKey(payload) && projectKeyOf(payload.issueKey) === projectKey && typeof deps.jira?.canAdmin === 'function') {
    admin = await may(deps, 'canAdmin', payload.issueKey);
  }
  if (!admin) return { ok: false, reason: 'Setting a project cap needs project admin.' };
  try { await deps.setProjectCap(projectKey, capUsd, who(context)); }
  catch (e) { return { ok: false, reason: `Could not store the project cap: ${String(e?.message || e)}` }; }
  if (typeof deps.syncProject === 'function') { try { await deps.syncProject(projectKey); } catch { /* the hourly sync repairs it */ } }
  return { ok: true, projectKey, capUsd };
}

// Human release of a stuck reservation (agents can also release their own via MCP).
export async function releaseReservation({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  if (!(await mayEdit(deps, issueKey))) return denied(deps, issueKey);
  // Edit Issues was checked above: a human freeing a stuck reservation is
  // privileged over the reserving identity (see release() ownership rule).
  return mutate(deps, issueKey, (l) => release(l, payload?.reservationId, who(context), { privileged: true }));
}

// Human-only: a project admin whose own agent did not do the work says what it cost (confirmRefusal in budget.js). Panel and
// dashboard only; not reachable from MCP, rovo:mcp or a webtrigger.
export async function confirmSpend({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await mayEdit(deps, issueKey))) return denied(deps, issueKey);
  return doConfirm(deps, issueKey, payload, actor);
}
async function doConfirm(deps, issueKey, payload, actor) {
  const { spendProof, selfConfirm } = await doneRulesOf(deps);
  const isAdmin = await isBudgetAdmin(deps, issueKey);
  return mutate(deps, issueKey, (l) => applyConfirm(l, { amountUsd: payload?.amountUsd, note: payload?.note }, actor, { strict: spendProof === 'provider', isAdmin, selfConfirm }));
}
// The same from the dashboard, where the payload names the issue. Checked like approveForIssue.
export async function confirmForIssue({ payload, context }, deps) {
  const issueKey = queueIssueKey(payload);
  if (!issueKey) return { ok: false, reason: 'issueKey must look like BURN-1' };
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await mayEdit(deps, issueKey))) return EDIT_DENIED;
  return doConfirm(deps, issueKey, payload, actor);
}

// Current settings for a payload, without who changed them. Absent when not wired; null when unreadable.
async function settingsFor(deps) {
  if (typeof deps.getSettings !== 'function') return {};
  try {
    const { ticketsRequired, doneOnError, doneProof, spendProof, selfConfirm, explicit } = await deps.getSettings();
    return { settings: { ticketsRequired: ticketsRequired === true, doneOnError, doneProof, spendProof: spendProof || 'reported', selfConfirm: selfConfirm || 'refuse', explicit: explicit === true } };
  } catch { return { settings: null }; }
}

// Webtrigger URLs + the Forge MCP endpoint. NEVER the shared secret. accountId is the caller's own, for Setup to print.
export async function getConnectInfo(req, deps) {
  const url = async (k) => { try { return (await deps.connect.webTriggerUrl(k)) || null; } catch { return null; } };
  let appId = null;
  try { appId = deps.connect.appId() || null; } catch { /* not in Forge */ }
  return {
    ingestUrl: await url('otel-ingest'),
    mcpUrl: await url('mcp-endpoint'),
    rovoMcpUrl: appId ? `https://mcp.atlassian.com/forge/${appId}` : null,
    ...(await settingsFor(deps)),
    ...(verifiedActor(req?.context) ? { accountId: verifiedActor(req.context) } : {}),
  };
}

// Finished in Jira's own terms: the status category works for any workflow. A payload without
// one (the local harness) falls back to the literal status name.
export const isDoneIssue = (it) => (it?.statusCategory ? it.statusCategory === 'done' : it?.status === 'Done');

// PRIVACY: a ledger is only returned when Jira (as the calling user) returns that issue from bulkfetch, i.e. the user can
// browse it. If that call fails the whole call fails: never unfiltered data. Used by the dashboard page, the dashboard
// gadget and the Confluence macro. `all` is every ledger read, for sums that decide something; never return it.
export async function visibleLedgers(deps, list) {
  let all;
  try { all = (await list()).slice(0, MAX_LEDGERS); } catch (e) { return { ok: false, error: `Could not read budgets: ${String(e?.message || e)}` }; }
  const visible = new Map();
  try {
    const keys = all.map((l) => l.issueKey);
    for (let i = 0; i < keys.length; i += 100) for (const it of await deps.jira.bulkFetch(keys.slice(i, i + 100))) visible.set(it.key, it);
  } catch (e) {
    return { ok: false, error: `Jira did not confirm which issues you can see, so nothing is shown. ${String(e?.message || e)}` };
  }
  return { ok: true, all, visible, rows: all.filter((l) => visible.has(l.issueKey)) };
}

// Dashboard (jira:globalPage).
export async function getDashboard(req, deps) {
  const found = await visibleLedgers(deps, deps.listLedgers);
  if (!found.ok) return found;
  const { visible, rows } = found;
  const events = rows
    .flatMap((l) => (l.events || []).map((e) => ({ issueKey: l.issueKey, ...e })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, DASH_EVENTS);
  // Project caps for VISIBLE projects only (a cap for a project the user cannot see is not leaked).
  // A cap-store failure is fail-soft: budgets still show, caps read as unset.
  const capOf = (v) => (Number.isFinite(v) ? v : Number.isFinite(v?.capUsd) ? v.capUsd : null);
  const projectCaps = {};
  try {
    const wanted = [...new Set(rows.map((l) => l.projectKey || projectKeyOf(l.issueKey)).filter(Boolean))];
    if (typeof deps.listProjectCaps === 'function') {
      const all = (await deps.listProjectCaps()) || {};
      for (const pk of wanted) if (capOf(all[pk]) !== null) projectCaps[pk] = capOf(all[pk]);
    } else if (typeof deps.getProjectCap === 'function') {
      for (const pk of wanted) { const c = capOf(await deps.getProjectCap(pk)); if (c !== null) projectCaps[pk] = c; }
    }
  } catch { /* caps unset */ }
  const rules = await rulesFor(deps);
  const ledgerRows = rows.map((l) => ({
    ...withRules(summary(l), l, ...rules),
    forecast: forecast(l),
    projectCapUsd: projectCaps[l.projectKey || projectKeyOf(l.issueKey)] ?? null,
    title: visible.get(l.issueKey).summary || null,
    status: visible.get(l.issueKey).status || null,
  }));
  // Approval queue across visible issues, oldest first: {issueKey, projectKey, id, amountUsd, reason, who, identityVerified, at}.
  const queue = rows
    .flatMap((l) => (l.increaseRequests || []).filter((r) => r.status === 'pending')
      .map((r) => ({ issueKey: l.issueKey, projectKey: l.projectKey || projectKeyOf(l.issueKey), id: r.id, amountUsd: r.amountUsd, reason: r.reason || '', who: r.who, identityVerified: increaseIdentityVerified(r), at: r.at })))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return {
    ok: true,
    ledgers: ledgerRows,
    events,
    queue,
    projectCaps,
    projects: projectTotals(rows, projectCaps),
    receipts: receiptTotals(rows),
    outcomes: outcomeTotals(rows.map((l) => ({ ledger: l, done: isDoneIssue(visible.get(l.issueKey)) }))),
    csv: exportCsv(ledgerRows),
    connect: await getConnectInfo(req, deps),
    secret: await secretStatusFor(deps, req?.context),
    ...(await settingsFor(deps)),
    provider: await providerInfo(deps),
    sample: {
      // Scenario order (over-budget issue first), so a reset puts each role back where it was.
      seededIssueKeys: rows.filter((l) => l.sampleSeed && !l.sampleSeed.demo).sort((a, b) => (a.sampleSeed.planIndex ?? 0) - (b.sampleSeed.planIndex ?? 0)).map((l) => l.issueKey),
      tryIssueKey: rows.find((l) => l.sampleSeed?.planIndex === 0)?.issueKey ?? null,
      demoIssueKey: rows.find((l) => l.sampleSeed?.demo)?.issueKey ?? null,
      hasSampleSpend: rows.some((l) => (l.sampleSpendUsd || 0) > 0),
    },
  };
}

// CSV download data, with the same browse-filtering as the dashboard (never unfiltered ledgers).
export async function getCsvExport(req, deps) {
  const dash = await getDashboard(req, deps);
  if (!dash.ok) return dash;
  return { ok: true, filename: 'burnrate-budgets.csv', csv: dash.csv, rows: dash.ledgers.length };
}


// --- Agent secrets (Setup tab), one per Jira project ---------------------------
// Made in the app. The plaintext lives only in encrypted secret storage, its hash in plain storage for the webtriggers.
// Making, revealing and removing need a site admin (global ADMINISTER, asked as the calling user, fail closed) and a
// verified account. Status never carries the value.
async function isSiteAdmin(deps) {
  if (typeof deps.jira?.canSiteAdmin !== 'function') return false;
  try { return (await deps.jira.canSiteAdmin()) === true; } catch { return false; }
}
// Which projects have a secret is itself a project list, so only a site admin gets it; anyone else learns whether there is any.
async function secretStatusFor(deps, context) {
  let rows = [];
  try { rows = (await deps.secretStore?.list()) || []; } catch { /* shown as none */ }
  const isAdmin = context ? await isSiteAdmin(deps) : false;
  return { configured: rows.length > 0, isAdmin, available: Boolean(deps.secretStore), projects: isAdmin ? rows.map((r) => secretStatus(r.projectKey, r.record)) : [] };
}
export async function getSecretStatus({ context }, deps) {
  return { ok: true, ...(await secretStatusFor(deps, context)) };
}
const SECRET_ADMIN_DENIED = { ok: false, reason: 'Only a site admin can make, reveal or remove an agent secret. Ask a Jira site admin to open Burnrate Setup.' };
const NO_SECRET_STORE = { ok: false, reason: 'Secret storage is not available on this installation.' };
const NEEDS_PROJECT = { ok: false, reason: 'Choose the Jira project the secret is for.' };
const secretGuard = async (payload, context, deps) => {
  if (!verifiedActor(context)) return NO_ACTOR;
  if (!(await isSiteAdmin(deps))) return SECRET_ADMIN_DENIED;
  if (!deps.secretStore) return NO_SECRET_STORE;
  return typeof payload?.projectKey === 'string' && PROJECT_KEY_RE.test(payload.projectKey) ? null : NEEDS_PROJECT;
};
export async function revealInstallSecret({ payload, context }, deps) {
  const stop = await secretGuard(payload, context, deps);
  if (stop) return stop;
  const { projectKey } = payload;
  let record = null;
  let value = null;
  try { record = await deps.secretStore.get(projectKey); value = await deps.secretStore.reveal(projectKey); } catch { /* reported below */ }
  if (!record?.hash) return { ok: false, reason: `No secret has been made for ${projectKey} yet.` };
  if (!value || hashSecret(value) !== record.hash) return { ok: false, reason: 'The stored secret could not be read back, so it was not shown. Make a new one.' };
  return { ok: true, secret: value, projectKey, ...(await secretStatusFor(deps, context)) };
}
export async function removeInstallSecret({ payload, context }, deps) {
  const stop = await secretGuard(payload, context, deps);
  if (stop) return stop;
  try { await deps.secretStore.remove(payload.projectKey); } catch (e) { return { ok: false, reason: `Could not remove the secret: ${String(e?.message || e)}` }; }
  return { ok: true, note: `Removed. Nothing can report cost for ${payload.projectKey} until a new secret is made.`, ...(await secretStatusFor(deps, context)) };
}
// --- Site settings -----------------------------------------------------------
const SETTINGS_ADMIN_DENIED = { ok: false, reason: 'Only a site admin can see or change Burnrate site settings.' };
const NO_SETTINGS = { ok: false, reason: 'Site settings are not available on this installation.' };
export async function getSiteSettings({ context }, deps) {
  if (!verifiedActor(context)) return NO_ACTOR;
  if (!(await isSiteAdmin(deps))) return SETTINGS_ADMIN_DENIED;
  const { settings } = await settingsFor(deps);
  if (settings === undefined) return NO_SETTINGS;
  return settings ? { ok: true, settings } : { ok: false, reason: 'Could not read the site settings. Retry.' };
}
export async function setSiteSettings({ payload, context }, deps) {
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await isSiteAdmin(deps))) return SETTINGS_ADMIN_DENIED;
  if (typeof deps.getSettings !== 'function' || typeof deps.setSettings !== 'function') return NO_SETTINGS;
  const given = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const keys = Object.keys(given).filter((k) => given[k] !== undefined);
  const allowed = { tickets: TICKET_MODES, doneOnError: DONE_ON_ERROR, doneProof: DONE_PROOF, spendProof: SPEND_PROOF, selfConfirm: SELF_CONFIRM };
  if (!keys.length || !keys.every((k) => Object.hasOwn(allowed, k) && allowed[k].includes(given[k]))) {
    return { ok: false, reason: `send ${Object.entries(allowed).map(([k, v]) => `${k} (${v.join(' or ')})`).join(', ')}, nothing else` };
  }
  try {
    if (given.spendProof === 'provider' && !(await deps.provider?.getKey())?.publicKey) return { ok: false, reason: 'Add the provider key first. Without one no receipt can be checked, and nothing could move to Done.' };
    // A setting left out keeps its value, so the current record has to be readable.
    const current = await deps.getSettings();
    await deps.setSettings({
      tickets: given.tickets ?? (current.ticketsRequired ? 'required' : 'optional'),
      doneOnError: given.doneOnError ?? current.doneOnError,
      doneProof: given.doneProof ?? current.doneProof,
      spendProof: given.spendProof ?? current.spendProof,
      selfConfirm: given.selfConfirm ?? current.selfConfirm,
      updatedAt: new Date().toISOString(), updatedBy: actor,
    });
  } catch (e) { return { ok: false, reason: `Could not store the settings: ${String(e?.message || e)}` }; }
  return { ok: true, ...(await settingsFor(deps)) };
}

// The public half of the key that signs provider receipts (src/provider.js). null takes it off, which also ends strict
// verification: with no key it would refuse every issue.
export async function setProviderKey({ payload, context }, deps) {
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await isSiteAdmin(deps))) return { ok: false, reason: 'Only a site admin can change the provider key.' };
  if (!deps.provider?.setKey) return { ok: false, reason: 'Provider receipts are not available on this installation.' };
  const given = payload?.publicKey;
  if (given !== null && !isPublicKey(given)) return { ok: false, reason: 'Paste the line that starts with brk_, as printed by provider-receipt.mjs new-key. The private key stays on your server.' };
  try {
    if (given === null) {
      const off = await setSiteSettings({ payload: { spendProof: 'reported' }, context }, deps);
      if (!off.ok) return off;
    }
    await deps.provider.setKey(given === null ? null : keyRecord(given, actor));
  } catch (e) { return { ok: false, reason: `Could not store the key: ${String(e?.message || e)}` }; }
  return { ok: true, provider: await providerInfo(deps) };
}
// For Setup: whether a key is set and how far its receipts reach. Absent when not wired, null when unreadable.
async function providerInfo(deps) {
  if (typeof deps.getProviderCoverage !== 'function') return undefined;
  try { return await deps.getProviderCoverage(); } catch { return null; }
}

// A new install requires spend tickets. New means: no agent secret before and no settings record. Anything unreadable is not
// proof of that, so nothing is written then.
async function startStrict(deps, actor) {
  if (typeof deps.getSettings !== 'function' || typeof deps.setSettings !== 'function') return;
  try {
    if ((await deps.getSettings()).explicit) return;
    await deps.setSettings({ tickets: 'required', doneOnError: 'block', doneProof: 'agent-touched', spendProof: 'reported', selfConfirm: 'refuse', updatedAt: new Date().toISOString(), updatedBy: actor });
  } catch (e) { console.log('Burnrate could not set the new-install settings', String(e)); }
}

// Make a project's secret, or replace it: the old one stops working the moment the new hash lands. The value is returned once.
export async function rotateInstallSecret({ payload, context }, deps) {
  const stop = await secretGuard(payload, context, deps);
  if (stop) return stop;
  const actor = verifiedActor(context);
  const { projectKey } = payload;
  const store = deps.secretStore;
  let previous = null;
  let first = false;
  try { previous = await store.get(projectKey); first = !(await store.list()).length; } catch { /* not known to be new */ }
  const secret = generateInstallSecret(projectKey);
  try { await store.put(projectKey, secret, secretRecord(secret, actor, new Date().toISOString(), previous?.hash ? previous : null)); }
  catch (e) { return { ok: false, reason: `Could not store the new secret: ${String(e?.message || e)}` }; }
  if (first) await startStrict(deps, actor);
  return {
    ok: true, secret, projectKey, rotated: Boolean(previous?.hash),
    note: previous?.hash
      ? `Replaced: the previous secret for ${projectKey} no longer works. Run the setup line again where agents work.`
      : `Made. It works for issues in ${projectKey} and nothing else. The setup line below asks for it.`,
    ...(await secretStatusFor(deps, context)),
  };
}

// --- One-click labelled sample (real KVS writes, reversible) -----------------
// Seeds the SAMPLE scenario onto up to three real issues the admin can see
// (newest browsable first — a judge's just-created issue — or payload.issueKeys). Project-admin per issue,
// refuses ledgers with real spend, idempotent per issue. Clear/reset removes
// exactly the sample layer. See seedSampleLedger in budget.js.
const candidateKeys = (payload) => (Array.isArray(payload?.issueKeys)
  ? [...new Set(payload.issueKeys.filter((k) => typeof k === 'string' && ISSUE_KEY_RE.test(k)))]
  : null);
export async function seedSampleData({ payload, context }, deps) {
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  let candidates = candidateKeys(payload);
  if (!candidates) {
    if (typeof deps.jira?.listRecentIssues !== 'function') {
      return { ok: false, reason: 'No issue to seed: pass issueKeys, or create an issue in Jira first and retry.' };
    }
    try { candidates = (await deps.jira.listRecentIssues(10)).map((i) => i?.key).filter((k) => typeof k === 'string' && ISSUE_KEY_RE.test(k)); }
    catch (e) { return { ok: false, reason: `Jira did not list issues to seed (${String(e?.message || e)}). Create an issue first, then retry.` }; }
  }
  if (!candidates.length) return { ok: false, reason: 'No Jira issue found to seed. Create an issue first (any project), then click Seed sample again.' };
  const seeded = [];
  const skipped = [];
  for (const issueKey of candidates) {
    if (seeded.length >= 3) break;
    if (!(await may(deps, 'canAdmin', issueKey))) { skipped.push({ issueKey, reason: 'needs project admin on this issue' }); continue; }
    const out = await mutate(deps, issueKey, (l) => seedSampleLedger(l, seeded.length, actor));
    if (out.ok) seeded.push({ issueKey, role: out.role || null, alreadySeeded: Boolean(out.alreadySeeded), verdict: out.verdict, budgetUsd: out.budgetUsd, spentUsd: out.spentUsd, pendingIncreases: out.pendingIncreases });
    else skipped.push({ issueKey, reason: out.reason });
  }
  if (!seeded.length) {
    return { ok: false, reason: `Sample was not seeded: ${skipped.map((x) => `${x.issueKey} (${x.reason})`).join('; ') || 'no eligible issue'}.`, skipped };
  }
  return {
    ok: true, seeded, skipped,
    note: 'SAMPLE data written to the ledger, badged SAMPLE everywhere; no Jira comment is posted. Try the checks (reserve + Done refused, agent stop denied), approve the pending SAMPLE increase, try again (all pass), then clear the sample.',
  };
}
export async function clearSampleData({ payload, context }, deps) {
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  let candidates = candidateKeys(payload);
  if (!candidates) {
    if (typeof deps.listLedgers !== 'function') return { ok: false, reason: 'Pass issueKeys to clear.' };
    try { candidates = (await deps.listLedgers()).filter((l) => !l.sampleSeed?.demo && (l.sampleSeed || (l.sampleSpendUsd || 0) > 0)).map((l) => l.issueKey); }
    catch (e) { return { ok: false, reason: `Could not read budgets: ${String(e?.message || e)}` }; }
  }
  const cleared = [];
  const skipped = [];
  for (const issueKey of candidates) {
    if (!(await may(deps, 'canAdmin', issueKey))) { skipped.push({ issueKey, reason: 'needs project admin on this issue' }); continue; }
    const out = await mutate(deps, issueKey, (l) => clearSampleLedger(l, actor));
    if (out.ok) cleared.push({ issueKey, cleared: Boolean(out.cleared), clearedSampleUsd: out.clearedSampleUsd || 0, budgetRestored: Boolean(out.budgetRestored) });
    else skipped.push({ issueKey, reason: out.reason });
  }
  return { ok: true, cleared, skipped, note: cleared.some((c) => c.cleared) ? 'Sample data cleared; pre-seed budgets restored where they were untouched.' : 'No sample data to clear.' };
}
// The three gates, tryable from the panel and dashboard: refused/denied while
// over budget, passing/allowed after a person approves. All are DRY RUNS and
// read-only: (1) reserve — the real reserve_budget tool for $0.50, on a copy of
// the ledger; (2) done — the validator's own decision (doneDecision), on a copy;
// (3) hook — the PreToolUse hook's over-budget rule (issue verdict + project
// cap, same inputs get_budget reports to the hook), on a copy. None writes a
// ledger, stamps gateSeenAt, records a stop or posts a comment. The Done one
// is not a Jira transition, so it can never make the gate read as attached; a
// real hook denial additionally writes the stop record via burnrate/stop.
export const TRY_RESERVE_USD = 0.5;
export const TRY_HOOK_TOOL = 'Bash';
export async function trySampleRefusal({ payload, context }, deps) {
  const issueKey = queueIssueKey(payload) || issueKeyOf(context) || null;
  if (!issueKey) return { ok: false, reason: 'issueKey must look like BURN-1' };
  const kind = ['done', 'hook'].includes(payload?.kind) ? payload.kind : 'reserve';
  if (typeof deps.jira?.canBrowse === 'function' && !(await may(deps, 'canBrowse', issueKey))) return NO_ACCESS;
  const copy = JSON.parse(JSON.stringify(await deps.load(issueKey)));
  const doneGate = summary(copy).doneGate;
  if (kind === 'hook') {
    const { project } = await loadProjectCapInfo(deps, issueKey, copy);
    const s = summary(copy, project);
    const projectOver = Boolean(project && (project.projectOverCap || project.projectCommittedUsd > project.projectCapUsd + 1e-9));
    const denied = s.verdict === 'over' || s.verdict === 'unconfigured' || projectOver;
    return {
      ok: true, kind, issueKey, dryRun: true, refused: denied, denied, verdict: s.verdict,
      tool: TRY_HOOK_TOOL, spentUsd: s.spentUsd, budgetUsd: s.budgetUsd,
      reason: denied
        ? `Agent stopped before ${TRY_HOOK_TOOL} — ${fmtUsd(s.spentUsd)} of ${fmtUsd(s.budgetUsd)} spent${s.heldUsd > 0 ? `, and another ${fmtUsd(s.heldUsd)} reported ${heldPhrase(s)}` : ''}. The hook denies the next tool call while ${s.verdict === 'unconfigured' ? 'no budget is set' : projectOver && s.verdict !== 'over' ? 'the project cap is exhausted' : 'the issue is over budget'}; a real denial records this stop on the issue.`
        : `Agent allowed before ${TRY_HOOK_TOOL} — ${fmtUsd(s.spentUsd)} of ${fmtUsd(s.budgetUsd)} spent, so the hook lets the tool call through (normal permission prompts still apply).`,
      note: 'Dry run: the hook rule on a copy of the ledger. Nothing was written; a real denial also POSTs the stop record to burnrate/stop so the panel and dashboard show it.',
    };
  }
  if (kind === 'done') {
    const rules = await doneRulesOf(deps);
    const { decision, error } = await checkDone(copy, deps, rules);
    const blocked = Boolean(error) && rules.doneOnError !== 'allow';
    const passes = error
      ? 'Burnrate could not check this, and this site lets Done through when that happens.'
      : `No Burnrate rule refuses ${issueKey}, so Burnrate would let Done through.`;
    return {
      ok: true, kind, issueKey, dryRun: true, refused: decision.refused || blocked, verdict: decision.verdict, code: decision.code, doneGate,
      reason: decision.refused ? decision.message : blocked ? cannotCheckMessage(issueKey) : passes,
      note: `Dry run: the validator rule on a copy of the ledger. Nothing was written and no Jira transition ran.${doneGate === 'attached' ? '' : ' Jira enforces it once an admin attaches the validator to Done.'}`,
    };
  }
  // The same tool an agent calls, project cap included; save is a no-op on the copy.
  const res = await callTool('reserve_budget', { issueKey, amountUsd: TRY_RESERVE_USD }, {
    load: async () => copy, save: async () => {}, listLedgers: deps.listLedgers, getProjectCap: deps.getProjectCap,
  }, 'sample-agent', { projectKey: projectKeyOf(issueKey) });
  const out = JSON.parse(res.content[0].text);
  return {
    ok: true, kind, issueKey, dryRun: true, refused: out.ok !== true, attemptedUsd: TRY_RESERVE_USD,
    reason: out.ok === true ? `${fmtUsd(TRY_RESERVE_USD)} fits the unreserved remainder, so the agent could reserve it (${fmtUsd(out.remainingUsd)} would be left).` : out.reason,
    note: 'Dry run: the real reserve_budget tool on a copy of the ledger. Nothing was reserved, spent or written.',
  };
}

export const resolverFns = { getLedger, setBudget, approve, reject, approveForIssue, rejectForIssue, setProjectCap, releaseReservation, confirmSpend, confirmForIssue, setProviderKey, getConnectInfo, getDashboard, getCsvExport, getSecretStatus, revealInstallSecret, rotateInstallSecret, removeInstallSecret, seedSampleData, clearSampleData, trySampleRefusal, getSiteSettings, setSiteSettings };

// --- Workflow validator: the Done rule (src/done.js), plus the record that it ran.
// Refused, in this order: over budget; project over its AI cap and an agent worked here; the stored record does not match
// its signature; an agent reservation with no reported cost; cost held for lack of a ticket; cost counted with no ticket
// behind it; no receipt at all. So a deleted hook or silent telemetry is refused for what is missing, in Jira, whatever
// the developer's machine did. A person's confirmation in the panel answers the last five.
// When Burnrate cannot check (load, lock, key, save or project-cap failure) it refuses too, unless a site admin chose
// 'allow'. A ledger already read and refused stays refused either way. If Forge itself does not run this function,
// nothing here applies: that is outside the app's control.
// Recording gateSeenAt goes through transact like every mutation, so the validator can never clobber spend that landed
// concurrently. Exact-budget rule (see verdict): spent AT the budget refuses Done, same as the hook denies.
export async function validate(args, deps) {
  const issueKey = args?.issue?.key;
  if (typeof issueKey !== 'string' || !ISSUE_KEY_RE.test(issueKey)) {
    return { result: false, errorMessage: 'Burnrate was not told which issue this is, so it cannot check its AI budget and refuses. This validator belongs on a transition of an existing issue, such as Done, not on Create.' };
  }
  const rules = await doneRulesOf(deps); // read while the store answers, so the catch path has them
  let seen = null;
  try {
    let checkError = null;
    const out = await mutate(deps, issueKey, async (l) => {
      const ranAt = new Date().toISOString();
      if (!l.gateSeenAt) l.gateSeenAt = ranAt;
      l.gateLastSeenAt = ranAt; // every run, so the UI can say when the gate last ran
      syncOverBudget(l); // stamp the crossing if spend landed before this field existed
      const checked = await checkDone(l, deps, rules);
      checkError = checked.error;
      seen = { ...checked.decision, issueKey, sampleSeed: l.sampleSeed, overBudgetAt: l.overBudgetAt, overBudgetCommentedAt: l.overBudgetCommentedAt };
      return seen.refused ? { result: false, errorMessage: seen.message } : { result: true };
    });
    if (checkError) throw checkError; // after the write, so the gate is still recorded as run
    if (seen?.verdict === 'over') {
      // One Jira comment per crossing, fail-soft: it never changes the validator verdict.
      const commented = await notifyOverBudget(deps, seen);
      if (commented && typeof deps.claimOverComment !== 'function') {
        try { await mutate(deps, issueKey, (l) => { l.overBudgetCommentedAt = seen.overBudgetCommentedAt; }); } catch { /* stamp is best-effort */ }
      }
    }
    return out;
  } catch (e) {
    if (seen?.refused) return { result: false, errorMessage: seen.message };
    if (rules.doneOnError !== 'allow') {
      console.log('Burnrate validator could not check, refusing the transition', String(e));
      return { result: false, errorMessage: cannotCheckMessage(issueKey) };
    }
    console.log('Burnrate validator could not check, allowing the transition as this site is set to', String(e));
    return { result: true, warning: 'Burnrate gate unavailable; transition allowed.' };
  }
}
