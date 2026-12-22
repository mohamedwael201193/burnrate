// Site-wide settings, one KVS record: {tickets: 'required'|'optional', doneOnError: 'allow'|'block', updatedAt, updatedBy}.
// No record means optional and allow, so an existing install behaves as before until a site admin turns tickets on.
export const SETTINGS_KEY = 'site-settings';
export const TICKET_MODES = ['required', 'optional'];
export const DONE_ON_ERROR = ['allow', 'block'];

export function normalizeSettings(raw) {
  const explicit = Boolean(raw) && typeof raw === 'object';
  return {
    ticketsRequired: explicit && raw.tickets === 'required',
    doneOnError: explicit && raw.doneOnError === 'block' ? 'block' : 'allow',
    explicit,
  };
}
