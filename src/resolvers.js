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
//   secretStore?: { getRecord(), getSecretValue(), put(secret, record), envConfigured }  per-install secret (src/secret.js)
//   getSettings?() -> {ticketsRequired, doneOnError, explicit}   site settings (src/settings.js); throws when unreadable
//   setSettings?(record)                                          stores {tickets, doneOnError, updatedAt, updatedBy}
// }
import { callTool, loadProjectCapInfo, ISSUE_KEY_RE } from './mcp.js';
import { summary, verdict, isBudgetSet, fmtUsd, setBudget as applyBudget, approveIncrease, rejectIncrease, release, seedSampleLedger, clearSampleLedger, forecast, projectTotals, receiptTotals, outcomeTotals, refusal, projectKeyOf, exportCsv, syncOverBudget, isGenericIdentity, increaseIdentityVerified, holdsSample, confirmSpend as applyConfirm, unreportedReservations, isAgentReservation, DEFAULT_BUDGET_USD, MAX_PROJECT_CAP_USD, heldUsd, heldPhrase } from './budget.js';
import { TICKET_MODES, DONE_ON_ERROR } from './settings.js';
import { generateInstallSecret, hashSecret, secretRecord, secretStatus } from './secret.js';
import { mutate } from './transact.js';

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
const verifiedActor = (context) => {
  const id = accountIdOf(context);
  return id && !isGenericIdentity(id) ? id : null;
};
const NO_ACTOR = { ok: false, reason: 'This needs a verified Jira account; no account identity was provided, so it was refused.' };

// Who counts as "project admin" everywhere in Burnrate, from Jira's mypermissions answer: the project's own
// administrators, or a Jira administrator who can see the project (they can make themselves project admin at any
// moment, so refusing them protected nothing). A Jira admin the project is hidden from stays refused.
export const budgetAdmin = (p) => p?.ADMINISTER_PROJECTS?.havePermission === true
  || (p?.ADMINISTER?.havePermission === true && p?.BROWSE_PROJECTS?.havePermission === true);

// Fail closed: any error or a missing answer means "no".
async function may(deps, fn, issueKey) {
  try { return (await deps.jira[fn](issueKey)) === true; } catch { return false; }
}
const mayEdit = (deps, k) => may(deps, 'canEdit', k);
const READS = new Set(['get_budget', 'spend_report']);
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
    const allowed = await may(deps, READS.has(name) ? 'canBrowse' : 'canEdit', issueKey);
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
  const heldOnly = held > 0 && ledger.budgetSet !== false && ledger.spentUsd < ledger.budgetUsd;
  const ask = heldOnly
    ? `A person can confirm the spend: open the Burnrate panel on ${ledger.issueKey} and choose Confirm spend. If it is still over budget after that, a human must approve a budget increase before this issue can move to Done.`
    : 'A human must approve a budget increase in the Burnrate panel before this issue can move to Done.';
  const ok = await notify(deps, ledger.issueKey,
    (ledger.budgetUsd === 0 && ledger.budgetSet && !(ledger.spentUsd > 0) && !(held > 0)
      ? `Burnrate: the AI budget on ${ledger.issueKey} is ${fmtUsd(0)}, so an agent may not spend on it. `
      : `Burnrate: ${ledger.issueKey} is over its AI budget — spent ${fmtUsd(ledger.spentUsd)} of ${fmtUsd(ledger.budgetUsd)}${unticketed}. `) +
    ask);
  if (ok && typeof deps.claimOverComment !== 'function') ledger.overBudgetCommentedAt = new Date().toISOString();
  return ok;
}

const denied = async (deps, issueKey) => {
  try { return { ok: false, reason: 'You need the Edit issues permission on this issue to do that.', ...summary(await deps.load(issueKey)) }; }
  catch { return { ok: false, reason: 'You need the Edit issues permission on this issue to do that.' }; }
};
const noIssue = { ok: false, reason: 'No issue in context.' };

