// Writes the SHA-256 of each file people download into the place that checks it. Run after changing any of them:
//   node scripts/pins.mjs          (test/pins.test.js fails until you do)
// The order matters: the setup script pins the hook and the gate, and the Setup tab pins the setup script and the connector.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
export const hashOf = (p) => crypto.createHash('sha256').update(fs.readFileSync(at(p))).digest('hex');
function pin(file, pattern, hash) {
  const text = fs.readFileSync(at(file), 'utf8');
  if (!pattern.test(text)) throw new Error(`${file} has no place for this hash`);
  fs.writeFileSync(at(file), text.replace(pattern, (_, before, after) => before + hash + after));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  pin('hooks/burnrate-setup.mjs', /(\[HOOK\]: ')[0-9a-f]*(')/, hashOf('hooks/burnrate-hook.mjs'));
  pin('hooks/burnrate-setup.mjs', /(\[GATE\]: ')[0-9a-f]*(')/, hashOf('hooks/burnrate-gate.mjs'));
  pin('static/shared/pins.js', /(SETUP_SHA256 = ')[0-9a-f]*(')/, hashOf('hooks/burnrate-setup.mjs'));
  pin('static/shared/pins.js', /(CONNECTOR_SHA256 = ')[0-9a-f]*(')/, hashOf('connectors/provider-receipt.mjs'));
  console.log('pins written');
}
