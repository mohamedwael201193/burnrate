// For test/attacks.test.js: loads the app with one protection taken out, to show that the attack suite notices.
// BREAK='[["src/file.js", "text", "replacement"]]'. The text must occur exactly once.
import fs from 'node:fs';
import { registerHooks } from 'node:module';

const edits = JSON.parse(process.env.BREAK);
const broken = (path, text) => {
  let out = String(text);
  for (const [file, from, to] of edits) {
    if (!path.endsWith(`/${file}`)) continue;
    if (out.split(from).length !== 2) throw new Error(`BREAK: "${from}" is not in ${file} exactly once`);
    out = out.replace(from, () => to);
  }
  return out;
};
const touches = (path) => edits.some(([file]) => path.endsWith(`/${file}`));
registerHooks({
  load(url, context, next) {
    const out = next(url, context);
    const { pathname } = new URL(url);
    return touches(pathname) ? { ...out, source: broken(pathname, out.source) } : out;
  },
});
// The manifest is read as a file.
const read = fs.readFileSync;
fs.readFileSync = (p, ...rest) => (p instanceof URL && p.pathname.endsWith('.yml') && touches(p.pathname) ? broken(p.pathname, read(p, ...rest)) : read(p, ...rest));
