// For test/attacks.test.js: loads the app with one protection taken out, to show that the attack suite notices.
// BREAK='[["src/file.js", "text", "replacement"]]'. The text must occur exactly once.
import { registerHooks } from 'node:module';

const edits = JSON.parse(process.env.BREAK);
registerHooks({
  load(url, context, next) {
    const out = next(url, context);
    for (const [file, from, to] of edits) {
      if (!new URL(url).pathname.endsWith(`/${file}`)) continue;
      const source = String(out.source);
      if (source.split(from).length !== 2) throw new Error(`BREAK: "${from}" is not in ${file} exactly once`);
      out.source = source.replace(from, () => to);
    }
    return out;
  },
});
