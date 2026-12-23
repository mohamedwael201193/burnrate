// Project caps: reading them, and keeping two issues of one project from both taking the last of it.
import { projectCapInfo, projectCapValue, projectKeyOf } from './budget.js';

// Project-cap snapshot for one issue, or {project:null} when caps are not wired / no cap is set. {error} when wired but
// unreadable: callers then refuse, because a cap that cannot be checked must not silently stop applying. The current
// ledger, when the caller has the fresh copy, replaces its row in the list.
export async function loadProjectCapInfo(deps, issueKey, currentLedger = null) {
  const list = typeof deps?.listProjectLedgers === 'function' ? deps.listProjectLedgers : deps?.listLedgers;
  if (typeof list !== 'function' || typeof deps?.getProjectCap !== 'function') return { project: null };
  const projectKey = projectKeyOf(issueKey);
  if (!projectKey) return { project: null };
  try {
    const cap = await deps.getProjectCap(projectKey);
    if (projectCapValue(cap) === null) return { project: null }; // no cap set: nothing to enforce or report
    const ledgers = await list(projectKey);
    const current = currentLedger || (ledgers || []).find((l) => l?.issueKey === issueKey) || null;
    return { project: projectCapInfo(ledgers, projectKey, cap, current) };
  } catch (error) {
    return { project: null, error };
  }
}

// Anything that checks a project cap and then commits money runs in here, one at a time per project. Lock order is always
// project, then issue. A project with no cap has nothing to race for and is not locked.
export async function inProject(deps, issueKey, fn) {
  const projectKey = projectKeyOf(issueKey);
  if (!projectKey || typeof deps.withProjectLock !== 'function') return fn();
  let capped = true;
  try { capped = projectCapValue(await deps.getProjectCap(projectKey)) !== null; } catch { /* locked anyway; the check inside refuses */ }
  return capped ? deps.withProjectLock(projectKey, issueKey, fn) : fn();
}

// Forge's docs do not promise that a query sees a write made a moment ago, while the whole point of the lock is that the
// next holder does. So each holder first notes its issue under a plain key, and the list below re-reads the noted issues
// one by one over what the query returned.
export const RECENT_MS = 10 * 60 * 1000;
const MAX_RECENT = 200;
// get/set: plain KVS. query(projectKey) -> [ledger]; load(issueKey) -> ledger; lock(projectKey, fn).
export function createProjectStore({ get, set, query, load, lock, now = Date.now }) {
  const key = (projectKey) => `project-recent:${projectKey}`;
  const recent = async (projectKey) => {
    const rows = await get(key(projectKey));
    return (Array.isArray(rows) ? rows : []).filter((r) => r && now() - r.at < RECENT_MS);
  };
  return {
    withProjectLock: (projectKey, issueKey, fn) => lock(projectKey, async () => {
      const rows = (await recent(projectKey)).filter((r) => r.issueKey !== issueKey);
      await set(key(projectKey), [...rows, { issueKey, at: now() }].slice(-MAX_RECENT));
      return fn();
    }),
    async listProjectLedgers(projectKey) {
      const rows = new Map((await query(projectKey)).map((l) => [l.issueKey, l]));
      for (const { issueKey } of await recent(projectKey)) rows.set(issueKey, await load(issueKey));
      return [...rows.values()];
    },
  };
}
