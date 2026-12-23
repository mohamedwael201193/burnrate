// Personal data: Burnrate stores one kind, the Atlassian account ID of whoever set, asked for, approved or rejected
// a budget. No name, no email, no avatar. Atlassian requires apps that store account IDs to report them on a cycle
// and to erase the ones it says are closed:
//   https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
// A weekly scheduled trigger runs this for each installation. The ledger keeps its amounts and dates; only the person
// is removed from it, so receipts still add up.
import { CLOSED_ACCOUNT, SAMPLE_AGENT, SAMPLE_SCRIPT, isGenericIdentity } from './budget.js';

export const ID_FIELDS = new Set(['who', 'by', 'approvedBy', 'rejectedBy', 'confirmedBy', 'updatedBy']);
export const isAccount = (v) => typeof v === 'string' && !isGenericIdentity(v) && v !== SAMPLE_AGENT && v !== SAMPLE_SCRIPT;

// Every account ID in a stored record, with the oldest time it was written: {id -> ISO time}.
export function accountsIn(record, found = new Map(), at = null) {
  if (!record || typeof record !== 'object') return found;
  // Text only: on an array, record.at is JavaScript's own function, and one entry without a date would spoil the whole report.
  const own = [record.at, record.updatedAt, record.createdAt].find((x) => typeof x === 'string' && x) || at;
  for (const [k, v] of Object.entries(record)) {
    if (ID_FIELDS.has(k) && isAccount(v)) { if (own && (!found.has(v) || own < found.get(v))) found.set(v, own); else if (!found.has(v)) found.set(v, null); }
    else if (v && typeof v === 'object') accountsIn(v, found, own);
  }
  return found;
}

// Replace the given account IDs in place. Returns how many fields changed.
export function eraseAccounts(record, ids) {
  let n = 0;
  if (!record || typeof record !== 'object') return n;
  for (const [k, v] of Object.entries(record)) {
    if (ID_FIELDS.has(k) && ids.has(v)) { record[k] = CLOSED_ACCOUNT; n += 1; } else if (v && typeof v === 'object') n += eraseAccounts(v, ids);
  }
  return n;
}

// deps: {
//   ledgers() -> [ledger]                       every ledger on this installation
//   transact(issueKey, fn)                      the same write queue every other change uses
//   records() -> [{key, value}], saveRecord     the other places an ID is kept: project caps, install-secret record
//   report([{accountId, updatedAt}]) -> [{accountId, status: 'closed' | 'updated'}]     Atlassian's reporting API
//   lastRun() -> ISO | null, saveRun(ISO)
// }
// Nothing is cached about an account besides its ID, so 'updated' needs no change: the finished run is the new date.
export async function runPrivacyCycle(deps, at = new Date().toISOString()) {
  const [ledgers, records, lastRun] = [await deps.ledgers(), await deps.records(), await deps.lastRun()];
  const found = new Map();
  for (const l of ledgers) accountsIn(l, found);
  for (const r of records) accountsIn(r.value, found);
  const accounts = [...found].map(([accountId, first]) => ({ accountId, updatedAt: [first, lastRun].filter(Boolean).sort().at(-1) || at }));
  const answers = accounts.length ? await deps.report(accounts) : [];
  const closed = new Set(answers.filter((a) => a.status === 'closed').map((a) => a.accountId));
  let erased = 0;
  if (closed.size) {
    for (const l of ledgers) if ([...accountsIn(l).keys()].some((id) => closed.has(id))) erased += await deps.transact(l.issueKey, (fresh) => ({ value: eraseAccounts(fresh, closed) }));
    for (const r of records) { const n = eraseAccounts(r.value, closed); if (n) { await deps.saveRecord(r.key, r.value); erased += n; } }
  }
  await deps.saveRun(at);
  return { reported: accounts.length, closed: closed.size, updated: answers.length - closed.size, erased };
}
