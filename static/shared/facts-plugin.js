// Facts the screens show that already exist as code or as recorded evidence. They are read when the app is built, so a
// screen can never drift from the tool catalog, the price table or the logs.
//   virtual:burnrate-facts  { tools, prices, logs: { v4, provider }, counts }
//   virtual:burnrate-docs   [{ id, title, html }]   the evidence documents and the judge guide. Import it lazily: it is large.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Loaded when asked for, not imported: Vite bundles its config, and these files are programs with a first line for the shell.
const code = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

export async function facts() {
  const [{ TOOLS, READONLY }, { PRICES }] = await Promise.all([code('src/mcp.js'), code('hooks/burnrate-gate.mjs')]);
  const guide = read('JUDGES.md');
  const count = (re, what) => { const m = guide.match(re); if (!m) throw new Error(`JUDGES.md no longer says how many ${what}`); return { pass: Number(m[1]), of: Number(m[2]) }; };
  return {
    version: JSON.parse(read('package.json')).version,
    tools: TOOLS.map((t) => ({ name: t.name.replaceAll('_', '-'), title: t.title, description: t.description, reads: READONLY.has(t.name), args: Object.keys(t.inputSchema.properties), required: t.inputSchema.required })),
    prices: Object.entries(PRICES).map(([model, p]) => ({ model, ...p })),
    counts: { tests: count(/`npm test` (\d+)\/(\d+)/, 'tests pass'), judge: count(/`npm run judge` (\d+)\/(\d+)/, 'judge steps pass'), attacks: count(/`npm run attacks` (\d+)\/(\d+)/, 'attacks are blocked') },
    logs: { v4: JSON.parse(read('docs/evidence/v4-live.json')), provider: JSON.parse(read('docs/evidence/provider-live.json')) },
  };
}

const MODULES = { 'virtual:burnrate-facts': facts, 'virtual:burnrate-docs': async () => (await code('scripts/pages.mjs')).documents() };
export const factsPlugin = () => ({
  name: 'burnrate-facts',
  resolveId: (id) => (Object.hasOwn(MODULES, id) ? `\0${id}` : null),
  async load(id) {
    const make = id[0] === '\0' && MODULES[id.slice(1)];
    if (!make) return null;
    return `export default ${JSON.stringify(await make())};`;
  },
});
