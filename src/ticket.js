// Reservation tickets. A reservation made through the Atlassian MCP server returns a one-time bearer ticket; the first
// agent session that presents it is bound to that reservation, and from then on that session's reported cost is
// accepted against it, up to its amount. There is no signing key: the ticket ends in 32 random bytes, and the ledger
// keeps only a SHA-256 that commits to the issue, reservation id, owner, amount and expiry, so none can be altered.
// The ticket is returned to its caller and written nowhere else. On its own it opens nothing: whoever presents it also names the
// account that reserved, so a ticket copied out of a log or a chat is refused.
import crypto from 'node:crypto';
import { RESERVATION_TTL_MS, adoptHeld, expireReservations, pushEvent, refusal } from './budget.js';

// brt.<ISSUE-KEY>.<res-id>.<43 characters of base64url>
export const TICKET_RE = /^brt\.([A-Z][A-Z0-9_]+-\d+)\.(res-\d+)\.([A-Za-z0-9_-]{43})$/;

const sha256 = (text) => crypto.createHash('sha256').update(String(text));
// What a session is called on the ledger and in summaries: the raw session id stays out of both.
export const sessionTag = (id) => sha256(id).digest('hex').slice(0, 16);

const ticketHash = (issueKey, r, random) => sha256(JSON.stringify([issueKey, r.id, r.who, r.amountUsd, r.expiresAt, random])).digest('hex');
// Constant time, over digests so the two sides always have one length.
const sameText = (a, b) => crypto.timingSafeEqual(sha256(a).digest(), sha256(b).digest());

// Puts a new ticket on reservation `r`; any earlier ticket for it stops working.
export function mintTicket(l, r, randomBytes = crypto.randomBytes) {
  r.expiresAt = r.expiresAt || new Date(Date.parse(r.at) + RESERVATION_TTL_MS).toISOString();
  const random = randomBytes(32).toString('base64url');
  r.ticketHash = ticketHash(l.issueKey, r, random);
  return { ticket: `brt.${l.issueKey}.${r.id}.${random}`, expiresAt: r.expiresAt };
}

// Verify a presented ticket and bind it to the session. `actor` is the account id that reserved, and it is required.
// Mutates the ledger: the caller saves it.
export function redeemTicket(l, { ticket, sessionId, actor } = {}, at = new Date().toISOString()) {
  expireReservations(l, at);
  const given = typeof ticket === 'string' ? ticket.trim() : '';
  if (!given) return refusal('TICKET_MISSING', 'No ticket was presented. Reserve budget through the Atlassian MCP server to get one.');
  const parts = TICKET_RE.exec(given);
  if (!parts) return refusal('TICKET_FORGED', 'That is not a Burnrate ticket.');
  const [, issueKey, id, random] = parts;
  if (issueKey !== l.issueKey) return refusal('TICKET_WRONG_ISSUE', `That ticket is for ${issueKey}, not ${l.issueKey}.`);
  const r = (l.reservations || []).find((x) => x.id === id);
  if (!r?.ticketHash || !sameText(r.ticketHash, ticketHash(l.issueKey, r, random))) {
    return refusal('TICKET_FORGED', 'That ticket does not match any reservation on this issue. It may have been replaced by a newer one.');
  }
  const by = typeof actor === 'string' ? actor.trim() : '';
  if (!by) return refusal('TICKET_NO_ACTOR', `The ticket for ${id} came without the account that reserved it. Set BURNRATE_ACTOR to that Atlassian account ID.`);
  if (by !== r.who) return refusal('TICKET_WRONG_ACTOR', `${id} was reserved by a different account.`);
  if (r.status === 'expired' || !(Date.parse(at) <= Date.parse(r.expiresAt))) return refusal('TICKET_EXPIRED', `The ticket for ${id} has expired. Reserve again.`);
  const tag = typeof sessionId === 'string' && sessionId.trim() && sessionId !== 'unknown' ? sessionTag(sessionId) : null;
  const bound = Boolean(tag) && r.session === tag;
  if (r.status !== 'open' && !bound) return refusal('TICKET_CLOSED', `${id} is ${r.status}. Reserve again.`);
  if (r.session && !bound) return refusal('TICKET_REUSED', `The ticket for ${id} is already in use by another session. Each session reserves for itself.`);
  if (!tag) return refusal('TICKET_NO_SESSION', 'A ticket is bound to a session, and no session id was given.');
  if (!bound) {
    r.session = tag;
    r.redeemedAt = at;
    l.updatedAt = at;
    pushEvent(l, { at, kind: 'ticket', id });
    adoptHeld(l, r, sessionId, at);
  }
  return { ok: true, reservationId: id, remainingUsd: r.remainingUsd, expiresAt: r.expiresAt, already: bound };
}
