// The `burnrate` issue property: the figures Jira can search with JQL, written on every ledger change.
// It is a copy for boards and queues. Nothing in Burnrate decides from it: anyone who can edit an issue can write it.
import crypto from 'node:crypto';
import { projectKeyOf, summary } from './budget.js';
import { doneStatus } from './done.js';

// burnrateStatus: what the Done validator would answer now.
export const STATUS = {
  OVER_BUDGET: 'over-budget', PROJECT_CAP: 'over-project-cap', RECORD_ALTERED: 'record-altered', UNREPORTED_SPEND: 'unreported',
  UNDER_REPORTED: 'under-reported', PROVIDER_PENDING: 'provider-pending', NOT_IN_PROVIDER_LOG: 'not-in-provider-log', HELD_SPEND: 'held', UNTICKETED_SPEND: 'no-ticket', COST_OUT_OF_RANGE: 'out-of-range', RECEIPT_MISSING: 'no-receipt', CANNOT_CHECK: 'cannot-check',
};
export const statusOf = (done) => (done.code ? STATUS[done.code] : 'ready');
const yesNo = (v) => (v ? 'yes' : 'no'); // Jira can index text, numbers and dates, not booleans

export function issueProperty(l, done) {
  const s = summary(l);
  return {
    ...s,
    receipt: l.receipt || null,
    search: {
      status: statusOf(done),
      spendUsd: s.spentUsd,
      overCap: yesNo(s.verdict === 'over' || done.project?.projectOverCap),
      unreported: yesNo(s.unreported || s.gapUsd > 0 || s.proof.unticketedUsd > 0 || s.outOfRange), // cost a person still has to confirm
    },
  };
}

// The stored copy against the record: money and signature only, since a status can go out of date by itself.
export function compareProperty(found, l) {
  if (!found || typeof found !== 'object') return { state: 'missing', differs: [] };
  const s = summary(l);
  const differs = [];
  if (found.spentUsd !== s.spentUsd) differs.push('spentUsd');
  if (found.search?.spendUsd !== s.spentUsd) differs.push('search.spendUsd');
  if (found.budgetUsd !== s.budgetUsd) differs.push('budgetUsd');
  if ((found.receipt?.sig ?? null) !== (l.receipt?.sig ?? null)) differs.push('receipt');
  return { state: differs.length ? 'differs' : 'match', differs };
}

const markOf = (p) => crypto.createHash('sha256').update(JSON.stringify([p.search, p.verdict, p.spentUsd, p.budgetUsd, p.remainingUsd, p.receipt?.sig ?? null])).digest('hex');
const AT_ONCE = 8;
export const MAX_SYNC = 200;

// deps: the Done rule's readers. setProperty(issueKey, value) -> boolean. getMarks(keys) -> Map and setMark(key, value) keep
// what was last written, so a sync only writes what changed.
export function createPublisher({ deps, setProperty, getMarks, setMark }) {
  const markKey = (issueKey) => `published:${issueKey}`;
  const overKey = (projectKey) => `project-over:${projectKey}`;
  async function publish(l, reader = deps) {
    const done = await doneStatus(l, reader);
    const value = issueProperty(l, done);
    if (await setProperty(l.issueKey, value)) await setMark(markKey(l.issueKey), markOf(value));
    return done;
  }

  // Writes the properties that are out of date, up to `max`; the hourly run picks up what is left. The cap, the settings
  // and the project's ledgers are read once and shared.
  async function syncProject(projectKey, { rows, skip = null, max = MAX_SYNC } = {}) {
    const all = rows || await deps.listProjectLedgers(projectKey);
    const [cap, settings] = [await deps.getProjectCap(projectKey), await deps.getSettings()];
    const provider = settings?.spendProof === 'provider' ? await deps.getProviderCoverage() : null;
    const reader = { listProjectLedgers: async () => all, getProjectCap: async () => cap, getSettings: async () => settings, getProviderCoverage: async () => provider };
    const marks = await getMarks(all.map((l) => markKey(l.issueKey)));
    let over = false;
    const stale = [];
    for (const l of all) {
      const done = await doneStatus(l, reader);
      over = done.project?.projectOverCap === true;
      if (l.issueKey !== skip && marks.get(markKey(l.issueKey)) !== markOf(issueProperty(l, done))) stale.push(l);
    }
    await setMark(overKey(projectKey), over);
    const work = stale.slice(0, max);
    for (let i = 0; i < work.length; i += AT_ONCE) await Promise.all(work.slice(i, i + AT_ONCE).map((l) => publish(l, reader)));
    return { written: work.length, left: stale.length - work.length };
  }

  // The workflow condition hides Done while an issue has no copy, so one Burnrate never wrote for gets it when somebody opens it.
  async function ensure(l) {
    try {
      if (!(await getMarks([markKey(l.issueKey)])).get(markKey(l.issueKey))) await publish(l);
    } catch (e) { console.log('issue property write failed', String(e)); }
  }

  return {
    syncProject,
    ensure,
    // After one ledger changed: its own property, and the project's others when that change took the project over its cap or back.
    async afterChange(l) {
      const { project } = await publish(l);
      const projectKey = projectKeyOf(l.issueKey);
      if (!project || !projectKey) return;
      const was = (await getMarks([overKey(projectKey)])).get(overKey(projectKey)) === true;
      if (project.projectOverCap !== was) await syncProject(projectKey, { skip: l.issueKey });
    },
    // Hourly: what time alone changes (reservations expire), and any write that failed.
    async syncAll(ledgers) {
      const by = new Map();
      for (const l of ledgers) {
        const k = projectKeyOf(l.issueKey);
        if (k) by.set(k, [...(by.get(k) || []), l]);
      }
      const total = { projects: by.size, written: 0, left: 0, failed: 0 };
      for (const [projectKey, rows] of by) {
        try {
          const out = await syncProject(projectKey, { rows });
          total.written += out.written;
          total.left += out.left;
        } catch { total.failed += 1; }
      }
      return total;
    },
  };
}
