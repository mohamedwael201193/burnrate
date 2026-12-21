// Forge-free resolver + validator logic (dependency-injected like ingest.js). src/index.js only wires Forge APIs in.
//
// deps = {
//   load(issueKey) -> ledger, save(ledger),
//   listLedgers() -> [ledger]            all ledgers (KVS query, cursor paged)
//   jira: {
//     bulkFetch(keys) -> [{key, summary, status}]   issues the CALLING USER can browse (asUser), max 100 keys per call
//     canBrowse(issueKey) -> boolean                caller has BROWSE_PROJECTS on the issue (asUser)
//     canEdit(issueKey) -> boolean               caller has EDIT_ISSUES on the issue (asUser)
//   },
//   connect: { webTriggerUrl(moduleKey) -> Promise<string>, appId() -> string|undefined }
// }
import { callTool, ISSUE_KEY_RE } from './mcp.js';
import { summary, verdict, fmtUsd, setBudget as applyBudget, approveIncrease } from './budget.js';

const PANEL_EVENTS = 20;
const DASH_EVENTS = 200;
const MAX_LEDGERS = 1000; // 10 bulkfetch calls at 100 keys
const issueKeyOf = (context) => context?.extension?.issue?.key;
const who = (context) => context?.accountId || 'human';

// Fail closed: any error or a missing answer means "no".
async function mayEdit(deps, issueKey) {
  try { return (await deps.jira.canEdit(issueKey)) === true; } catch { return false; }
}
const READS = new Set(['get_budget', 'spend_report']);
const NO_ACCESS = { ok: false, reason: 'Issue not found, or you do not have permission for this in Jira.' };

// rovo:mcp actions: the caller is a Jira user. Reads need Browse, writes need Edit; checked BEFORE any ledger load, fail closed,
// and the denial is identical whether or not a ledger exists (no ledger numbers leak).
export async function runAction(name, payload, deps, who) { who = who || payload?.context?.accountId || payload?.accountId || 'rovo-mcp-user';
  const issueKey = payload?.issueKey;
  if (typeof issueKey === 'string' && ISSUE_KEY_RE.test(issueKey)) {
    let allowed = false;
    try { allowed = (await (READS.has(name) ? deps.jira.canBrowse(issueKey) : deps.jira.canEdit(issueKey))) === true; } catch { allowed = false; }
    if (!allowed) return NO_ACCESS;
  }
  const out = await callTool(name, payload || {}, deps, who);
  return JSON.parse(out.content[0].text);
}

const denied = (l) => ({ ok: false, reason: 'You need the Edit issues permission on this issue to do that.', ...summary(l) });
const noIssue = { ok: false, reason: 'No issue in context.' };

export async function getLedger({ context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const l = await deps.load(issueKey);
  return { ...summary(l), events: (l.events || []).slice(-PANEL_EVENTS), increaseRequests: l.increaseRequests || [] };
}

export async function setBudget({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const l = await deps.load(issueKey);
  if (!(await mayEdit(deps, issueKey))) return denied(l);
  const raising = Number(payload?.budgetUsd) > l.budgetUsd && (l.events||[]).some(e=>e.kind==='budget'||e.kind==='approve');
  if (raising) { let admin=false; try{admin=(await deps.jira.canAdmin?.(issueKey))===true;}catch{} if(!admin) return {ok:false,reason:'Raising an existing budget needs project admin, or use the agent request + human approve flow.',...summary(l)}; }
  const out = applyBudget(l, payload?.budgetUsd, who(context));
  if (out.ok) await deps.save(l);
  return out;
}

// Human-only: the approver is the Jira user clicking in the panel. Not reachable from MCP/webtrigger.
export async function approve({ payload, context }, deps) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return noIssue;
  const l = await deps.load(issueKey);
  if (!(await mayEdit(deps, issueKey))) return denied(l);
  const out = approveIncrease(l, payload?.id, who(context));
  if (out.ok) await deps.save(l);
  return out;
}

// Webtrigger URLs + the Forge MCP endpoint. NEVER the shared secret.
export async function getConnectInfo(_req, deps) {
  const url = async (k) => { try { return (await deps.connect.webTriggerUrl(k)) || null; } catch { return null; } };
  let appId = null;
  try { appId = deps.connect.appId() || null; } catch { /* not in Forge */ }
  return {
    ingestUrl: await url('otel-ingest'),
    mcpUrl: await url('mcp-endpoint'),
    rovoMcpUrl: appId ? `https://mcp.atlassian.com/forge/${appId}` : null,
  };
}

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
  return {
    ok: true,
    ledgers: rows.map((l) => ({ ...summary(l), title: visible.get(l.issueKey).summary || null, status: visible.get(l.issueKey).status || null })),
    events,
    connect: await getConnectInfo(req, deps),
  };
}

export const resolverFns = { getLedger, setBudget, approve, getConnectInfo, getDashboard };

// --- Workflow validator: refuse the transition while the issue is over budget.
export async function validate(args, deps) {
  const issueKey = args?.issue?.key;
  if (!issueKey) return { result: true };
  let l; try { l = await deps.load(issueKey); } catch(e) { console.log('Burnrate validator error, allowing transition', String(e)); return { result:true, warning:'Burnrate gate unavailable; transition allowed.' }; }
  if (!l.gateSeenAt) { l.gateSeenAt=new Date().toISOString(); try{await deps.save(l);}catch{} }
  if (verdict(l) === 'over') {
    return {
      result: false,
      errorMessage: `Burnrate: ${issueKey} has spent ${fmtUsd(l.spentUsd)} of its ${fmtUsd(l.budgetUsd)} AI budget. A human must approve a budget increase in the Burnrate panel before this can move on.`,
    };
  }
  return { result: true };
}

export async function releaseReservation({payload,context},deps){ const issueKey=issueKeyOf(context); if(!issueKey)return noIssue; const l=await deps.load(issueKey); if(!(await mayEdit(deps,issueKey)))return denied(l); const {release}=await import('./budget.js'); const out=release(l,payload?.reservationId,who(context)); if(out.ok)await deps.save(l); return out; }
resolverFns.releaseReservation=releaseReservation;
