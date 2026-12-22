# The same refactor, checked before each request (2026-12-22)

**Where:** Burnrate's production code on the **local harness**, which stands in for Jira. This is not a Forge install, and the gate has not run against one yet.

**Raw capture:** [`gate-session.json`](gate-session.json): every hold, cost, ledger event, tool call and answer. Long texts are shortened.

[Five runs with the hook alone](BILLING-SESSION.md) showed that a stop between tool calls is late: four ended $0.03 to $0.13 over. The gate, [`hooks/burnrate-gate.mjs`](../../hooks/burnrate-gate.mjs), checks **before** the money is spent. It is a small program on the developer's machine, between Claude Code and the model API.

## What it does before each request

1. Counts the prompt with the API's own token counter, which is free, and prices it at the most it can cost.
2. Reads what the ticket has left, minus what other requests are holding right now.
3. Lowers the longest allowed answer so that the prompt plus that answer fits, and holds that amount.
4. If not even a short answer fits, it does not send the request. It asks a person in Jira and waits for the approval, 300 seconds by default (`BURNRATE_GATE_WAIT`). Then it stops, and you continue with `--continue`.
5. Afterwards it puts the real cost on the ticket, worked out from the usage in the API's answer, and gives the rest of the hold back.

## What happened

The same 14-file task and model as before (Claude Code with Opus). Budgets and approvals were set by a script.

| Run | Budget | What happened | Spent | Over | Tests that pass |
|---|---|---|---|---|---|
| 1 | $0.20 | The agent saw that the job needs more, asked for +$0.60 and stopped | $0.0836 | — | 3 of 20 |
| 2 | $0.20 | The same: it asked for +$1.00 and stopped | $0.1227 | — | 3 of 20 |
| 3 | $0.35 | It read everything, tried to write all files in one shell command, which its permissions refused, asked for +$0.40 and stopped | $0.3014 | — | 3 of 20 |
| 4 | $0.35 | One file per step. After 9 of 14 files **the gate did not send the next request**: $0.0456 left, and it could cost $0.0476 | $0.3044 | — | 16 of 21 |
| 5 | $0.40 | One file per step. The gate held a request; 70 seconds later it went on by itself, after an approval of +$0.20. The agent then ended its turn, because our 80% note still told it to stop and wait. We changed that note | $0.3821 of $0.60 | — | 18 of 21 |
| 6 | $0.40 | The same: held, approved (+$0.40), went on by itself, and ended early again, not knowing about the approval. The hook now tells it | $0.4082 of $0.80 | — | 18 of 21 |
| 7 | $0.40 | **The whole chain in one session.** At $0.3569 the gate held the next request. A scripted approval of +$0.40 came after 12 seconds, the same request went on by itself, and the agent finished all 14 files. Nobody typed a second prompt | $0.5389 of $0.80 | — | 21 of 21 |

- **None of the seven ended over its budget,** and none of their 103 requests cost more than was held for it.
- **The ledger equals Claude Code's own total in every run,** to the last digit.
- **An eighth, short run used Opus 5.6** on $0.20, after we added that model's price: two requests, the third held at $0.1672, total equal again.
- **A budget that is too small stays too small.** This job costs $0.33 to $0.55. With the hook alone, two runs finished it by going over. The gate does not allow that, so runs 1 to 3 ended with no file changed, and money left for a person to decide about.

## Run 7, step by step

| Time (UTC) | What happened | On the ledger |
|---|---|---|
| 12:42:30 | A person's budget, set by the script: $0.40 | $0 |
| 12:42:43 | The agent reserves $0.30 and starts, one file at a time | |
| 12:43:47 | It asks for +$0.40: "8 of 14 files migrated to cents, tests passing" | |
| 12:43:50 | **The gate holds the next request:** $0.0431 left, and it can cost $0.0460 | $0.3569 of $0.40 |
| 12:44:00 | Approved by the script. New limit $0.80 | |
| 12:44:05 | The same request has been sent and answered. It cost $0.0177 | $0.3746 |
| 12:44:43 | Last file written; 21 of 21 tests pass at the end | $0.5389 of $0.80 |

## Claude Code's own limit, for comparison

`claude --max-budget-usd` stops a run in print mode. Same task, same model, no Burnrate stop in the way:

| Limit | Spent | Over | Tests that pass |
|---|---|---|---|
| $0.20 | $0.2200 | $0.020 | 3 of 20 |
| $0.35 | $0.3152 | — | 3 of 20 |
| $0.35 | $0.3054 | — | 15 of 21 |

It went over once, by two cents, and held twice: Claude is told about this limit and stopped by itself. So for one run it is a good tool. It belongs to that run and to whoever starts it. The gate's limit belongs to the ticket: it counts every session, a person raises it in Jira, and the waiting request then goes on.

## Two faults we fixed on the way

Two earlier runs on $0.20 stopped far too soon, at $0.13 and $0.02. In the first, a log file that could not be written stopped the gate from booking a cost. In the second, the gate did not recognise a conversation the API had already cached and priced it several times too high. Both are fixed and have a test. Neither went over.

## What can still pass it

- **Claude Code started without it.** Then only the hook and the Done check are left.
- **A cache entry that disappears early.** The gate prices a part of the prompt at the cached rate for 55 minutes at most after it saw the API cache it. If the API drops it sooner, that request costs more than was held.
- **Web search results.** They add input tokens after the request was priced. The fee per search is held; those tokens are not.
- **Another machine on the same ticket at the same moment.** Each gate knows its own open requests, not those of the other one.
- **A price that changed.** The price list is in the file. A model that is not in it is refused.

Other agents than Claude Code have not been tried with it.
