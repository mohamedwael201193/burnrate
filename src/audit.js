// Two read-only views outside the app's own pages: the Jira dashboard gadget and the Confluence macro.
// Both show only issues Jira returns for the person looking (visibleLedgers), name no account, and can change nothing.
import { fmtUsd, projectCapInfo, projectKeyOf, projectTotals, summary } from './budget.js';
import { doneDecision, doneRulesOf, providerFor } from './done.js';
import { statusOf } from './property.js';
import { isDoneIssue, visibleLedgers } from './resolvers.js';

const MAX_ROWS = 50;
const capOf = (v) => (Number.isFinite(v) ? v : Number.isFinite(v?.capUsd) ? v.capUsd : null);
async function capsFor(deps, rows) {
  const caps = {};
  for (const pk of new Set(rows.map((l) => projectKeyOf(l.issueKey)).filter(Boolean))) {
    const cap = capOf(await deps.getProjectCap(pk));
    if (cap !== null) caps[pk] = cap;
  }
  return caps;
}
// What Done would say per issue. The project's sum counts every ledger, as the validator's does; only the answer is shown.
async function decisions(rows, all, caps, deps) {
  const rules = await doneRulesOf(deps);
  const provider = await providerFor(deps, rules);
  return new Map(rows.map((l) => {
    const pk = projectKeyOf(l.issueKey);
    const project = projectCapInfo(all, pk, caps[pk] ?? null, l);
    return [l.issueKey, doneDecision(l, { project, doneProof: rules.doneProof, provider })];
  }));
}
const describe = (l, visible, d) => {
  const s = summary(l);
  const it = visible.get(l.issueKey);
  return {
    issueKey: l.issueKey, title: it?.summary || null, status: it?.status || null, done: isDoneIssue(it),
    spentUsd: s.spentUsd, budgetUsd: s.budgetUsd, budgetSet: s.budgetSet, heldUsd: s.heldUsd,
    burnrate: statusOf(d), reason: d.message, sample: s.hasSampleSpend,
  };
};
const failed = (e) => ({ ok: false, error: `Burnrate could not read the project caps or site rules, so nothing is shown. ${String(e?.message || e)}` });

export async function getGadget(req, deps) {
  const found = await visibleLedgers(deps, deps.listLedgers);
  if (!found.ok) return found;
  const { all, rows, visible } = found;
  let caps;
  let said;
  try { caps = await capsFor(deps, rows); said = await decisions(rows, all, caps, deps); } catch (e) { return failed(e); }
  const issues = rows.map((l) => describe(l, visible, said.get(l.issueKey)));
  const blocked = issues.filter((i) => i.burnrate !== 'ready' && !i.done).sort((a, b) => b.spentUsd - a.spentUsd);
  const pending = rows.flatMap((l) => (l.increaseRequests || []).filter((r) => r.status === 'pending')
    .map((r) => ({ issueKey: l.issueKey, title: visible.get(l.issueKey).summary || null, amountUsd: r.amountUsd, at: r.at, sample: r.sample === true })))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const projects = projectTotals(rows, caps)
    .map(({ projectKey, capUsd, issues: count, spentUsd, reservedUsd, heldUsd, pctOfCap, overCap }) => ({ projectKey, capUsd, issues: count, spentUsd, reservedUsd, heldUsd, pctOfCap, overCap }))
    .sort((a, b) => (b.pctOfCap ?? -1) - (a.pctOfCap ?? -1) || b.spentUsd - a.spentUsd);
  return {
    ok: true, projects, blocked: blocked.slice(0, MAX_ROWS), blockedTotal: blocked.length,
    pending: pending.slice(0, MAX_ROWS), pendingTotal: pending.length, hasSample: issues.some((i) => i.sample),
  };
}

