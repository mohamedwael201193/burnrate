// The guided demo and the gate buttons. One click makes a labelled SAMPLE ticket, attaches the Done gate and asks Jira to
// close the ticket, so the refusal a person reads is Jira's own answer, not a dry run. Everything it made, it can take away.
//
// Every Jira call here is made as the person who pressed the button. The demo functions only ever touch a ticket the demo made
// itself: they check the mark startDemo left on its ledger.
import { DEMO_PLAN, reportedUsd, seedSampleLedger, summary } from './budget.js';
import { NO_ACTOR, may, verifiedActor } from './resolvers.js';
import { mutate } from './transact.js';

export const DEMO_TITLE = '[Burnrate demo] Refactor the billing module';
const refuse = (reason, more = {}) => ({ ok: false, reason, ...more });
const ISSUE_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
const PROJECT_RE = /^[A-Z][A-Z0-9_]+$/;

// deps.demo: {
//   projects() -> [{id, key, name}]              projects the person can see
//   issueTypes(projectKey) -> [{id, name}]       without subtasks
//   createIssue({projectId, issueTypeId, summary, text}) -> issueKey
//   moveToDone(issueKey) -> {status, moved, message, to}
//   deleteIssue(issueKey) -> boolean             true when it is gone
//   removeLedger(issueKey)
//   rememberGate(projectId, on)                  so an uninstall can take the gate off (removeGates)
// }
// deps.gate: createGate(...) from workflow.js
async function projectFor(deps, projectKey) {
  if (typeof projectKey !== 'string' || !PROJECT_RE.test(projectKey)) return null;
  return (await deps.demo.projects()).find((p) => p.key === projectKey) || null;
}
const guard = async (context, deps, projectKey) => {
  if (!verifiedActor(context)) return NO_ACTOR;
  if (!deps.demo || !deps.gate) return refuse('This is not available here.');
  if (!(await may(deps, 'canAdminProject', projectKey))) return refuse('This needs a project admin.');
  return null;
};
const attempt = async (fn) => { try { return await fn(); } catch (e) { return refuse(String(e?.message || e)); } };

// --- Setup: the gate on a real project -------------------------------------------
export async function getGate({ payload } = {}, deps) {
  if (!deps.demo || !deps.gate) return refuse('This is not available here.');
  return attempt(async () => {
    const projects = await deps.demo.projects();
    const project = projects.find((p) => p.key === payload?.projectKey) || projects[0];
    if (!project) return refuse('No Jira project found. Create one first.');
    const types = await deps.demo.issueTypes(project.key);
    let gate = null;
    try { gate = await deps.gate.state(project.id, types.map((t) => t.id)); } catch { /* the person may not read workflows: shown as unknown */ }
    return { ok: true, projects: projects.map(({ key, name }) => ({ key, name })), projectKey: project.key, gate };
  });
}
export async function setGate({ payload, context }, deps) {
  const stop = await guard(context, deps, payload?.projectKey);
  if (stop) return stop;
  return attempt(async () => {
    const project = await projectFor(deps, payload.projectKey);
    if (!project) return refuse('No such project.');
    const types = await deps.demo.issueTypes(project.key);
    const on = payload.on === true;
    const out = await deps.gate.set(project.id, types.map((t) => t.id), on, { allowShared: payload.allowShared === true });
    if (out.ok || out.changed) await deps.demo.rememberGate(project.id, on || !out.ok);
    return out;
  });
}

