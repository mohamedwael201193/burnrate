// Per-install shared secret, generated in-app (Setup tab) so a fresh install
// needs no `forge variables set` step and no secret ever lives in the repo.
//
// Storage, two halves:
//  - the plaintext lives ONLY in Forge KVS secret storage
//    (kvs.setSecret/getSecret — encrypted at rest by Forge), so an admin can
//    reveal it again in Setup and paste it into Claude Code;
//  - a plain KVS record holds only its SHA-256 hash + metadata, and the
//    webtriggers compare hashes in constant time. A leaked ledger/record
//    dump therefore does not leak a usable secret.
// The legacy BURNRATE_SECRET Forge variable is still accepted when set
// (existing installs keep working); Setup says so plainly, because rotating
// the in-app secret does not revoke a variable an admin left behind.
import crypto from 'node:crypto';

export const INSTALL_SECRET_KEY = 'install-secret';
export const INSTALL_SECRET_HASH_KEY = 'install-secret-hash';

export function generateInstallSecret(randomBytes = crypto.randomBytes) {
  return `br_${randomBytes(32).toString('base64url')}`;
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

export function secretStatus(record, { envConfigured = false, revealable = false } = {}) {
  return {
    configured: Boolean(record?.hash) || envConfigured,
    source: record?.hash ? 'in-app' : envConfigured ? 'forge-variable' : 'none',
    inAppConfigured: Boolean(record?.hash),
    envConfigured: Boolean(envConfigured),
    // Plaintext is in KVS secret storage, so an admin can reveal it. A hash
    // record without the secret half (partial write) can only be rotated.
    revealable: Boolean(record?.hash) && revealable,
    createdAt: record?.createdAt || null,
    rotatedAt: record?.rotatedAt || null,
  };
}

// Constant-time check of a presented secret against stored hashes and/or
// legacy plaintext secrets. Empty candidates never match.
export function secretMatches(given, { hashes = [], secrets = [] } = {}) {
  if (!given || typeof given !== 'string') return false;
  const givenHash = crypto.createHash('sha256').update(given).digest();
  let ok = false;
  for (const h of hashes) {
    if (typeof h !== 'string' || !/^[0-9a-f]{64}$/i.test(h)) continue;
    if (crypto.timingSafeEqual(givenHash, Buffer.from(h, 'hex'))) ok = true;
  }
  for (const s of secrets) {
    if (!s) continue;
    const other = crypto.createHash('sha256').update(String(s)).digest();
    if (crypto.timingSafeEqual(givenHash, other)) ok = true;
  }
  return ok;
}
