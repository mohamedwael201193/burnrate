// PUBLIC WEB APP ONLY (static/mirror/vite.config.js). Replaces @forge/bridge. In Jira the app asks Forge; here it asks the
// backend that static/mirror/src/main.jsx started in the same page. Never part of the production dist.
export async function invoke(name, payload) {
  // JSON both ways: what crosses the real bridge is a copy, never a live object.
  return JSON.parse(await window.burnrateMirror.invoke(name, JSON.stringify(payload ?? null)));
}
export const view = { theme: { enable: async () => {} } };
const open = async (url) => {
  const key = String(url).match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)$/)?.[1];
  if (key) window.location.hash = `#/app/issues/${key}`;
  else window.open(url, '_blank', 'noopener');
};
export const router = { open, navigate: open };
