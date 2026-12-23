// DEV ONLY (vite --mode shim). Replaces @forge/bridge and calls the local recorded harness (scripts/local-harness.mjs),
// which runs the real resolvers on a file store. Never part of the production dist.
const issue = new URLSearchParams(location.search).get('issue');
export async function invoke(name, payload) {
  const r = await fetch(`/invoke/${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payload, issueKey: issue }) });
  if (!r.ok) throw new Error(`harness ${name}: HTTP ${r.status}`);
  return r.json();
}
// ?config=<JSON> stands in for a macro's saved settings; what a form hands over is kept on window for the checks.
const config = JSON.parse(new URLSearchParams(location.search).get('config') || '{}');
export const view = {
  theme: { enable: async () => {} },
  getContext: async () => ({ extension: { config, data: { inputs: config } } }),
  submit: async (v) => { window.submitted = v; },
  close: async () => { window.closed = true; },
};
export const events = { on: async () => ({ unsubscribe() {} }) };
export const router = { open: async () => {}, navigate: async () => {} };