// --- The demo ----------------------------------------------------------------------
export async function startDemo({ payload, context }, deps) {
  const stop = await guard(context, deps, payload?.projectKey);
  if (stop) return stop;
  const actor = verifiedActor(context);
  return attempt(async () => {
    const project = await projectFor(deps, payload.projectKey);
    if (!project) return refuse('No such project.');
    const types = await deps.demo.issueTypes(project.key);
    const type = types.find((t) => t.name === 'Task') || types[0];
    if (!type) return refuse('That project has no issue type to make a ticket with.');
    // The gate first: if Jira does not allow it, nothing else has been made.
    const gate = await deps.gate.set(project.id, [type.id], true, { allowShared: payload.allowShared === true });
    if (!gate.ok) return gate;
    const undo = () => (gate.changed ? deps.gate.set(project.id, [type.id], false) : null);
    if (gate.changed) await deps.demo.rememberGate(project.id, true);
    let issueKey;
    try {
      issueKey = await deps.demo.createIssue({
        projectId: project.id, issueTypeId: type.id, summary: DEMO_TITLE,
        text: 'Made by the Burnrate+ guided demo. All amounts on it are SAMPLE data. Press "Remove the demo" in Burnrate+ to delete it.',
      });
      const seeded = await mutate(deps, issueKey, (l) => {
        const out = seedSampleLedger(l, DEMO_PLAN, actor);
        if (out.ok) l.sampleSeed.demo = { projectId: project.id, issueTypeId: type.id, gateAdded: gate.changed };
        return out;
      });
      if (!seeded.ok) throw new Error(seeded.reason);
    } catch (e) {
      if (issueKey) await deps.demo.deleteIssue(issueKey);
      if ((await undo())?.ok) await deps.demo.rememberGate(project.id, false);
      throw e;
    }
    return { ok: true, issueKey, gateAdded: gate.changed, ...(await view(deps, issueKey)) };
  });
}

const view = async (deps, issueKey) => {
  const l = await deps.load(issueKey);
  const s = summary(l);
  return { reportedUsd: reportedUsd(l), verifiedUsd: s.verified?.usd ?? null, gapUsd: s.gapUsd, spentUsd: s.spentUsd, budgetUsd: s.budgetUsd };
};
async function demoOf(deps, payload) {
  const issueKey = payload?.issueKey;
  if (typeof issueKey !== 'string' || !ISSUE_RE.test(issueKey)) return null;
  const demo = (await deps.load(issueKey)).sampleSeed?.demo;
  return demo ? { issueKey, demo } : null;
}
const NOT_DEMO = refuse('That is not a ticket the demo made.');

// Asks Jira to close the demo ticket and returns what Jira said, word for word.
export async function moveDemo({ payload, context }, deps) {
  if (!verifiedActor(context)) return NO_ACTOR;
  return attempt(async () => {
    const found = await demoOf(deps, payload);
    if (!found) return NOT_DEMO;
    if (!(await may(deps, 'canEdit', found.issueKey))) return refuse('You need the Edit issues permission on this issue to do that.');
    const jira = await deps.demo.moveToDone(found.issueKey);
    return { ok: true, issueKey: found.issueKey, jira: { ...jira, at: new Date().toISOString() }, ...(await view(deps, found.issueKey)) };
  });
}

// Deletes the demo ticket and its record, and takes the gate off again if the demo is what attached it.
export async function endDemo({ payload, context }, deps) {
  if (!verifiedActor(context)) return NO_ACTOR;
  return attempt(async () => {
    const found = await demoOf(deps, payload);
    if (!found) return NOT_DEMO;
    const { issueKey, demo } = found;
    if (!(await may(deps, 'canAdmin', issueKey))) return refuse('This needs a project admin.');
    if (demo.gateAdded) {
      const off = await deps.gate.set(demo.projectId, [demo.issueTypeId], false);
      if (!off.ok) return off;
      await deps.demo.rememberGate(demo.projectId, false);
    }
    if (!(await deps.demo.deleteIssue(issueKey))) return refuse(`Jira did not let you delete ${issueKey}. Delete it in Jira.`, { gateRemoved: demo.gateAdded });
    await deps.demo.removeLedger(issueKey);
    return { ok: true, issueKey, gateRemoved: demo.gateAdded };
  });
}

// Before an uninstall: a gate left on a workflow whose app is gone could hold up every ticket there. As the app, because
// nobody is signed in. gates: [projectId]; issueTypes(projectId) -> [id]
export async function removeGates({ gates, issueTypes, gate }) {
  const out = { removed: 0, failed: 0 };
  for (const projectId of gates) {
    try {
      const done = await gate.set(projectId, await issueTypes(projectId), false);
      out[done.ok ? 'removed' : 'failed'] += 1;
    } catch { out.failed += 1; }
  }
  return out;
}

export const demoFns = { getGate, setGate, startDemo, moveDemo, endDemo };
