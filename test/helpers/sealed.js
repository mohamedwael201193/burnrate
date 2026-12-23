// In-memory ledger stores that sign and check records exactly as src/index.js does on Forge.
import { createLedgerStore } from '../../src/receipt.js';

export const TEST_KEY = 'test-receipt-key';
const copy = (x) => JSON.parse(JSON.stringify(x));

// db: Map issueKey -> stored record. missing(issueKey) -> what an absent issue reads as (default: nothing stored).
export const sealedStore = (db, { missing = () => null, key = async () => TEST_KEY } = {}) => createLedgerStore({
  read: async (k) => (db.has(k) ? copy(db.get(k)) : missing(k)),
  write: async (l) => { db.set(l.issueKey, copy(l)); },
  key,
});

// For a test that edits a stored record to set up a state the app itself could have written: sign it again.
export async function resign(db, k) {
  const { proofBasis, receipt, ...rest } = db.get(k);
  db.set(k, { ...rest, proofBasis: null, receipt: null });
  const store = sealedStore(db);
  const l = await store.load(k);
  l.proofBasis = proofBasis ?? null;
  await store.save(l);
}

// A ledger as it looks when it was read from storage, validly signed, after a person confirmed its cost.
export const proven = (l) => Object.assign(l, { proofBasis: 'confirmed', unticketedUsd: 0, sealCheck: 'valid' });

// An agent secret of the shape the app makes (src/secret.js), one per project.
export const agentSecret = (projectKey = 'BURN', fill = 'test') => `br1.${projectKey}.${fill.padEnd(43, '-').slice(0, 43)}`;
