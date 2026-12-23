// Reading a key that may not exist yet, without an error.
//
// kvs.get answers a missing key with HTTP 404. The client turns that into undefined, so the app worked, but every
// refresh of a panel or dashboard asks for keys that normally do not exist (no project cap, no agent secret, an
// issue nobody has budgeted), and each one was counted as a failed API request in the Developer Console.
// batchGet reads the same store and lists missing keys in a 200 answer instead.
//
// "Could not read" must never be mistaken for "not set". So a key batchGet reports with any other code is asked for
// once more with kvs.get, which answers undefined only when the key is missing and throws on a real failure.
const MISSING = 'KEY_NOT_FOUND';
const MAX_KEYS = 25; // per batchGet call

export function createReader(kvs) {
  // entity: the name of a custom entity in manifest.yml, or nothing for plain keys.
  async function readMany(keys, entity) {
    const wanted = [...new Set(keys)]; // a repeated key makes the whole batch fail
    const found = new Map();
    for (let i = 0; i < wanted.length; i += MAX_KEYS) {
      const { successfulKeys = [], failedKeys = [] } = await kvs.batchGet(wanted.slice(i, i + MAX_KEYS).map((key) => (entity ? { key, entityName: entity } : { key })));
      for (const { key, value } of successfulKeys) found.set(key, value);
      for (const { key, error } of failedKeys) {
        if (error?.code === MISSING) continue;
        const value = await (entity ? kvs.entity(entity) : kvs).get(key);
        if (value !== undefined) found.set(key, value);
      }
    }
    return found;
  }
  return { readMany, read: async (key, entity) => (await readMany([key], entity)).get(key) ?? null };
}
