// The Done gate, attached and taken off by the app. A Jira workflow keeps its validators as rules on each transition; these
// functions add Burnrate's rule to every transition into a Done status, or remove it, and leave everything else as it was.
// Jira is asked as the person who pressed the button, so Jira decides whether they may change the workflow.
export const RULE = 'forge:expression-validator';
export const VALIDATOR = 'burnrate-validator'; // the module key in manifest.yml
export const validatorKey = (appId, environmentId) => `ari:cloud:ecosystem::extension/${appId}/${environmentId}/static/${VALIDATOR}`;

const isOurs = (key) => (v) => v?.ruleKey === RULE && v.parameters?.key === key;
const intoDone = (statuses) => {
  const done = new Set(statuses.filter((s) => s.statusCategory === 'DONE').map((s) => s.statusReference));
  return (t) => done.has(t.toStatusReference) && t.type !== 'INITIAL'; // nothing to check on an issue that does not exist yet
};

export function gateState(workflow, statuses, key) {
  const doors = workflow.transitions.filter(intoDone(statuses));
  const closed = doors.filter((t) => (t.validators || []).some(isOurs(key)));
  return { doors: doors.length, gated: closed.length, attached: doors.length > 0 && closed.length === doors.length };
}

// The whole workflow goes back in an update, so only fields Jira's update accepts are kept, and none is dropped silently:
// `version` makes Jira refuse if anybody changed the workflow in between.
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
const TRANSITION = ['id', 'type', 'toStatusReference', 'links', 'name', 'description', 'actions', 'conditions', 'validators', 'triggers', 'properties', 'transitionScreen', 'customIssueEventId'];
const layout = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : undefined);
export function updateFor(workflow, statuses, key, on) {
  const isDoor = intoDone(statuses);
  const used = new Set(workflow.statuses.map((s) => s.statusReference));
  return {
    statuses: statuses.filter((s) => used.has(s.statusReference)).map((s) => pick(s, ['id', 'name', 'description', 'statusCategory', 'statusReference'])),
    workflows: [{
      ...pick(workflow, ['id', 'description', 'version']),
      ...pick({ startPointLayout: layout(workflow.startPointLayout), loopedTransitionContainerLayout: layout(workflow.loopedTransitionContainerLayout) }, ['startPointLayout', 'loopedTransitionContainerLayout']),
      statuses: workflow.statuses.map((s) => ({ ...pick(s, ['statusReference', 'layout', 'approvalConfiguration']), properties: s.properties || {} })),
      transitions: workflow.transitions.map((t) => {
        const others = (t.validators || []).filter((v) => !isOurs(key)(v));
        const mine = (t.validators || []).filter(isOurs(key));
        const add = on && isDoor(t) && !mine.length ? [{ ruleKey: RULE, parameters: { key, config: '{}' } }] : [];
        return { ...pick(t, TRANSITION), validators: [...others, ...(on ? mine : []), ...add] };
      }),
    }],
  };
}

const reasonOf = async (res, what) => {
  let said = '';
  try { const b = await res.json(); said = [...(b.errorMessages || []), ...(b.errors && !Array.isArray(b.errors) ? Object.values(b.errors) : (b.errors || []).map((e) => e.message))].filter(Boolean).join(' '); } catch { /* no body */ }
  return `${what}: Jira answered ${res.status}${said ? `. ${said}` : ''}`;
};

// request(route, init) -> Response, as the calling user. route: Forge's template tag. key(): validatorKey for this install.
export function createGate({ request, route, key }) {
  const send = (path, body) => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
  // A project can use one workflow for all its issue types, or several.
  async function find(projectId, issueTypeIds) {
    const res = await send(route`/rest/api/3/workflows`, { projectAndIssueTypes: issueTypeIds.map((issueTypeId) => ({ projectId, issueTypeId })) });
    if (!res.ok) throw new Error(await reasonOf(res, 'Could not read the workflow'));
    const { workflows = [], statuses = [] } = await res.json();
    if (!workflows[0]) throw new Error('Jira returned no workflow for that project');
    return { workflows, statuses };
  }
  // Other projects on the same workflow get the gate too, so the person is told before, not after.
  async function sharedWith(workflowId, projectId) {
    const res = await request(route`/rest/api/3/workflow/${workflowId}/projectUsages`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const { projects } = await res.json();
    return (projects?.values || []).filter((p) => String(p.id) !== String(projectId)).length + (projects?.nextPageToken ? 1 : 0);
  }
  return {
    async state(projectId, issueTypeIds) {
      const { workflows, statuses } = await find(projectId, issueTypeIds);
      const all = workflows.map((w) => gateState(w, statuses, key()));
      return { attached: all.every((s) => s.attached), gated: all.some((s) => s.gated > 0), workflows: workflows.map((w) => w.name) };
    },
    // -> {ok, attached, changed} or {ok: false, reason, shared?}. Stops at the first workflow Jira does not let it change.
    async set(projectId, issueTypeIds, on, options = {}) {
      const { workflows, statuses } = await find(projectId, issueTypeIds);
      let changed = false;
      for (const workflow of workflows) {
        const out = await one(workflow, statuses, projectId, on, options);
        if (!out.ok) return { ...out, changed };
        changed ||= out.changed;
      }
      return { ok: true, attached: on, changed };
    },
  };
  async function one(workflow, statuses, projectId, on, { allowShared = false }) {
    const now = gateState(workflow, statuses, key());
    if (!now.doors) return { ok: false, reason: `The workflow "${workflow.name}" has no transition into a Done status.` };
    if (on ? now.attached : now.gated === 0) return { ok: true, attached: on, changed: false, workflow: workflow.name };
    if (workflow.isEditable === false) return { ok: false, reason: `Jira does not allow changes to the workflow "${workflow.name}". Copy it in Jira first, or pick another project.` };
    if (on) {
      const others = await sharedWith(workflow.id, projectId);
      if (others !== 0 && !allowShared) return { ok: false, shared: others, reason: others === null ? `Jira did not say which projects use the workflow "${workflow.name}".` : `The workflow "${workflow.name}" is also used by ${others} other project${others === 1 ? '' : 's'}, and the gate would apply there too.` };
    }
    const res = await send(route`/rest/api/3/workflows/update`, updateFor(workflow, statuses, key(), on));
    if (!res.ok) return { ok: false, reason: await reasonOf(res, `Could not change the workflow "${workflow.name}"`) };
    return { ok: true, attached: on, changed: true, workflow: workflow.name };
  }
}
