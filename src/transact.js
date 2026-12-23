// Ledger transactions: serialize every read-modify-write of one issue's ledger.
//
// Three layers, because Forge functions run in many instances at once:
//  1. an in-process promise chain per issue (same instance never races itself);
//  2. a cross-instance lock record {token, expiresAt}, created only if absent, so exactly one instance wins. Losers retry
//     with backoff until a deadline, then throw (callers decide: the validator refuses, ingest asks the exporter to retry,
//     panel and MCP surface an error);
//  3. a revision counter beside each ledger (src/receipt.js). A save commits only if the counter still has the value read with
//     the ledger, in one storage transaction with the ledger itself. So a holder that stalled past its lock's expiry
//     cannot overwrite what the next holder wrote: its save fails and nothing is written.
//
// A lock left by a dead instance expires logically (expiresAt in the value). No KVS ttl: expired-but-unswept keys still
// block a create-if-absent (Atlassian storage team, community 102136), so a ttl lease can ghost for hours. Taking over an
// expired lock is a compare-and-set on its token: of any number of takers, storage lets one through. Release deletes the
// lock only while it still carries the releaser's token.
//
// What is left: the project cap's lock (createMutex) covers two different ledgers, so its holder has no counter to stop it. If it
// stalled for more than 20 seconds between its check and its save, a second issue could reserve against the same cap.
// Without tryLock (local harness/tests) only layer 1 applies: single process only.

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

// Lock over conditional storage (injectable for tests). Each of the three writes is one atomic storage operation and throws
// when its condition does not hold: create (the key is absent), replace and remove (the stored token is the given one).
export function createKvsLock({ get, create, replace, remove, lockKey, expiryMs = 20000 }) {
  return {
    async tryLock(name, token) {
      const k = lockKey(name);
      const value = { token, expiresAt: Math.ceil((Date.now() + expiryMs) / 1000) }; // seconds: a Forge integer has 32 bits
      try {
        await create(k, value);
        return true;
      } catch (e) {
        // Contention or outage: only an expired lock may be taken over; anything
        // else rethrows so the caller retries and eventually surfaces it.
        let cur;
        try { cur = await get(k); } catch { throw e; }
        if (!cur || !(cur.expiresAt * 1000 <= Date.now())) throw e;
        await replace(k, value, cur.token); // another taker came first: this throws, and we wait like anybody else
        return true;
      }
    },
    releaseLock: (name, token) => remove(lockKey(name), token),
  };
}
