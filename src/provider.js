// Provider receipts: the organisation's own LLM gateway or usage log tells Burnrate what an issue really cost.
//
// Every other figure in Burnrate starts on the machine the agent runs on. This one does not. A job the organisation runs next to
// its gateway (connectors/provider-receipt.mjs) reads the usage log, adds up the cost per issue and signs the totals with an
// Ed25519 key. Burnrate holds only the public half, which a site admin pastes into Setup, so neither an agent, nor a
// developer holding the install secret, nor Burnrate itself can make such a receipt.
//
// A receipt says: "the log has been read up to `through`; these issues have cost this much so far". Totals are cumulative, so a
// lost receipt is made good by the next one. An older receipt sent again is refused.
//
// What it does not do: see cost that never passed the gateway (a private API key), or know which issue a call was for better
// than the gateway does. With one gateway key per issue, the agent does not choose.
import crypto from 'node:crypto';
import { applyVerified } from './budget.js';

export const PROVIDER_KEY = 'provider-key'; // {publicKey, keyId, updatedAt, updatedBy}
export const PROVIDER_COVERAGE = 'provider-coverage'; // {receipt, signature}: the last complete receipt, checked again on every read
export const MAX_ISSUES = 25; // each is a ledger write, and a Forge function has 25 seconds
const MAX_BODY = 60000;
const MAX_USD = 1000000;
const AHEAD_MS = 5 * 60 * 1000; // clocks differ; a log cannot have been read up to tomorrow
const KEY_RE = /^brk_([A-Za-z0-9_-]{43})$/;
const ISSUE_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
const B64_RE = /^[A-Za-z0-9_-]+$/;

export const isPublicKey = (text) => KEY_RE.test(String(text ?? '').trim());
export const keyIdOf = (publicKey) => crypto.createHash('sha256').update(publicKey).digest('hex').slice(0, 12);
export const keyRecord = (text, actor, at = new Date().toISOString()) => {
  const publicKey = String(text).trim();
  return { publicKey, keyId: keyIdOf(publicKey), updatedAt: at, updatedBy: actor };
};

function signed(body, publicKey) {
  const { receipt, signature } = body || {};
  if (typeof receipt !== 'string' || typeof signature !== 'string' || receipt.length > MAX_BODY || !B64_RE.test(receipt) || !B64_RE.test(signature)) return false;
  const x = KEY_RE.exec(publicKey)?.[1];
  if (!x) return false;
  try {
    const key = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
    return crypto.verify(null, Buffer.from(receipt), key, Buffer.from(signature, 'base64url'));
  } catch { return false; }
}

const isAmount = (n) => Number.isFinite(n) && n >= 0 && n <= MAX_USD;
// What a signed receipt says, or {error}. Checked in full before anything is written.
export function readReceipt(text, at = Date.now()) {
  let r;
  try { r = JSON.parse(Buffer.from(text, 'base64url').toString('utf8')); } catch { return { error: 'the receipt is not JSON' }; }
  if (r?.v !== 1) return { error: 'unknown receipt version' };
  const through = Date.parse(r.through);
  if (!Number.isFinite(through)) return { error: '`through` must be a time' };
  if (through > at + AHEAD_MS) return { error: '`through` is in the future' };
  if (typeof r.source !== 'string' || !/^[\w .:-]{1,40}$/.test(r.source)) return { error: '`source` must be a short name' };
  if (!Array.isArray(r.issues) || r.issues.length > MAX_ISSUES) return { error: `\`issues\` must be a list of at most ${MAX_ISSUES}` };
  const seen = new Set();
  for (const i of r.issues) {
    if (!ISSUE_RE.test(i?.issueKey) || seen.has(i.issueKey)) return { error: 'each issue needs its own key, such as BURN-1' };
    if (!isAmount(i.usd)) return { error: `${i.issueKey}: \`usd\` must be an amount` };
    if (i.requests !== undefined && !(Number.isInteger(i.requests) && i.requests >= 0)) return { error: `${i.issueKey}: \`requests\` must be a count` };
    seen.add(i.issueKey);
  }
  if (r.unmappedUsd !== undefined && !isAmount(r.unmappedUsd)) return { error: '`unmappedUsd` must be an amount' };
  return { through: new Date(through).toISOString(), source: r.source, issues: r.issues, more: r.more === true, unmappedUsd: r.unmappedUsd ?? null };
}

// How far the provider's log has been read, from what is stored. A stored receipt whose signature does not match the current
// key counts for nothing, whoever put it there.
export function coverageOf(keyRow, stored) {
  if (!keyRow?.publicKey) return { configured: false, through: null };
  const base = { configured: true, keyId: keyRow.keyId, through: null };
  if (!signed(stored, keyRow.publicKey)) return base;
  const r = readReceipt(stored.receipt, Infinity);
  return r.error || r.more ? base : { ...base, through: r.through, source: r.source, unmappedUsd: r.unmappedUsd };
}

// deps.provider: { getKey() -> record | null, getCoverage() -> stored | null, setCoverage(stored), lock(fn) }
// deps.jira?.comment(issueKey, text)
const no = (status, code, reason, more = {}) => ({ status, body: { ok: false, code, reason, ...more } });
const AT_ONCE = 5;
export async function acceptReceipt(body, deps, { say = async () => {} } = {}) {
  const row = await deps.provider.getKey();
  if (!row?.publicKey) return no(503, 'NO_PROVIDER_KEY', 'No provider key is set on this site. A site admin adds one in Burnrate Setup.');
  if (!signed(body, row.publicKey)) return no(401, 'BAD_SIGNATURE', 'That receipt is not signed with the key set on this site.');
  const r = readReceipt(body.receipt);
  if (r.error) return no(400, 'BAD_RECEIPT', r.error);
  return deps.provider.lock(async () => {
    const stored = await deps.provider.getCoverage();
    const have = coverageOf(row, stored).through;
    if (have && stored.signature === body.signature) return { status: 200, body: { ok: true, through: have, repeated: true, changed: [] } };
    if (have && Date.parse(r.through) <= Date.parse(have)) return no(409, 'STALE_RECEIPT', `The log has already been read up to ${have}, so an older receipt changes nothing.`, { through: have });
    const changed = [];
    for (let i = 0; i < r.issues.length; i += AT_ONCE) {
      await Promise.all(r.issues.slice(i, i + AT_ONCE).map(async (row2) => {
        const { newGap, changed: did } = await deps.transact(row2.issueKey, (l) => ({ value: applyVerified(l, { usd: row2.usd, requests: row2.requests ?? null, through: r.through, source: r.source, keyId: row.keyId }) }));
        if (did) changed.push(row2.issueKey);
        if (newGap) await say(row2.issueKey);
      }));
    }
    // Last, so a run that broke off halfway is not taken for a complete one.
    if (!r.more) await deps.provider.setCoverage({ receipt: body.receipt, signature: body.signature });
    return { status: 200, body: { ok: true, through: r.more ? have : r.through, changed } };
  });
}
