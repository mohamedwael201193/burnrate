// Cheapest unblock: the smallest human grant that takes an over-budget issue
// back within budget, priced against what the agent actually asked for.
//
// Why: an agent asks for a round number (+$1.00); the human's real choices are
// approve all, reject, or guess a partial amount. This prices the fourth
// choice exactly — approve the minimum that unblocks Done and keep the rest
// ungranted. It is a decision aid only: it grants nothing, and the cheapest
// grant leaves almost no room for the agent to keep working (stated in the UI).
//
// Semantics mirror budget.js verdict(): an issue is 'over' when spent >=
// budget (or spent > 0 with no budget set, budget counting as $0), so
// unblocking needs new budget STRICTLY above spent. Grants are priced in
// whole cents — the granularity a human approves in — so the grant is the
// smallest multiple of $0.01 strictly greater than the deficit, and the
// headroom it leaves is in (0, $0.01].
//
// Pure and import-free so budget.js, the Custom UI and tests share it without
// a cycle. Invalid or missing numbers yield { needed: false } — never a
// guessed amount.

const round = (n) => Math.round(n * 1e8) / 1e8;
// Smallest whole-cent amount strictly greater than `deficit` (deficit >= 0).
// The epsilon keeps float dust (0.37000000000000005) from minting a spare cent
// when the deficit is already an exact cent amount — that case still needs
// one cent more, because budget == spent is still 'over'.
const cheapestCentAbove = (deficit) => round((Math.floor(deficit * 100 + 1e-6) + 1) / 100);

export function cheapestUnblock(input) {
  const { budgetUsd, budgetSet, spentUsd, reservedUsd = 0, requestedUsd = null } = input || {};
  const spent = Number(spentUsd);
  const budget = budgetSet ? Number(budgetUsd) : 0;
  if (!Number.isFinite(spent) || spent < 0 || !Number.isFinite(budget) || budget < 0) {
    return { needed: false, reason: 'invalid-amounts' };
  }
  // Mirrors verdict(): unconfigured with no spend is not over; an explicit
  // $0 budget with $0 spent is exhausted (spent >= budget).
  const over = budgetSet ? spent >= budget : spent > 0;
  if (!over) return { needed: false, reason: 'within-budget' };

  const deficitUsd = round(spent - budget);
  const grantUsd = cheapestCentAbove(deficitUsd);
  const reserved = Number.isFinite(Number(reservedUsd)) && Number(reservedUsd) > 0 ? Number(reservedUsd) : 0;
  // Second tier: also cover open reservation holds, so the issue leaves
  // 'at-risk' too (spent + reserved < new budget), not just 'over'.
  const coverHoldsUsd = reserved > 0 ? cheapestCentAbove(round(spent + reserved - budget)) : null;

  const requested = Number.isFinite(Number(requestedUsd)) && Number(requestedUsd) > 0
    ? round(Number(requestedUsd)) : null;
  const out = {
    needed: true,
    grantUsd,
    deficitUsd,
    headroomUsd: round(budget + grantUsd - spent),
    newBudgetUsd: round(budget + grantUsd),
    coverHoldsUsd: coverHoldsUsd !== null && coverHoldsUsd > grantUsd ? coverHoldsUsd : null,
    requestedUsd: requested,
    // Would approving the full ask actually unblock? A too-small ask is the
    // silent trap: the human approves, Done stays refused.
    requestedWouldUnblock: requested === null ? null : requested >= grantUsd,
    // Money the human can keep ungranted by part-approving the cheapest grant
    // instead of the full ask (approveIncrease already accepts a partial).
    savingVsRequestedUsd: requested !== null && requested > grantUsd ? round(requested - grantUsd) : 0,
    shortfallUsd: requested !== null && requested < grantUsd ? round(grantUsd - requested) : 0,
  };
  return out;
}
