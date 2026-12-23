// Site-wide settings, one KVS record: {tickets, doneProof, spendProof, selfConfirm, maxPointUsd, updatedAt, updatedBy}.
// spendProof 'provider' is strict verification: Done also needs a current usage receipt signed by the organisation's gateway
// or usage log (src/provider.js). It needs a key only a site admin can add, so it is off until one is.
// doneProof 'agent-touched', the default: an issue needs a receipt once anything on it points to AI work (a budget, a
// reservation, a request, cost, a stop, or a line in the provider's log). A ticket only people worked on closes freely.
// 'every-issue' asks for one on those too, which also catches an agent that never contacted Burnrate.
// selfConfirm 'refuse', the default: the account an agent reserved under cannot confirm that agent's cost. 'allow' is
// single-user mode, for a site with one admin; every such confirmation is labelled.
// maxPointUsd: the most one reported request may cost. More is not counted, and a person has to look (applyPoints in budget.js).
// When Burnrate cannot check, Done refuses, and no setting changes that. A record from before 4.1 may still hold doneOnError;
// it is ignored. Tickets stay optional without a record, so an
// existing install keeps counting cost; at Done, cost with no ticket needs a person either way.
export const SETTINGS_KEY = 'site-settings';
export const TICKET_MODES = ['required', 'optional'];
export const DONE_PROOF = ['agent-touched', 'every-issue'];
export const SELF_CONFIRM = ['refuse', 'allow'];
export const SPEND_PROOF = ['reported', 'provider'];
export const MAX_POINT_USD = [10000, 1000, 100];

export function normalizeSettings(raw) {
  const explicit = Boolean(raw) && typeof raw === 'object';
  return {
    ticketsRequired: explicit && raw.tickets === 'required',
    doneProof: explicit && raw.doneProof === 'every-issue' ? 'every-issue' : 'agent-touched',
    spendProof: explicit && raw.spendProof === 'provider' ? 'provider' : 'reported',
    selfConfirm: explicit && raw.selfConfirm === 'allow' ? 'allow' : 'refuse',
    maxPointUsd: explicit && MAX_POINT_USD.includes(raw.maxPointUsd) ? raw.maxPointUsd : MAX_POINT_USD[0],
    explicit,
  };
}