const PROJECT_RE = /^[A-Z][A-Z0-9_]+$/;
export const MAX_SPRINT = 200;
// Sprint is a name or an id. Quoted and escaped, so it stays one value whatever is typed.
export const sprintJql = (projectKey, sprint) => `project = "${projectKey}" AND sprint = ${/^\d+$/.test(sprint) ? sprint : `"${sprint.replace(/[\\"]/g, '\\$&')}"`}`;

// What people decided and what agents asked, from the ledger's own events. No account, no free text.
const DECISIONS = {
  budget: (e) => `Budget set to ${fmtUsd(e.amountUsd)}`,
  'increase-request': (e) => `Asked for ${fmtUsd(e.amountUsd)} more`,
  approve: (e) => `Approved ${fmtUsd(e.amountUsd)}${e.partial ? ` of ${fmtUsd(e.requestedUsd)}` : ''}${e.selfApproved ? ', by the admin who asked' : ''}`,
  reject: (e) => `Rejected ${fmtUsd(e.amountUsd)}`,
  confirm: (e) => `Spend confirmed: ${fmtUsd(e.amountUsd)}${e.sameAccount ? ', by the account the agent used' : ''}`,
  provider: (e) => `Provider receipt: ${fmtUsd(e.amountUsd)} billed, ${fmtUsd(e.reportedUsd)} reported`,
  stop: (e) => `Agent stopped at ${fmtUsd(e.spentUsd)} of ${fmtUsd(e.budgetUsd)}`,
};

// payload {projectKey, sprint?} comes from the macro's settings. It grants nothing: Jira filters by who is looking.
export async function getAudit({ payload } = {}, deps) {
  const projectKey = String(payload?.projectKey ?? '').trim().toUpperCase();
  const sprint = String(payload?.sprint ?? '').trim();
  if (!PROJECT_RE.test(projectKey)) return { ok: false, setup: true, error: 'Choose a Jira project key, such as BURN, in the macro settings.' };
  if (sprint.length > MAX_SPRINT) return { ok: false, setup: true, error: 'That sprint name is too long.' };
  const found = await visibleLedgers(deps, () => deps.listProjectLedgers(projectKey));
  if (!found.ok) return found;
  let { rows } = found;
  if (sprint) {
    try {
      const inSprint = new Set(await deps.jira.searchKeys(sprintJql(projectKey, sprint)));
      rows = rows.filter((l) => inSprint.has(l.issueKey));
    } catch (e) { return { ok: false, error: `Jira could not list that sprint. ${String(e?.message || e)}` }; }
  }
  let caps;
  let said;
  try { caps = await capsFor(deps, rows); said = await decisions(rows, found.all, caps, deps); } catch (e) { return failed(e); }
  const issues = rows.map((l) => describe(l, found.visible, said.get(l.issueKey))).sort((a, b) => b.spentUsd - a.spentUsd);
  const log = rows.flatMap((l) => (l.events || []).filter((e) => DECISIONS[e.kind])
    .map((e) => ({ issueKey: l.issueKey, at: e.at, kind: e.kind, text: DECISIONS[e.kind](e), sample: e.sample === true })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const sum = (f) => Math.round(issues.reduce((n, i) => n + f(i), 0) * 1e8) / 1e8;
  return {
    ok: true, projectKey, sprint: sprint || null, at: new Date().toISOString(),
    totals: { issues: issues.length, spentUsd: sum((i) => i.spentUsd), budgetUsd: sum((i) => i.budgetUsd), heldUsd: sum((i) => i.heldUsd), waiting: issues.filter((i) => i.burnrate !== 'ready' && !i.done).length, capUsd: sprint ? null : caps[projectKey] ?? null },
    issues: issues.slice(0, MAX_ROWS), issuesTotal: issues.length, log: log.slice(0, MAX_ROWS), logTotal: log.length,
    hasSample: issues.some((i) => i.sample),
  };
}

// Separate resolvers per surface, so neither can reach a function that writes.
export const gadgetFns = { getGadget };
export const auditFns = { getAudit };
