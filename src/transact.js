// Ledger transactions: serialize every read-modify-write of one issue's ledger.
//
// Two layers, because Forge functions run in many instances at once:
//  1. an in-process promise chain per issue (same instance never races itself), and
//  2. a cross-instance KVS lock: `kvs.set(lockKey, {token, expiresAt}, {keyPolicy:'FAIL_IF_EXISTS'})`
//     is an atomic create-if-absent, so exactly one instance wins; losers retry with
//     backoff until a deadline, then throw (callers decide: the validator refuses, ingest
//     asks the exporter to retry, panel/MCP surface an error).
//
// No KVS ttl on the lock key: expired-but-unswept keys still block FAIL_IF_EXISTS
// (Atlassian storage team, community 102136), so a ttl lease can ghost for hours.
// Instead expiry is logical (expiresAt in the value): a lock leaked by a dead instance
// is taken over by overwrite once expired, then verified by re-read.
//
// Honest limits (best possible on plain KVS keys; strict mutual exclusion needs a
// manifest-declared custom entity + conditional kvs.transact(), i.e. migrating every
// ledger — not done here):
//  - takeover of an expired lock is overwrite + verify, not atomic: two takers racing
//    in the same milliseconds could both proceed. Normal acquisition (create-if-absent)
//    and normal release (delete) are exact; the race needs a crashed holder AND two
//    waiters arriving after expiry at the same instant.
//  - if a critical section ran past the logical expiry, another instance could take
//    over; the section is one KVS get + one KVS set (the Jira property mirror runs
//    AFTER release, via afterSave), normally well under a second against a 20 s expiry.
//  - release is get-compare-delete; a lock expiring and being re-acquired between the
//    compare and the delete could lose the new owner's lock. Same expiry argument.
// Without tryLock (local harness/tests) only layer 1 applies — single process only.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class LockTimeoutError extends Error {
  constructor(issueKey) {
    super(`Burnrate ledger for ${issueKey} is busy (another writer holds the lock); retry`);
    this.name = 'LockTimeoutError';
    this.code = 'BURNRATE_LOCK_TIMEOUT';
  }
}

// deps: {
//   load(issueKey) -> ledger, save(ledger) -> void        (save = durable write only)
//   afterSave?(ledger) -> void                            (runs after lock release; errors swallowed by caller impl)
//   tryLock?(issueKey, token) -> Promise<boolean>         (throws on contention or outage; both are retried)
//   releaseLock?(issueKey, token) -> Promise<void>
//   deadlineMs?, token?() -> string
// }
// fn(ledger) returns {value, save?} or a plain value. The ledger is saved when fn
// mutated it (snapshot compare — this also persists reservation expiry on a refused
// operation) or when fn returns save:true. If fn throws, nothing is saved.
const uuid = () => globalThis.crypto.randomUUID();
// Take `name` with tryLock, retrying with backoff until the deadline. Without tryLock there is nothing to take.
async function acquire({ tryLock, deadlineMs, token }, name) {
  if (!tryLock) return null;
  const tok = token();
  const deadline = Date.now() + deadlineMs;
  let delay = 25;
  let lastErr;
  for (;;) {
    try {
      if (await tryLock(name, tok)) return tok;
    } catch (e) { lastErr = e; }
    if (Date.now() >= deadline) throw lastErr && lastErr.code !== 'BURNRATE_LOCK_TIMEOUT' && delay > 200 ? lastErr : new LockTimeoutError(name);
    await sleep(delay + Math.random() * delay);
    delay = Math.min(250, delay * 2);
  }
}

// One holder at a time per name, for work that is not one ledger's transaction (the project cap, src/project.js).
export function createMutex({ tryLock, releaseLock, deadlineMs = 10000, token = uuid }) {
  return async function withLock(name, fn) {
    const tok = await acquire({ tryLock, deadlineMs, token }, name);
    try { return await fn(); }
    finally { if (tok && releaseLock) { try { await releaseLock(name, tok); } catch { /* logical expiry frees it */ } } }
  };
}

export function createTransact({ load, save, afterSave, tryLock, releaseLock, deadlineMs = 5000, token = uuid }) {
  const chains = new Map();

  async function runLocked(issueKey, fn) {
    const tok = await acquire({ tryLock, deadlineMs, token }, issueKey);
    let ledger;
    let saved = false;
    try {
      ledger = await load(issueKey);
      const before = JSON.stringify(ledger);
      const out = await fn(ledger);
      const isBox = out && typeof out === 'object' && ('value' in out || 'save' in out);
      if ((isBox && out.save === true) || JSON.stringify(ledger) !== before) {
        await save(ledger);
        saved = true;
      }
      return isBox ? out.value : out;
    } finally {
      if (tok && releaseLock) { try { await releaseLock(issueKey, tok); } catch { /* TTL frees it */ } }
      if (saved && afterSave) { try { await afterSave(ledger); } catch { /* mirror is best-effort */ } }
    }
  }

  return function transact(issueKey, fn) {
    const prev = chains.get(issueKey) || Promise.resolve();
    const run = prev.then(() => runLocked(issueKey, fn), () => runLocked(issueKey, fn));
    chains.set(issueKey, run.catch(() => {}));
    return run;
  };
}

// Fallback for deps without transact (local harness, unit tests): same save-if-changed
// contract, in-process only. Production deps always provide transact.
export async function mutate(deps, issueKey, fn) {
  if (deps.transact) return deps.transact(issueKey, async (l) => ({ value: await fn(l) }));
  const l = await deps.load(issueKey);
  const before = JSON.stringify(l);
  const value = await fn(l);
  if (JSON.stringify(l) !== before) await deps.save(l);
  return value;
}

// KVS lock adapter (injectable for tests). get/set/del are the raw KVS operations;
// set must throw when keyPolicy FAIL_IF_EXISTS finds an existing key.
export function createKvsLock({ get, set, del, lockKey, expiryMs = 20000, sleepMs = sleep }) {
  return {
    async tryLock(issueKey, token) {
      const k = lockKey(issueKey);
      const value = { token, expiresAt: Date.now() + expiryMs };
      try {
        await set(k, value, { keyPolicy: 'FAIL_IF_EXISTS' });
        return true;
      } catch (e) {
        // Contention or outage: only an expired lock may be taken over; anything
        // else rethrows so createTransact retries and eventually surfaces it.
        let cur;
        try { cur = await get(k); } catch { throw e; }
        if (!cur || typeof cur.expiresAt !== 'number' || cur.expiresAt > Date.now()) throw e;
        await set(k, value); // takeover of a leaked lock (see honest limits above)
        await sleepMs(30 + Math.random() * 70); // let a racing taker overwrite, then verify
        const after = await get(k);
        if (after?.token !== token) throw e; // lost the takeover race; retry as a waiter
        return true;
      }
    },
    async releaseLock(issueKey, token) {
      const k = lockKey(issueKey);
      const cur = await get(k);
      if (cur?.token === token) await del(k);
    },
  };
}
