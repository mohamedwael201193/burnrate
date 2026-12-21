# Live proof prep (production, freeze)
Deadline Tue 2026-12-22 22:00 EET, file 20:00. Freeze 14:00: no permission/webtrigger changes after production deploy.
Done 2026-12-22 overnight: tests 119/119, UI build, forge lint clean, production v2.10.0 deployed, installed/up-to-date on burnrate.atlassian.net + one-atlas-x0t0v.atlassian.net, legacy BURNRATE_SECRET variable removed from production, stranger probe: production MCP webtrigger without secret = 401.
BLOCKER before any of the steps below: v2.10.0 predates the judge-path fixes in the current code (read-only checks, panel sample, bounded seed search), so production needs one more deploy. In v2.10.0 the dashboard seed sends an unbounded `ORDER BY` JQL, which Jira's /search/jql refuses, and the panel has no Load sample. No manifest, scope or webtrigger changed, so no new admin consent is expected. Raises the version; keep the same sharing link.
Browser-only remaining (parent/user Chrome):
1. Fresh-stranger click-through of sharing install link on a site without Burnrate; time install -> panel Load sample -> Reserve $0.50 refused -> Check the Done gate refused -> Approve +$1.00 -> both allowed -> Clear sample (target <2 min after install). Also click Seed sample data once in the dashboard: that is the only live test of the seed search.
2. Production dashboard/panel screenshots desktop+mobile, queue approve, Done refusal screenshot.
3. rovo:mcp production tool names (_production suffix expected) via OAuth consent; record get-budget/reserve/refused/request/release.
4. Real Claude Code session $0.50 budget stopped by hook mid-task, agent requests increase, human approves, session continues.
Do not regenerate install link. Do not set shared secret in production.
