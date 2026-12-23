// The Jira calls behind the guided demo and the gate buttons (src/demo.js). `request` acts as the calling user.
const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' };
const said = (b) => [...(b?.errorMessages || []), ...Object.values(b?.errors || {})].filter(Boolean).join(' ');
async function must(res, what) {
  if (res.ok) return res.status === 204 ? null : res.json();
  let text = '';
  try { text = said(await res.json()); } catch { /* no body */ }
  throw new Error(`${what}: Jira answered ${res.status}${text ? `. ${text}` : ''}`);
}

export function createJiraAdmin({ request, route }) {
  const get = async (path, what) => must(await request(path, { headers: { Accept: 'application/json' } }), what);
  const post = (path, body) => request(path, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });
  return {
    projects: async () => (await get(route`/rest/api/3/project/search?maxResults=50&orderBy=-lastIssueUpdatedTime`, 'Could not list projects')).values
      .filter((p) => !p.archived).map(({ id, key, name }) => ({ id, key, name })),
    issueTypes: async (projectIdOrKey) => (await get(route`/rest/api/3/issue/createmeta/${projectIdOrKey}/issuetypes`, 'Could not list issue types')).issueTypes
      .filter((t) => !t.subtask).map(({ id, name }) => ({ id, name })),
    async createIssue({ projectId, issueTypeId, summary, text }) {
      const description = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
      const out = await must(await post(route`/rest/api/3/issue`, { fields: { project: { id: projectId }, issuetype: { id: issueTypeId }, summary, description } }), 'Could not create the ticket');
      return out.key;
    },
    // Any transition into a Done status will do. A refusal is an answer here, not an error.
    async moveToDone(issueKey) {
      const { transitions = [] } = await get(route`/rest/api/3/issue/${issueKey}/transitions`, 'Could not read the transitions');
      const door = transitions.find((t) => t.to?.statusCategory?.key === 'done');
      if (!door) throw new Error(`${issueKey} has no transition into a Done status right now.`);
      const res = await post(route`/rest/api/3/issue/${issueKey}/transitions`, { transition: { id: door.id } });
      let message = null;
      if (!res.ok) { try { message = said(await res.json()) || null; } catch { /* no body */ } }
      return { status: res.status, moved: res.ok, message, to: door.to.name };
    },
    async deleteIssue(issueKey) {
      const res = await request(route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' });
      return res.ok || res.status === 404;
    },
  };
}
