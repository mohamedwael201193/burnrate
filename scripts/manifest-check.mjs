// Checks manifest.yml with the validator inside the Forge CLI's own package (@forge/manifest): the full schema and every
// rule that needs no login. It is not `forge lint`, which also asks Atlassian's servers and needs an account.
//
// Usage: node scripts/manifest-check.mjs            (UI folders that are not built yet are listed, not failed)
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function checkManifest(file = path.join(root, 'manifest.yml')) {
  const { FullValidationProcessor } = createRequire(import.meta.url)('@forge/manifest');
  // One at a time: run as a chain, the first schema message hides every check after it.
  const errors = [];
  let manifest = file;
  for (const validator of new FullValidationProcessor({}).validators) {
    const out = await validator.validate(manifest);
    if (typeof manifest === 'string' || !manifest.typedContent) manifest = out.manifestObject ?? manifest;
    errors.push(...(out.errors || []));
  }
  // app.rovo is documented as required for rovo:mcp apps from 5 January 2027 and production was deployed with it, but the
  // schema in this package version does not list it yet. This one message is expected; any other is a problem.
  const known = (e) => e.message === "app should NOT have additional property 'rovo'";
  const text = (e) => `${e.level || 'error'} ${e.line ?? ''}:${e.column ?? ''} ${e.message}`;
  const unbuilt = (e) => /static\/[\w-]+\/dist/.test(e.message);
  return { errors: errors.filter((e) => !unbuilt(e) && !known(e)).map(text), unbuilt: errors.filter(unbuilt).map(text), manifest: manifest.typedContent ?? null };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { errors, unbuilt } = await checkManifest();
  for (const line of [...errors, ...unbuilt]) console.log(line);
  console.log(errors.length ? `manifest check failed: ${errors.length} problem(s)` : `manifest check passed (offline Forge schema and rules${unbuilt.length ? `; ${unbuilt.length} UI folder(s) not built` : ''})`);
  process.exitCode = errors.length ? 1 : 0;
}
