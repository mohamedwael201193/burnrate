// DEMO MIRROR ONLY (vite --mode mirror). Replaces @forge/bridge. As in Jira, the app runs in a frame and asks the page
// around it; here that page is static/mirror, which runs the real resolvers. Never part of the production dist.
const issue = new URLSearchParams(location.search).get('issue');
const host = () => {
  const h = window.parent !== window && window.parent.burnrateMirror;
  if (!h) throw new Error('Open this from the demo mirror page: the frame has no backend of its own.');
  return h;
};
export async function invoke(name, payload) {
  // JSON both ways: what crosses the real bridge is a copy, never a live object.
  return JSON.parse(await host().invoke(name, JSON.stringify(payload ?? null), issue));
}
export const view = { theme: { enable: async () => {} } };
export const router = { open: async (url) => host().open(url), navigate: async (url) => host().open(url) };
