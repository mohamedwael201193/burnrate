# Production, v2.25.0: hook payloads and Atlassian MCP calls (2026-12-22)

No secret, webtrigger URL, token or account ID is recorded here. The amounts on these issues are sample data.

## The hook against production, about 21:11 Cairo (19:11 UTC)

The hook, with its earlier opt-in setting `BURNRATE_REQUIRE_RESERVATION=atlassian`, was fed `PreToolUse` JSON by hand and read the budget from the production backup endpoint. This was not a Claude Code session.

| State of BURN-2 | Call | Decision |
|---|---|---|
| No open reservation | `Read`, `Bash` | denied, `RESERVATION_REQUIRED` |
| Reservation made through the backup endpoint | `Read` | denied: a backup reservation does not count |
| Same | the reserve tool itself | allowed |

The reservation was released afterwards.

## Atlassian MCP over OAuth

The endpoint answered OAuth calls for this app with 5 tools without a `_development` suffix. Calls made: `get-budget`, `reserve-budget` of $0.25 on BURN-2 (recorded as `via: atlassian`), `release-budget` and `spend-report`. `request-increase` was not called. The client was our own script, not Claude Code. It points to the production install, but the reply does not name the environment.

## Not shown here

No Claude Code session ran on production, and no agent cost was reported there.
