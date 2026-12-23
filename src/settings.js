// Site-wide settings, one KVS record: {tickets, doneOnError, doneProof, spendProof, updatedAt, updatedBy}.
// spendProof 'provider' is strict verification: Done also needs a current usage receipt signed by the organisation's gateway
// or usage log (src/provider.js). It needs a key only a site admin can add, so it is off until one is.
// Done is strict with no record at all: it refuses when Burnrate cannot check, and every issue needs a receipt. A site
// admin can relax either. Tickets stay optional without a record, so an existing install keeps counting cost; at Done,
// cost with no ticket needs a person either way.
export const SETTINGS_KEY = 'site-settings';
export const TICKET_MODES = ['required', 'optional'];
export const DONE_ON_ERROR = ['block', 'allow'];
export const DONE_PROOF = ['every-issue', 'agent-work'];
export const SPEND_PROOF = ['reported', 'provider'];

export function normalizeSettings(raw) {
  const explicit = Boolean(raw) && typeof raw === 'object';
  return {
    ticketsRequired: explicit && raw.tickets === 'required',
    doneOnError: explicit && raw.doneOnError === 'allow' ? 'allow' : 'block',
    doneProof: explicit && raw.doneProof === 'agent-work' ? 'agent-work' : 'every-issue',
    spendProof: explicit && raw.spendProof === 'provider' ? 'provider' : 'reported',
    explicit,
  };
}
