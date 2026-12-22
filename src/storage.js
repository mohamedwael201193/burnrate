// Reading a key that may not exist yet, without an error.
//
// kvs.get answers a missing key with HTTP 404. The client turns that into undefined, so the app worked, but every
// refresh of a panel or dashboard asks for keys that normally do not exist (no project cap, no install secret, an
// issue nobody has budgeted), and each one was counted as a failed API request in the Developer Console.
// batchGet reads the same store and lists missing keys in a 200 answer instead.
// Any other failure still throws: "could not read" must never be mistaken for "not set".
const MISSING = new Set(['KEY_NOT_FOUND', 'NOT_FOUND']);
const MAX_KEYS = 25; // per batchGet call

export function createReader(kvs) {
  async function readMany(keys) {
    const wanted = [...new Set(keys)]; // a repeated key makes the whole batch fail
    const found = new Map();
    for (let i = 0; i < wanted.length; i += MAX_KEYS) {
      const { successfulKeys = [], failedKeys = [] } = await kvs.batchGet(wanted.slice(i, i + MAX_KEYS).map((key) => ({ key })));
      const failed = failedKeys.find((f) => !MISSING.has(f.error?.code));
      if (failed) throw new Error(`Storage could not read a key (${failed.error?.code || 'unknown error'})`);
      for (const { key, value } of successfulKeys) found.set(key, value);
    }
    return found;
  }
  return { readMany, read: async (key) => (await readMany([key])).get(key) ?? null };
}
