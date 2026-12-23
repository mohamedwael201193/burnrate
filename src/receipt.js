// Spend receipts. Every ledger the app writes is signed inside Forge, and every ledger it reads is checked.
//
// The signature is an HMAC-SHA256 over the whole record: every amount, who reserved, asked, approved and confirmed, every
// event, the sample mark, the ids already counted. Nothing is listed by hand, so a field added later is signed too. The key is
// made on first use, lives only in Forge's encrypted secret storage, and no resolver, MCP tool or webtrigger returns it.
//
// What it is for: a copy of the figures (the Jira issue property, which anyone who can edit an issue can write) can be
// told from the record, and a record changed by anything but this app is refused at Done until a person confirms it.
// What it does not do: prove that the cost an agent's machine reported is true, or notice an older signed record put back.
import crypto from 'node:crypto';
import { normalizeLedger } from './budget.js';

export const RECEIPT_KEY = 'receipt-key';
// 1 and 2 signed a list of amounts and left out names, events and the sample mark. Still checked, so a record signed before the
// update stays valid, and signed in full the next time it is written.
const VERSION = 3;
const bit = (v) => (v ? 1 : 0);
const none = (v) => v ?? null;

// Storage may reorder an object's keys, so they are sorted. null and missing stay different: a reservation with
// `reportedAt: null` waits for its cost, one without the field does not.
const canonical = (v) => {
  if (Array.isArray(v)) return v.map((x) => canonical(x ?? null));
  if (v && typeof v === 'object') return { of: Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, canonical(v[k])]) };
  if (typeof v === 'string') return v.toWellFormed(); // half an emoji, cut off by a length limit, may not come back as it went in
  return v;
};
const fullText = (l, r) => {
  const { receipt, sealCheck, ...record } = l;
  return JSON.stringify([r.v, r.seq, r.at, canonical(record)]);
};
// Versions 1 and 2: explicit fields in a fixed order.
const listedText = (l, r) => JSON.stringify([
  r.v, l.issueKey, r.seq, r.at, none(l.proofBasis), bit(l.budgetSet), l.budgetUsd, l.spentUsd, none(l.unticketedUsd), none(l.sampleSpendUsd),
  (l.held || []).map((h) => [none(h.session), h.code, h.usd]),
  (l.reservations || []).map((x) => [x.id, x.amountUsd, none(x.usedUsd), x.remainingUsd, x.status, none(x.ticketHash), none(x.session), none(x.reportedAt), none(x.confirmedAt)]),
  (l.increaseRequests || []).map((x) => [x.id, x.amountUsd, x.status, none(x.approvedUsd)]),
  ...(r.v === 1 ? [] : [l.verified ? [l.verified.usd, l.verified.through, none(l.verified.keyId), bit(l.verified.sample)] : null, l.offLogUsd || 0]),
]);
const signedText = (l, r) => (r.v === VERSION ? fullText(l, r) : listedText(l, r));
const sign = (l, r, key) => crypto.createHmac('sha256', key).update(signedText(l, r)).digest('hex');
const digest = (text) => crypto.createHash('sha256').update(text).digest();
const HEX = /^[0-9a-f]{64}$/;

// The stored record against its own receipt: 'valid', 'none' (never signed: written before receipts), or 'altered'.
export function checkReceipt(raw, issueKey, key) {
  if (!raw || typeof raw !== 'object') return 'none';
  const r = raw.receipt;
  // Only a signed save writes proofBasis, so a basis without a receipt was not written by this app.
  if (!r) return raw.proofBasis ? 'altered' : 'none';
  if (r.v === 1 && (raw.verified || raw.offLogUsd)) return 'altered'; // a version 1 record cannot vouch for these
  if (![1, 2, VERSION].includes(r.v) || !Number.isInteger(r.seq) || typeof r.sig !== 'string' || !HEX.test(r.sig)) return 'altered';
  const want = sign({ ...raw, issueKey }, r, key);
  return crypto.timingSafeEqual(digest(want), digest(r.sig)) ? 'valid' : 'altered';
}

// One key per installation. Two instances may both find none: the first write wins and the other reads it back.
// getSecret() -> string | undefined; createSecret(value) must fail when the key exists.
export function createReceiptKey({ getSecret, createSecret, randomBytes = crypto.randomBytes }) {
  let known = null;
  return async () => {
    if (known) return known;
    let value = await getSecret();
    if (!value) {
      try { await createSecret(randomBytes(32).toString('hex')); } catch { /* another instance made it, or storage is down: the read says which */ }
      value = await getSecret();
    }
    if (typeof value !== 'string' || !value) throw new Error('the receipt key could not be read');
    known = value;
    return value;
  };
}

// The only way ledgers are read and written. read(issueKey) -> stored record or null; write(record).
export function createLedgerStore({ read, write, key }) {
  // With the key unreadable a ledger can still be shown, but not trusted at Done, and not written.
  async function open(raw, issueKey) {
    let sealCheck = 'unchecked';
    try { sealCheck = checkReceipt(raw, issueKey, await key()); } catch { /* unchecked */ }
    return { ...normalizeLedger(raw, issueKey), sealCheck };
  }
  return {
    open,
    load: async (issueKey) => open(await read(issueKey), issueKey),
    async save(l) {
      const secret = await key();
      if (l.sealCheck === 'unchecked') throw new Error('this record could not be checked when it was read, so it was not written');
      const { sealCheck, ...record } = l;
      // An altered record keeps its broken receipt, so it stays refused until a person confirms it.
      if (sealCheck !== 'altered') {
        const r = { v: VERSION, seq: (Number.isInteger(l.receipt?.seq) ? l.receipt.seq : 0) + 1, at: new Date().toISOString() };
        record.receipt = { ...r, sig: sign(record, r, secret) };
      }
      await write(record);
      l.receipt = record.receipt;
      if (sealCheck !== 'altered') l.sealCheck = 'valid';
    },
  };
}