export async function getLedger({ context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  // Defense in depth: the panel context implies the user is viewing the issue, but verify
  // Browse as the caller when the check is wired (production always wires it; the local
  // harness has no Jira and omits it).
  if (typeof deps.jira?.canBrowse === 'function' && !(await may(deps, 'canBrowse', issueKey))) return NO_ACCESS;
  const l = await deps.load(issueKey);
  const { project } = await loadProjectCapInfo(deps, issueKey, l); // fail-soft here: panel still shows the issue budget
  const s = summary(l, project);
  // Whether the caller is the one who confirmed is worked out here, so the summary itself names no account.
  const by = (l.confirmations || []).at(-1)?.by;
  const lastConfirmation = s.lastConfirmation && { ...s.lastConfirmation, byYou: Boolean(by) && by === accountIdOf(context) };
  return { ...s, lastConfirmation, events: (l.events || []).slice(-PANEL_EVENTS), increaseRequests: (l.increaseRequests || []).slice(-20) };
}

export async function setBudget({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await mayEdit(deps, issueKey))) return denied(deps, issueKey);
  const admin = typeof deps.jira?.canAdmin === 'function' ? await may(deps, 'canAdmin', issueKey) : false;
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
  const admin = typeof deps.jira?.canAdmin === 'function' ? await may(deps, 'canAdmin', issueKey) : false;
  const { project, error: capError } = await loadProjectCapInfo(deps, issueKey);
  if (capError) return { ok: false, reason: 'Could not verify the project cap, so approving was refused rather than risk passing the cap. Retry.' };
  const out = await mutate(deps, issueKey, (l) => approveIncrease(l, payload?.id || payload?.requestId, approver, payload?.amountUsd, { approverIsAdmin: admin, project }));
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

// Human-only: a person says what unreported work cost. Panel only; not reachable from MCP, rovo:mcp or a webtrigger.
export async function confirmSpend({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await mayEdit(deps, issueKey))) return denied(deps, issueKey);
  return mutate(deps, issueKey, (l) => applyConfirm(l, { amountUsd: payload?.amountUsd, note: payload?.note }, actor));
}

