// The attack suite (npm run attacks) as tests: every attack is blocked, honest work is not, and taking any one
// protection out of the server code lets a named attack through, so a pass means something.
import { describe, test } from 'node:test';
import assert from 'node:assert';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ATTACKS, HONEST, runAttacks } from '../scripts/attacks.mjs';

const file = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const result = await runAttacks({ log: () => {} });

for (const a of ATTACKS) test(`attack blocked: ${a.group}: ${a.name}`, () => {
  const out = result.attacks.find((x) => x.id === a.id);
  assert.equal(out.caught, true, out.reason);
});
for (const h of HONEST) test(`honest work: ${h.name}`, () => {
  assert.equal(result.honest.find((x) => x.id === h.id).ok, true);
});

const run = (broken) => new Promise((resolve) => {
  execFile(process.execPath, ['--import', file('test/helpers/break.mjs'), file('scripts/attacks.mjs')], { env: { ...process.env, BREAK: JSON.stringify(broken) } },
    (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
});
// protection -> [what is taken out, attacks that must then get past]
const BREAKS = {
  'a receipt is required at Done': [[['src/done.js', "else if (!(proof.proven && l.sealCheck === 'valid')) {", 'else if (false) {']],
    ['Never call Burnrate at all, then move to Done', 'The same on an issue Burnrate has never seen, on a site that asks for a receipt on every issue']],
  'unreported reservations refuse Done': [[['src/done.js', 'const unreported = unreportedReservations(l).length > 0;', 'const unreported = false;'], ['src/done.js', "else if (!(proof.proven && l.sealCheck === 'valid')) {", 'else if (false) {']],
    ['Reserve, delete the hooks, work, report nothing']],
  'cost with no ticket needs a person': [[['src/done.js', 'else if (proof.unticketedUsd > 0) [', 'else if (false) ['], ['src/done.js', "else if (!(proof.proven && l.sealCheck === 'valid')) {", 'else if (false) {']],
    ['The same on a site where tickets are optional']],
  'signatures are compared': [[['src/receipt.js', "timingSafeEqual(digest(want), digest(r.sig)) ? 'valid' : 'altered'", "timingSafeEqual(digest(want), digest(want)) ? 'valid' : 'altered'"]],
    ['Lower the spend in the stored record itself', 'Copy a valid receipt from a finished issue', 'Delete the signing key']],
  'a check that fails refuses': [[['src/resolvers.js', 'return { result: false, errorMessage: cannotCheckMessage(issueKey) };\n  }', 'return { result: true };\n  }']],
    ['Move to Done while storage is down', 'The same on a site that chose, in an older version, to let Done through']],
  'a ticket names the account that reserved it': [[['src/ticket.js', "if (!by) return refusal('TICKET_NO_ACTOR'", "if (false) return refusal('TICKET_NO_ACTOR'"], ['src/ticket.js', 'if (by !== r.who) return', 'if (by && by !== r.who) return']],
    ['Spend a ticket that somebody else reserved, naming no account and then another one']],
  'one amount has an upper limit': [[['src/budget.js', 'const limitUsd = Number.isFinite(policy.maxPointUsd) ? policy.maxPointUsd : DEFAULT_MAX_POINT_USD;', 'const limitUsd = Infinity;']],
    ['Report $1,000,000,000,000,000 on one issue to shut every other issue under the project cap']],
  'a record older than its counter is refused': [[['src/receipt.js', "if (counted && !(r?.seq >= revision)) return 'altered';", '']],
    ['Put an older record back, with the valid signature it had then']],
  'a deleted record leaves its counter': [[['src/receipt.js', "return counted ? 'altered' : 'none';", "return 'none';"]],
    ['Delete the stored record, so the issue looks untouched']],
  'the workflow condition is closed when there is nothing to go by': [[['manifest.yml', "issue.properties['burnrate'] != null && ", "issue.properties['burnrate'] == null || "]],
    ['Delete the Jira issue property, so the Done button has nothing to go by']],
  'a save is refused once another writer has saved': [[['src/index.js', ".set(key(l.issueKey), { seq: to }, only(REVISION, 'seq', from))", ".set(key(l.issueKey), { seq: to }, { entityName: REVISION })"]],
    ['Stall one report past its lock, so it overwrites the spend recorded meanwhile']],
  'one taker per expired lock': [[['src/index.js', "kvs.transact().set(k, v, only(LOCK, 'token', token))", 'kvs.transact().set(k, v, { entityName: LOCK })']],
    ['Eight issues reserve the last of a project cap just as a dead lock runs out']],
  // The lock and the counter each stop this on their own, so both have to go.
  'one writer per issue across instances': [[['src/index.js', "kvs.entity(LOCK).set(k, v, { keyPolicy: 'FAIL_IF_EXISTS' })", 'kvs.entity(LOCK).set(k, v)'], ['src/index.js', ".set(key(l.issueKey), { seq: to }, only(REVISION, 'seq', from))", ".set(key(l.issueKey), { seq: to }, { entityName: REVISION })"]],
    ['Ten reservations at once for the last $1.00 of an issue', 'Two reports at once, so one overwrites the other']],
  'one reservation per capped project at a time': [[['src/project.js', 'return capped ? deps.withProjectLock(projectKey, issueKey, fn) : fn();', 'return fn();']],
    ['Two issues reserve the last of a project cap at once, while storage queries lag']],
  // A query row older than its counter is read again too, so both have to go.
  'the lock holder re-reads recent issues': [[['src/project.js', 'for (const { issueKey } of await recent(projectKey)) rows.set(issueKey, await load(issueKey));', ''], ['src/receipt.js', '!(raw?.receipt?.seq >= at) ? load(issueKey)', 'false ? load(issueKey)']],
    ['Two issues reserve the last of a project cap at once, while storage queries lag']],
  'the project cap applies at Done': [[['src/done.js', 'project?.projectOverCap && worked', 'false']],
    ['Two issues within their own budgets, together over the cap']],
  'one session per ticket': [[['src/ticket.js', 'if (r.session && !bound) return', 'if (false) return']],
    ['Use a ticket again from a second session', 'Two sessions present one ticket at the same moment']],
  'the provider figure is compared with the reported one': [[['src/done.js', 'if (gap > 0 && !proof.altered) [', 'if (false) [']],
    ['Report $0.01 for work the provider billed at $4.50', 'Delete the hooks, report nothing, and have a person wave it through at $0.00', 'Lower the amount inside a genuine receipt', "Send yesterday's cheap receipt again after today's"]],
  'billed and unreported cost uses up the budget': [[['src/budget.js', 'const blocking = round((atlassian ? 0 : held) + gap);', 'const blocking = atlassian ? 0 : held;']],
    ['Under-report to keep reserving past the budget']],
  'strict sites wait for the provider': [[['src/done.js', "if (waits) [code, message]", 'if (false) [code, message]']],
    ["Strict site: close before the provider's log has caught up", 'Strict site: hooks deleted, no provider receipt, a person confirms $0.00', 'Strict site: pass off part of a receipt as the whole log']],
  'strict sites ask about cost the provider does not show': [[['src/done.js', 'else if (offLog(l) > 0) [', 'else if (false) [']],
    ["Strict site: report cost the provider's log does not show"]],
  'provider receipts are signed': [[['src/provider.js', "return crypto.verify(null, Buffer.from(receipt), key, Buffer.from(signature, 'base64url'));", 'return true;']],
    ['Sign a cheap provider receipt with another key, with the agent secret attached', 'Lower the amount inside a genuine receipt']],
  'an older provider receipt changes nothing': [[['src/provider.js', 'if (have && Date.parse(r.through) <= Date.parse(have)) return', 'if (false) return']],
    ["Send yesterday's cheap receipt again after today's"]],
  'part of a receipt is not the whole': [[['src/provider.js', 'if (!r.more) await deps.provider.setCoverage(', 'await deps.provider.setCoverage('], ['src/provider.js', 'return r.error || r.more ? base', 'return r.error ? base']],
    ['Strict site: pass off part of a receipt as the whole log']],
  'the provider figure is part of the signed record': [[['src/receipt.js', 'const { receipt, sealCheck, ...record } = l;', 'const { receipt, sealCheck, verified, ...record } = l;']],
    ["Lower the provider's figure in the stored record itself"]],
  'names, history and the sample mark are part of the signed record': [[['src/receipt.js', 'const { receipt, sealCheck, ...record } = l;', 'const { receipt, sealCheck, events, sampleSeed, reservations, ...record } = l;']],
    ["Rewrite who reserved in the stored record, so the agent's own account may confirm", 'Erase the history in the stored record', 'Mark a real record as sample data']],
  'the backup MCP endpoint stays inside its project': [[['src/mcp.js', 'if (!atlassian && projectKeyOf(issueKey) !== opts.projectKey) {', 'if (false) {']],
    ["Read another project's budget and spend with this project's secret", "Reserve, release and ask for money on another project's issue"]],
  'reports, stops and tickets stay inside their project': [[['src/ingest.js', '(projectKeyOf(issueKey) === projectKey ? null', '(true ? null']],
    ["Report cost, record a stop and redeem a ticket on another project's issue", "Hide another project's issue behind one of its own in a cost report"]],
  'a secret is checked against its project\'s hash': [[['src/ingest.js', 'return projectKey && secretMatches(String(given), hash) ?', 'return projectKey ?']],
    ['Rewrite the project inside the secret, or use a secret from before projects']],
  'only a project admin confirms': [[['src/budget.js', "if (isAdmin !== true) return `Confirming", 'if (false) return `Confirming']],
    ['Confirm $0.00 from an account that may only edit the issue']],
  'an agent\'s own account does not confirm': [[['src/budget.js', "if (selfConfirm !== 'allow' && agentRanAs(l, who)) return", 'if (false) return']],
    ['Confirm its own cost at $0.00 from an account that is a project admin']],
  'signing an altered record again takes the same person': [[['src/budget.js', "if (isAdmin !== true) return `Confirming", 'if (false) return `Confirming'], ['src/budget.js', "if (selfConfirm !== 'allow' && agentRanAs(l, who)) return", 'if (false) return']],
    ['Edit the stored record, then have it signed again by confirming $0.00']],
  'only a site admin sets the provider key': [[['src/resolvers.js', "if (!(await isSiteAdmin(deps))) return { ok: false, reason: 'Only a site admin can change the provider key.' };", '']],
    ['Set its own signing key, or turn strict verification off']],
};
// Each runs the whole suite in its own process, so a few run side by side.
describe('mutations', { concurrency: 4 }, () => {
for (const [name, [edits, expected]] of Object.entries(BREAKS)) {
  test(`the suite notices when this is taken out: ${name}`, async () => {
    const { code, stdout, stderr } = await run(edits);
    assert.equal(code, 1, stderr || 'the suite still passed');
    for (const attack of expected) assert.ok(stdout.includes(`GOT PAST ${attack}\n`), `not noticed: ${attack}\n${stdout}\n${stderr}`);
  });
}
});

test('as a command it exits 0 and says how many were blocked', async () => {
  const { code, stdout } = await run([]);
  assert.equal(code, 0);
  assert.match(stdout, new RegExp(`ATTACK SUITE PASS — ${ATTACKS.length}/${ATTACKS.length} attacks blocked, ${HONEST.length}/${HONEST.length} honest paths open`));
});
