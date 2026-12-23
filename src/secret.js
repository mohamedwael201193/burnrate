// The agent secret: what a developer's machine sends with cost reports, stop records and the backup MCP endpoint, where there
// is no Jira user whose permissions could be checked. So each secret belongs to ONE Jira project and says which:
//
//   br1.<PROJECT>.<43 characters of base64url>
//
// It is checked against the hash stored for that project, and every issue a request names must be in that project. A secret
// for BURN can neither read nor write PAY-7. A secret from before this (br_..., or the BURNRATE_SECRET variable) names no
// project and opens nothing.
//
// Storage, per project, two halves:
//  - the plaintext only in Forge's encrypted secret storage, so an admin can reveal it again in Setup;
//  - its SHA-256 in plain storage, which the webtriggers compare in constant time.
import crypto from 'node:crypto';

export const secretKeyOf = (projectKey) => `agent-secret:${projectKey}`;
export const SECRET_HASHES = 'agent-secret-hash:';
export const secretHashKeyOf = (projectKey) => `${SECRET_HASHES}${projectKey}`;
const SECRET_RE = /^br1\.([A-Z][A-Z0-9_]+)\.[A-Za-z0-9_-]{43}$/;
// The project a secret says it is for, or null. Not proof of anything until its hash has matched.
export const secretProject = (secret) => SECRET_RE.exec(String(secret ?? ''))?.[1] ?? null;

export function generateInstallSecret(projectKey, randomBytes = crypto.randomBytes) {
  return `br1.${projectKey}.${randomBytes(32).toString('base64url')}`;
}

export const hashSecret = (secret) => crypto.createHash('sha256').update(String(secret)).digest('hex');

export function secretRecord(secret, actor, at = new Date().toISOString(), previous = null) {
  return {
    hash: hashSecret(secret),
    createdAt: previous?.createdAt || at,
    rotatedAt: previous ? at : null,
    updatedBy: actor || null,
  };
}

// What Setup shows for one project. Never the secret itself.
export const secretStatus = (projectKey, record) => ({ projectKey, createdAt: record?.createdAt || null, rotatedAt: record?.rotatedAt || null });

const HEX = /^[0-9a-f]{64}$/i;
// Constant-time check of a presented secret against the stored hash.
export function secretMatches(given, hash) {
  if (!given || typeof given !== 'string' || typeof hash !== 'string' || !HEX.test(hash)) return false;
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(given).digest(), Uint8Array.from(hash.match(/../g), (b) => parseInt(b, 16)));
}