// Current settings for a payload, without who changed them. Absent when not wired; null when unreadable.
async function settingsFor(deps) {
  if (typeof deps.getSettings !== 'function') return {};
  try {
    const { ticketsRequired, doneOnError, explicit } = await deps.getSettings();
    return { settings: { ticketsRequired: ticketsRequired === true, doneOnError, explicit: explicit === true } };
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
const isDoneIssue = (it) => (it?.statusCategory ? it.statusCategory === 'done' : it?.status === 'Done');

// Dashboard (jira:globalPage). PRIVACY: a ledger is only returned when Jira (as the calling user) returns that issue from
// bulkfetch, i.e. the user can browse it. If that call fails the whole call fails: never unfiltered data.
export async function getDashboard(req, deps) {
  let ledgers;
  try { ledgers = (await deps.listLedgers()).slice(0, MAX_LEDGERS); } catch (e) { return { ok: false, error: `Could not read budgets: ${String(e?.message || e)}` }; }
  const visible = new Map();
  try {
    const keys = ledgers.map((l) => l.issueKey);
    for (let i = 0; i < keys.length; i += 100) for (const it of await deps.jira.bulkFetch(keys.slice(i, i + 100))) visible.set(it.key, it);
  } catch (e) {
    return { ok: false, error: `Jira did not confirm which issues you can see, so nothing is shown. ${String(e?.message || e)}` };
  }
  const rows = ledgers.filter((l) => visible.has(l.issueKey));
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
  const ledgerRows = rows.map((l) => ({
    ...summary(l),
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
    sample: {
      // Scenario order (over-budget issue first), so a reset puts each role back where it was.
      seededIssueKeys: rows.filter((l) => l.sampleSeed).sort((a, b) => (a.sampleSeed.planIndex ?? 0) - (b.sampleSeed.planIndex ?? 0)).map((l) => l.issueKey),
      tryIssueKey: rows.find((l) => l.sampleSeed?.planIndex === 0)?.issueKey ?? null,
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


// --- Per-install secret (Setup tab) ------------------------------------------
// Generated in-app, plaintext only in KVS secret storage (encrypted at rest),
// hash record in plain KVS for the webtriggers. Reveal/rotate are site-admin
// only (global ADMINISTER, checked as the calling user, fail closed) and need
// a verified principal. Status never carries the value.
async function isSiteAdmin(deps) {
  if (typeof deps.jira?.canSiteAdmin !== 'function') return false;
  try { return (await deps.jira.canSiteAdmin()) === true; } catch { return false; }
}
async function secretStatusFor(deps, context) {
  const store = deps.secretStore;
  const envConfigured = typeof store?.envConfigured === 'function' ? Boolean(store.envConfigured()) : Boolean(store?.envConfigured);
  let record = null;
  let revealable = false;
  if (store && typeof store.getRecord === 'function') {
    try { record = await store.getRecord(); } catch { record = null; }
    // Not decrypted on every dashboard load: reveal verifies the hash then.
    revealable = Boolean(record?.hash) && typeof store.getSecretValue === 'function';
  }
  return { ...secretStatus(record, { envConfigured, revealable }), isAdmin: context ? await isSiteAdmin(deps) : false, available: Boolean(store) };
}
export async function getSecretStatus({ context }, deps) {
  return { ok: true, ...(await secretStatusFor(deps, context)) };
}
const SECRET_ADMIN_DENIED = { ok: false, reason: 'Only a site admin can reveal or rotate the install secret. Ask a Jira site admin to open Burnrate Setup.' };
export async function revealInstallSecret({ context }, deps) {
  if (!verifiedActor(context)) return NO_ACTOR;
  if (!(await isSiteAdmin(deps))) return SECRET_ADMIN_DENIED;
  const store = deps.secretStore;
  if (!store) return { ok: false, reason: 'Install-secret storage is not available on this installation.' };
  let record = null;
  let value = null;
  try { record = await store.getRecord(); value = await store.getSecretValue(); } catch { /* reported below */ }
  if (!record?.hash) {
    return { ok: false, reason: 'No in-app secret has been generated yet. Generate one here, then paste it into Claude Code. (A BURNRATE_SECRET Forge variable, if set, cannot be revealed from the app.)' };
  }
  if (!value || hashSecret(value) !== record.hash) {
    return { ok: false, reason: 'The stored secret could not be read back (hash mismatch), so it was not shown. Rotate to generate a fresh one.' };
  }
  return { ok: true, secret: value, ...(await secretStatusFor(deps, context)) };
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
  const allowed = { tickets: TICKET_MODES, doneOnError: DONE_ON_ERROR };
  if (!keys.length || !keys.every((k) => Object.hasOwn(allowed, k) && allowed[k].includes(given[k]))) {
    return { ok: false, reason: `send tickets (${TICKET_MODES.join(' or ')}) and/or doneOnError (${DONE_ON_ERROR.join(' or ')}), nothing else` };
  }
  try {
    // A setting left out keeps its value, so the current record has to be readable.
    const current = await deps.getSettings();
    await deps.setSettings({
      tickets: given.tickets ?? (current.ticketsRequired ? 'required' : 'optional'),
      doneOnError: given.doneOnError ?? current.doneOnError,
      updatedAt: new Date().toISOString(), updatedBy: actor,
    });
  } catch (e) { return { ok: false, reason: `Could not store the settings: ${String(e?.message || e)}` }; }
  return { ok: true, ...(await settingsFor(deps)) };
}

// A new install starts strict. New means: no in-app secret before, none from a Forge variable, and no settings record.
// Anything unreadable is not proof of that, so nothing is written then.
async function startStrict(deps, actor) {
  if (typeof deps.getSettings !== 'function' || typeof deps.setSettings !== 'function') return;
  try {
    if ((await deps.getSettings()).explicit) return;
    await deps.setSettings({ tickets: 'required', doneOnError: 'allow', updatedAt: new Date().toISOString(), updatedBy: actor });
  } catch (e) { console.log('Burnrate could not set the new-install settings', String(e)); }
}

// Generate (first time) or rotate: the old in-app secret stops working the
// moment the new hash lands. The new value is returned once to the admin UI.
export async function rotateInstallSecret({ context }, deps) {
  const actor = verifiedActor(context);
  if (!actor) return NO_ACTOR;
  if (!(await isSiteAdmin(deps))) return SECRET_ADMIN_DENIED;
  const store = deps.secretStore;
  if (!store || typeof store.put !== 'function') return { ok: false, reason: 'Install-secret storage is not available on this installation.' };
  let previous = null;
  let readable = true;
  try { previous = await store.getRecord(); } catch { previous = null; readable = false; }
  const secret = generateInstallSecret();
  const record = secretRecord(secret, actor, new Date().toISOString(), previous?.hash ? previous : null);
  try { await store.put(secret, record); }
  catch (e) { return { ok: false, reason: `Could not store the new secret: ${String(e?.message || e)}` }; }
  const envConfigured = typeof store.envConfigured === 'function' ? Boolean(store.envConfigured()) : Boolean(store.envConfigured);
  if (readable && !previous?.hash && !envConfigured) await startStrict(deps, actor);
  return {
    ok: true, secret, rotated: Boolean(previous?.hash),
    note: previous?.hash
      ? 'Rotated: the previous in-app secret no longer works. Update Claude Code (telemetry header, fallback MCP header, hook env) with the new value.'
      : 'Generated. Paste it into Claude Code (telemetry header, fallback MCP header, hook env) — Setup shows exactly where.',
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
    try { candidates = (await deps.listLedgers()).filter((l) => l.sampleSeed || (l.sampleSpendUsd || 0) > 0).map((l) => l.issueKey); }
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
    const { decision, capError } = await checkDone(copy, deps);
    const blocked = Boolean(capError) && (await doneOnErrorOf(deps)) === 'block';
    const passes = capError
      ? 'Burnrate could not check the project cap, and this site lets Done through when that happens.'
      : `No Burnrate rule refuses ${issueKey}, so Burnrate would let Done through.`;
    return {
      ok: true, kind, issueKey, dryRun: true, refused: decision.refused || blocked, verdict: decision.verdict, code: decision.code, doneGate,
      reason: decision.refused ? decision.message : blocked ? blockedMessage(issueKey) : passes,
      note: `Dry run: the validator rule on a copy of the ledger. Nothing was written and no Jira transition ran.${doneGate === 'attached' ? '' : ' Jira enforces it once an admin attaches the validator to Done.'}`,
    };
  }
  // The same tool an agent calls, project cap included; save is a no-op on the copy.
  const res = await callTool('reserve_budget', { issueKey, amountUsd: TRY_RESERVE_USD }, {
    load: async () => copy, save: async () => {}, listLedgers: deps.listLedgers, getProjectCap: deps.getProjectCap,
  }, 'sample-agent');
  const out = JSON.parse(res.content[0].text);
  return {
    ok: true, kind, issueKey, dryRun: true, refused: out.ok !== true, attemptedUsd: TRY_RESERVE_USD,
    reason: out.ok === true ? `${fmtUsd(TRY_RESERVE_USD)} fits the unreserved remainder, so the agent could reserve it (${fmtUsd(out.remainingUsd)} would be left).` : out.reason,
    note: 'Dry run: the real reserve_budget tool on a copy of the ledger. Nothing was reserved, spent or written.',
  };
}

export const resolverFns = { getLedger, setBudget, approve, reject, approveForIssue, rejectForIssue, setProjectCap, releaseReservation, confirmSpend, getConnectInfo, getDashboard, getCsvExport, getSecretStatus, revealInstallSecret, rotateInstallSecret, seedSampleData, clearSampleData, trySampleRefusal, getSiteSettings, setSiteSettings };

// --- Workflow validator: the Done rule.
// Refused, in this order, while the issue is over budget; while its project is over its AI cap and an agent worked on
// the issue; while an agent reservation has no reported cost; while spend reported without a valid ticket waits for a
// person. When Burnrate cannot check (load, lock or project-cap failure) the site setting doneOnError decides: 'allow'
// (default, so a Burnrate outage does not freeze Jira) or 'block'. A ledger already read and refused stays refused in
// both. If Forge itself does not run this function, nothing here applies: that is outside the app's control.
// Recording gateSeenAt goes through transact like every mutation, so the validator can never clobber spend that landed
// concurrently. Exact-budget rule (see verdict): spent AT the budget refuses Done, same as the hook denies.
// Sample money can hold a real issue at Done, so the refusal says how to undo that.
const sampleTail = (seen) => (seen.sampleSpendUsd > 0
  ? ` This includes ${fmtUsd(seen.sampleSpendUsd)} of SAMPLE data: clear the sample in the Burnrate panel to remove it.` : '');
const overMessage = (issueKey, seen) => `${overReason(issueKey, seen)}${sampleTail(seen)}`;
const heldNote = (seen) => (heldUsd(seen) > 0 ? `, and another ${fmtUsd(heldUsd(seen))} was reported ${heldPhrase(seen)}` : '');
const overReason = (issueKey, seen) => (seen.budgetSet === false
  ? `Burnrate: ${issueKey} has spent ${fmtUsd(seen.spentUsd)} with no AI budget set${heldNote(seen)}. A human must set a budget in the Burnrate panel before this can move on.`
  : `Burnrate: ${issueKey} has spent ${fmtUsd(seen.spentUsd)} of its ${fmtUsd(seen.budgetUsd)} AI budget${heldNote(seen)}. A human must approve a budget increase in the Burnrate panel before this can move on.`);
const capMessage = (issueKey, p) => `Burnrate: project ${p.projectKey} has spent ${fmtUsd(p.projectSpentUsd)} of its ${fmtUsd(p.projectCapUsd)} AI cap${p.projectHeldUsd > 0 ? ` (and another ${fmtUsd(p.projectHeldUsd)} is held)` : ''}, so ${issueKey} cannot move on. A project admin must raise the cap in the Burnrate dashboard.`;
const confirmHere = (issueKey) => `Open the Burnrate panel on ${issueKey} and choose Confirm spend.`;
const heldSentence = (seen) => `An agent reported ${fmtUsd(heldUsd(seen))} here ${heldPhrase(seen)}. A person must confirm.`;
const blockedMessage = (issueKey) => `Burnrate could not check the AI budget of ${issueKey}, and this site is set to block when that happens. Try again, or ask a Jira site admin to change it in Burnrate Setup.`;

// The Done rule itself, no writes: shared by the workflow validator and the dry run, so what the panel shows is what
// Jira would be told. ctx.project = projectCapInfo for this ledger, or null when there is no cap.
export function doneDecision(l, ctx = {}) {
  const seen = {
    issueKey: l.issueKey, verdict: verdict(l), spentUsd: l.spentUsd,
    budgetUsd: isBudgetSet(l) ? l.budgetUsd : 0, budgetSet: isBudgetSet(l), sampleSpendUsd: l.sampleSpendUsd || 0,
    held: (l.held || []).map((h) => ({ code: h.code, usd: h.usd })),
  };
  const held = heldUsd(seen);
  const unreported = unreportedReservations(l).length > 0;
  const project = ctx.project;
  const worked = seen.spentUsd > 0 || held > 0 || (l.reservations || []).some(isAgentReservation);
  // Over only because of held money: confirming it, not raising the budget, is what a person has to do first.
  const heldOnly = seen.verdict === 'over' && seen.budgetSet && held > 0 && seen.spentUsd < seen.budgetUsd;
  let code = null;
  let message = null;
  if (seen.verdict === 'over' && !heldOnly) [code, message] = ['OVER_BUDGET', overMessage(l.issueKey, seen)];
  else if (!heldOnly && project?.projectOverCap && worked) [code, message] = ['PROJECT_CAP', `${capMessage(l.issueKey, project)}${sampleTail(seen)}`];
  else if (!heldOnly && unreported) {
    code = 'UNREPORTED_SPEND';
    message = ['An agent reserved budget here, but no cost was reported. A person must confirm.', held > 0 ? heldSentence(seen) : null, confirmHere(l.issueKey)].filter(Boolean).join(' ');
  } else if (held > 0) [code, message] = ['HELD_SPEND', `${heldSentence(seen)} ${confirmHere(l.issueKey)}`];
  return { ...seen, refused: code !== null, code, message };
}

// The decision with the project cap read for this ledger. capError: the cap is set up but could not be read, and nothing
// already on the ledger refuses, so this check could not be completed.
async function checkDone(l, deps) {
  const { project, error } = await loadProjectCapInfo(deps, l.issueKey, l);
  const decision = doneDecision(l, { project });
  return { decision, capError: decision.refused ? null : error };
}

// The setting as this running instance last read it, per deps. The store that holds it is the one most likely to have
// failed, so an unreadable setting falls back to that, and to 'allow' only if it was never read here (a documented limit).
const lastDoneOnError = new WeakMap();
async function doneOnErrorOf(deps) {
  try {
    if (typeof deps.getSettings === 'function') {
      const mode = (await deps.getSettings())?.doneOnError === 'block' ? 'block' : 'allow';
      lastDoneOnError.set(deps, mode);
      return mode;
    }
  } catch { /* fall back */ }
  return lastDoneOnError.get(deps) || 'allow';
}

export async function validate(args, deps) {
  const issueKey = args?.issue?.key;
  if (typeof issueKey !== 'string' || !ISSUE_KEY_RE.test(issueKey)) return { result: true };
  await doneOnErrorOf(deps); // read while the store answers, so the catch path has it
  let seen = null;
  try {
    let capError = null;
    const out = await mutate(deps, issueKey, async (l) => {
      const ranAt = new Date().toISOString();
      if (!l.gateSeenAt) l.gateSeenAt = ranAt;
      l.gateLastSeenAt = ranAt; // every run, so the UI can say when the gate last ran
      syncOverBudget(l); // stamp the crossing if spend landed before this field existed
      const checked = await checkDone(l, deps);
      capError = checked.capError;
      seen = { ...checked.decision, issueKey, sampleSeed: l.sampleSeed, overBudgetAt: l.overBudgetAt, overBudgetCommentedAt: l.overBudgetCommentedAt };
      return seen.refused ? { result: false, errorMessage: seen.message } : { result: true };
    });
    if (capError) throw capError; // after the write, so the gate is still recorded as run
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
    if ((await doneOnErrorOf(deps)) === 'block') {
      console.log('Burnrate validator error, blocking transition as this site is set to', String(e));
      return { result: false, errorMessage: blockedMessage(issueKey) };
    }
    console.log('Burnrate validator error, allowing transition', String(e));
    return { result: true, warning: 'Burnrate gate unavailable; transition allowed.' };
  }
}
