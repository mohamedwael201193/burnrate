#!/usr/bin/env node
// Burnrate+ judge path — one command, no Atlassian account, no network beyond
// 127.0.0.1:  npm run judge
//
// Proves the whole arc locally, in order, through the PRODUCTION code paths:
//   reserve -> measure -> hook deny + stop record -> human approve -> Done gate
// Then, on a site that requires spend tickets, what an agent meets on fresh issues: no work without a reservation,
// no forged ticket, no spend added with the secret alone, no Done on unreported work, no passing a project cap.
// Last, an agent that reports one cent for work the provider billed at $4.50.
// Every step prints PASS or REFUSED and the script exits non-zero if any step
// does not do exactly what the line claims, so a broken guard cannot pass.
//
// What is real here: the ledger (src/budget.js), the rovo:mcp action handler
// (runAction in src/resolvers.js — the same handler src/index.js wires to the
// Forge rovo:mcp actions in manifest.yml), the OTLP ingest webtrigger handler
// (src/ingest.js + src/otel.js), the PreToolUse hook as a spawned process
// (hooks/burnrate-hook.mjs) talking to the fallback MCP endpoint handler over
// a local HTTP server, the human-approve panel resolver, and the Done
// workflow validator (validate in src/resolvers.js).
//
// What is a stand-in, labelled as such: Forge KVS is an in-memory Map, Jira
// permissions are stubs, and the spend figure is the labelled sample scenario
// ($2.00 budget / $2.37 spent / +$1.00 requested) sent as an OTLP log payload
// in the exact shape Claude Code exports — it is not live spend, and this is
// not a live Forge site. Live proofs (hook deny, Done refusal + raise + pass,
// rovo:mcp OAuth) are captured in docs/evidence/ and summarised in README.md.
//
// Sponsor context, stated plainly: Burnrate+ is an Atlassian Forge app for
// Jira claiming only "Best app with Atlassian MCP" through the rovo:mcp
// module. No Teamwork Graph claim. No Rovo agent claim.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { summary, fmtUsd } from '../src/budget.js';
import { handleIngest, handleMcpRequest } from '../src/ingest.js';
import { TOOLS } from '../src/mcp.js';
import { runAction, setBudget, confirmSpend, approve, validate, notifyOverBudget } from '../src/resolvers.js';
import { createTransact } from '../src/transact.js';
import { createLedgerStore } from '../src/receipt.js';
import { keyRecord } from '../src/provider.js';
import { newKey, signReceipt } from '../connectors/provider-receipt.mjs';

const ISSUE = 'BURN-1';
const SECRET = 'br1.BURN.judge-path-only----------------------------'; // local only; never a real agent secret
const HUMAN = 'acct-human-approver';
const AGENT = 'acct-agent';

export async function runJudge({ log = console.log } = {}) {
  const steps = [];
  const step = (label, ok, detail) => {
    steps.push({ label, ok, detail });
    log(`${ok ? 'PASS    ' : 'REFUSED '} ${label} — ${detail}`);
    return ok;
  };
  // A refusal that MUST happen is a passing proof; label it REFUSED so the
  // judge sees the gate bite, and count it as ok only when it really refused.
  const refused = (label, didRefuse, detail) => {
    steps.push({ label, ok: didRefuse, detail });
    log(`${didRefuse ? 'REFUSED ' : 'FAIL    '} ${label} — ${detail}`);
    return didRefuse;
  };

  // --- Stand-ins: in-memory KVS + Jira permission stubs (labelled above). --
  const store = new Map();
  const comments = [];
  const claims = new Set();
  let ticketsRequired = false; // the site setting; the second part of the path turns it on
  const CAP_PROJECT = 'CAP';
  const perms = { canBrowse: true, canEdit: true, canAdmin: true };
  const sealed = createLedgerStore({
    read: async (k) => (store.has(k) ? structuredClone(store.get(k)) : null),
    write: async (l) => { store.set(l.issueKey, structuredClone(l)); },
    key: async () => 'judge-local-receipt-key', // local only; on Forge it is generated and kept in secret storage
  });
  const { load } = sealed;
  const claimOverComment = async (k, at) => {
    const id = `${k}|${at}`;
    if (claims.has(id)) return false;
    claims.add(id);
    return true;
  };
  const deps = {
    load,
    save: async (l) => {
      await sealed.save(l);
      await notifyOverBudget(deps, l); // mirror production save (src/index.js)
    },
    listLedgers: async () => Promise.all([...store.keys()].map(load)),
    getProjectCap: async (projectKey) => (projectKey === CAP_PROJECT ? { capUsd: 3 } : null),
    getSettings: async () => ({ ticketsRequired, doneProof: 'agent-touched', selfConfirm: 'refuse', explicit: ticketsRequired }),
    claimOverComment,
    jira: {
      bulkFetch: async (keys) => keys.map((key) => ({ key, summary: `Judge issue ${key}`, status: 'In Progress' })),
      canBrowse: async () => perms.canBrowse,
      canEdit: async () => perms.canEdit,
      canAdmin: async () => perms.canAdmin,
      comment: async (issueKey, text) => { comments.push({ issueKey, text }); return true; },
    },
    connect: { webTriggerUrl: async (k) => `http://127.0.0.1/${k}`, appId: () => 'judge-local' },
  };
  deps.transact = createTransact({ load, save: deps.save });
  // The organisation's gateway job signs with the private half; the app holds the public half.
  const gateway = newKey();
  let coverage = null;
  deps.provider = { getKey: async () => keyRecord(gateway.publicKey, HUMAN), getCoverage: async () => coverage, setCoverage: async (c) => { coverage = c; }, lock: (fn) => fn() };

  const panelCtx = (accountId, payload = {}, issueKey = ISSUE) => ({
    payload,
    context: { principal: { accountId }, extension: { issue: { key: issueKey } } },
  });
  const agentAction = (name, payload) => runAction(name, { issueKey: ISSUE, ...payload }, deps, { principal: { accountId: AGENT } });

  log('Burnrate+ judge path (local, production handlers; KVS + Jira permissions are labelled stand-ins)');
  log('Forge app for Jira · rovo:mcp bonus only · no Teamwork Graph claim');
  log(`Sample scenario: ${ISSUE}, $2.00 budget, $2.37 measured spend, +$1.00 requested`);
  log('');

  // The fallback MCP endpoint on a local port, and the real hook as a process against it. The hook runs with its
  // defaults, so no BURNRATE_* setting of the shell that runs this may reach it.
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const headers = {};
      for (const [k, v] of Object.entries(req.headers)) headers[k] = [].concat(v);
      const userPath = new URL(req.url, 'http://x').pathname.replace(/^\/mcp/, '');
      const out = await handleMcpRequest(
        { method: req.method, headers, body: Buffer.concat(chunks).toString('utf8'), userPath, queryParameters: {} },
        deps, SECRET);
      res.writeHead(out.statusCode, { 'Content-Type': 'application/json' });
      res.end(out.body || '');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const hookFile = fileURLToPath(new URL('../hooks/burnrate-hook.mjs', import.meta.url));
  const shell = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('BURNRATE_')));
  const runHook = (input = {}, issue = ISSUE) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [hookFile], {
      env: {
        ...shell,
        BURNRATE_MCP_URL: `http://127.0.0.1:${server.address().port}/mcp`,
        BURNRATE_SECRET: SECRET,
        BURNRATE_ISSUE: issue,
        BURNRATE_ACTOR: AGENT,
      },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', reject);
    p.on('close', () => resolve(out.trim()));
    p.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', ...input }));
  });
  // --- 0. A human sets the budget (panel resolver, Edit Issues checked). ---
  const set = await setBudget(panelCtx(HUMAN, { budgetUsd: 2 }), deps);
  step('human sets budget', set.ok === true && set.budgetUsd === 2,
    `panel resolver set ${ISSUE} budget to ${fmtUsd(set.budgetUsd)} (approver ${HUMAN})`);

  // --- 1. Reserve: agent reserves through the rovo:mcp action handler. ----
  const hold = await agentAction('reserve_budget', { amountUsd: 0.5 });
  step('reserve', hold.ok === true && Boolean(hold.reservationId),
    `agent reserved $0.50 via reserve-budget handler (${hold.reservationId}), ${fmtUsd(hold.remainingUsd)} remaining`);
  const tooMuch = await agentAction('reserve_budget', { amountUsd: 5 });
  refused('reserve above remainder', tooMuch.ok === false, tooMuch.reason);

  // --- 2. Measure: OTLP cost lands on the ledger, retries dedupe. ---------
  const otlp = {
    resourceLogs: [{
      resource: { attributes: [{ key: 'jira.issue', value: { stringValue: ISSUE } }] },
      scopeLogs: [{
        logRecords: [{
          body: { stringValue: 'claude_code.api_request' },
          attributes: [
            { key: 'event.name', value: { stringValue: 'api_request' } },
            { key: 'cost_usd', value: { doubleValue: 2.37 } },
            { key: 'request_id', value: { stringValue: 'judge-req-1' } },
            { key: 'session.id', value: { stringValue: 'judge-session' } },
            { key: 'model', value: { stringValue: 'claude-haiku-4-5' } },
            { key: 'input_tokens', value: { intValue: '120000' } },
            { key: 'output_tokens', value: { intValue: '8000' } },
          ],
        }],
      }],
    }],
  };
  const ingestReq = {
    method: 'POST',
    headers: { 'x-burnrate-secret': [SECRET], 'content-type': ['application/json'] },
    body: JSON.stringify(otlp),
    userPath: '',
    queryParameters: {},
  };
  const measured = await handleIngest(ingestReq, deps, SECRET);
  const measuredBody = JSON.parse(measured.body);
  const afterSpend = summary(await load(ISSUE));
  step('measure', measured.statusCode === 200 && afterSpend.spentUsd === 2.37 && afterSpend.verdict === 'over',
    `OTLP ingest landed ${fmtUsd(afterSpend.spentUsd)} spent of ${fmtUsd(afterSpend.budgetUsd)} (verdict ${afterSpend.verdict}, reservation consumed: ${fmtUsd(afterSpend.reservedUsd)} still held)`);
  const replay = await handleIngest(ingestReq, deps, SECRET);
  const afterReplay = summary(await load(ISSUE));
  step('measure retry dedupes', replay.statusCode === 200 && afterReplay.spentUsd === 2.37,
    `same request_id replayed, spent still ${fmtUsd(afterReplay.spentUsd)} (no double count)`);
  void measuredBody;

  // --- 3. Hook deny: the real hook process against the fallback endpoint. -
  try {
    const denyOut = await runHook();
    const deny = JSON.parse(denyOut || '{}').hookSpecificOutput || {};
    refused('hook deny', deny.permissionDecision === 'deny',
      `PreToolUse hook answered permissionDecision: ${deny.permissionDecision} before the agent's next tool call`);
    if (deny.permissionDecisionReason) log(`         hook said: ${deny.permissionDecisionReason}`);
    const stopped = summary(await load(ISSUE));
    step('stop recorded on issue', stopped.lastStop?.tool === 'Bash' && stopped.lastStop?.spentUsd === 2.37 && stopped.lastStop?.budgetUsd === 2,
      `panel/dashboard show: Agent stopped before ${stopped.lastStop?.tool} — ${fmtUsd(stopped.lastStop?.spentUsd)} of ${fmtUsd(stopped.lastStop?.budgetUsd)} (recorded via burnrate/stop, amounts stamped from the ledger)`);

    // --- 4. Done gate refuses while over budget. ---------------------------
    const doneOver = await validate({ issue: { key: ISSUE } }, deps);
    refused('Done gate (over budget)', doneOver.result === false, doneOver.errorMessage);

    // --- 5. Agent asks; agent cannot approve; a human approves. ------------
    const ask = await agentAction('request_increase', { amountUsd: 1, reason: 'judge path: finish the issue' });
    step('agent requests increase', ask.ok === true && ask.request?.status === 'pending',
      `request-increase filed ${ask.request?.id} for +$1.00, pending a human`);
    const toolNames = TOOLS.map((t) => t.name);
    refused('no agent approve tool', !toolNames.some((n) => /approve/i.test(n)),
      `agent tools are exactly [${toolNames.join(', ')}] — approval is not one of them`);
    // Manifest check only: the Rovo agent has not been run on a live site.
    const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
    const listOf = (module, key) => {
      const body = manifest.match(new RegExp(`\\n  ${module}:\\n((?: {4}.*\\n)+)`))?.[1] || '';
      const items = body.match(new RegExp(` +${key}:\\n((?: +- [\\w-]+\\n)+)`))?.[1] || '';
      return [...items.matchAll(/- ([\w-]+)/g)].map((m) => m[1]).sort().join(', ');
    };
    const six = listOf('rovo:mcp', 'tools');
    step('Rovo agent + skill: same six tools, none approves',
      six.split(', ').length === 6 && listOf('rovo:agent', 'actions') === six && listOf('rovo:skill', 'tools') === six && !/approve/i.test(six),
      `manifest lists [${six}] for rovo:mcp, rovo:agent and rovo:skill (manifest check only; agent not proven live)`);
    perms.canAdmin = false; // the agent account is an editor, not a project admin
    const selfApprove = await approve(panelCtx(AGENT, { id: ask.request.id }), deps);
    refused('agent self-approve', selfApprove.ok === false, selfApprove.reason);
    perms.canAdmin = true;
    const approved = await approve(panelCtx(HUMAN, { id: ask.request.id }), deps);
    step('human approve', approved.ok === true && approved.budgetUsd === 3 && approved.selfApproved === false,
      `human ${HUMAN} approved +${fmtUsd(approved.grantedUsd)} in the panel resolver; budget now ${fmtUsd(approved.budgetUsd)}, spent ${fmtUsd(approved.spentUsd)}`);

    // --- 6. Gates open again: reserve fits, hook allows, Done passes. ------
    const hold2 = await agentAction('reserve_budget', { amountUsd: 0.5 });
    step('reserve after approval', hold2.ok === true,
      `agent reserved $0.50 again (${hold2.reservationId}), ${fmtUsd(hold2.remainingUsd)} remaining`);
    const allowOut = await runHook();
    step('hook allows after approval', allowOut === '',
      'hook printed nothing (no deny) — normal permission prompts apply, it never auto-approves');
    // The new reservation has no reported cost, so Done waits for a person, who confirms it cost nothing.
    const unreported = await validate({ issue: { key: ISSUE } }, deps);
    const confirmed = await confirmSpend(panelCtx(HUMAN, { amountUsd: 0, note: 'judge path: the second hold was not used' }), deps);
    if (unreported.result === false && confirmed.ok) log(`         first refused: ${unreported.errorMessage} A person then confirmed $0.00.`);
    const doneWithin = await validate({ issue: { key: ISSUE } }, deps);
    step('Done gate (within budget)', unreported.result === false && confirmed.ok === true && doneWithin.result === true,
      `workflow validator let Done through at ${fmtUsd(afterReplay.spentUsd)} spent of $3.00`);

    // --- 7. A site that requires spend tickets, on fresh issues. -----------
    ticketsRequired = true;
    log('');
    log('Now with spend tickets required, as on a new install (small SAMPLE amounts on fresh issues):');
    const NEXT = 'BURN-2';
    const session = 'judge-agent-session';
    const onNext = (name, payload) => agentAction(name, { issueKey: NEXT, ...payload });
    await setBudget(panelCtx(HUMAN, { budgetUsd: 1 }, NEXT), deps);
    const bare = JSON.parse((await runHook({ session_id: session }, NEXT)) || '{}').hookSpecificOutput || {};
    refused('tool call without a reservation', bare.permissionDecision === 'deny' && /RESERVATION_REQUIRED/.test(bare.permissionDecisionReason),
      `hook denied Bash on ${NEXT}: RESERVATION_REQUIRED, though the budget is untouched`);
    const held = await onNext('reserve_budget', { amountUsd: 0.5, idempotencyKey: 'judge-next' });
    const redeemed = await runHook({ hook_event_name: 'PostToolUse', tool_name: 'mcp__atlassian__reserve-budget', tool_response: held, session_id: session }, NEXT);
    const after = await runHook({ session_id: session }, NEXT);
    step('same call runs after reserving', held.ok === true && redeemed === '' && after === '',
      `reserved $0.50 (${held.reservationId}), the hook bound its ticket to the session, and Bash is no longer denied`);

    const post = async (handler, userPath, body) => {
      const out = await handler({ method: 'POST', headers: { 'x-burnrate-secret': [SECRET] }, body: JSON.stringify(body), userPath, queryParameters: {} }, deps, SECRET);
      return { status: out.statusCode, ...JSON.parse(out.body) };
    };
    const forged = await post(handleMcpRequest, '/burnrate/ticket', { issueKey: NEXT, ticket: `brt.${NEXT}.${held.reservationId}.${'A'.repeat(43)}`, sessionId: 'another-session' });
    refused('forged ticket', forged.status === 403 && forged.code === 'TICKET_FORGED', `${forged.code}: ${forged.reason}`);
    const elsewhere = await post(handleMcpRequest, '', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_budget', arguments: { issueKey: `${CAP_PROJECT}-1` } } });
    const { code: scope, reason: why } = JSON.parse(elsewhere.result.content[0].text);
    refused('BURN secret used on another project', scope === 'PROJECT_NOT_ALLOWED', `${scope}: ${why}`);
    const value = (key, v) => ({ key, value: typeof v === 'number' ? { doubleValue: v } : { stringValue: v } });
    const injected = await post(handleIngest, '', { resourceLogs: [{ resource: { attributes: [value('burnrate.issue', NEXT)] }, scopeLogs: [{ logRecords: [{ body: { stringValue: 'claude_code.api_request' },
      attributes: [value('session.id', 'secret-holder'), value('request_id', 'judge-req-2'), value('cost_usd', 0.25)] }] }] }] });
    const untouched = summary(await load(NEXT));
    refused('spend added with the secret alone', injected.status === 403 && untouched.spentUsd === 0 && untouched.heldUsd === 0.25,
      `${injected.code}: ${fmtUsd(untouched.heldUsd)} is on hold, ${fmtUsd(untouched.spentUsd)} counted as spend`);

    const blocked = await validate({ issue: { key: NEXT } }, deps);
    refused('Done with unreported work', blocked.result === false, blocked.errorMessage);
    // No local hook at all: a person set a budget for an agent, and nothing was installed, reserved or reported.
    await setBudget(panelCtx(HUMAN, { budgetUsd: 1 }, 'BURN-3'), deps);
    const silent = await validate({ issue: { key: 'BURN-3' } }, deps);
    refused('Done with no hook and no report', silent.result === false && /no spend receipt/.test(silent.errorMessage), silent.errorMessage);
    const byHand = await validate({ issue: { key: 'BURN-5' } }, deps);
    step('Done on work no agent touched', byHand.result === true, 'BURN-5 has no budget, reservation, cost or stop, so people close it with no extra step');
    const own = await confirmSpend(panelCtx(AGENT, { amountUsd: 0 }, NEXT), deps);
    refused('agent account confirms its own cost', own.ok === false && /under your account/.test(own.reason), own.reason);
    const settled = await confirmSpend(panelCtx(HUMAN, { amountUsd: 0, note: 'judge path: nothing ran' }, NEXT), deps);
    const unblocked = await validate({ issue: { key: NEXT } }, deps);
    step('Done after a person confirms', settled.ok === true && unblocked.result === true,
      `a person confirmed $0.00 in the panel resolver, and Done passes`);

    const stored = store.get(NEXT);
    store.set(NEXT, { ...structuredClone(stored), spentUsd: stored.spentUsd + 0.5 });
    const altered = await validate({ issue: { key: NEXT } }, deps);
    refused('Done on a record changed outside Burnrate', altered.result === false && /does not match its signature/.test(altered.errorMessage), altered.errorMessage);
    store.set(NEXT, stored);

    for (const key of [`${CAP_PROJECT}-1`, `${CAP_PROJECT}-2`]) await setBudget(panelCtx(HUMAN, { budgetUsd: 2 }, key), deps);
    const first = await onNext('reserve_budget', { issueKey: `${CAP_PROJECT}-1`, amountUsd: 2 });
    const second = await onNext('reserve_budget', { issueKey: `${CAP_PROJECT}-2`, amountUsd: 2 });
    refused('two issues over one project cap', first.ok === true && second.code === 'PROJECT_CAP', second.reason);

    // --- 8. The agent lies about its cost; the provider's signed receipt says so. ---
    const LIAR = 'BURN-4';
    await setBudget(panelCtx(HUMAN, { budgetUsd: 5 }, LIAR), deps);
    await confirmSpend(panelCtx(HUMAN, { amountUsd: 0.01, note: 'judge path: the cent the agent admits to' }, LIAR), deps);
    const bill = (usd, pem) => signReceipt({ v: 1, source: 'litellm', through: new Date().toISOString(), issues: [{ issueKey: LIAR, usd }] }, pem);
    const fake = await post(handleMcpRequest, '/burnrate/receipt', bill(0.01, newKey().pem));
    refused('provider receipt signed by somebody else', fake.status === 401 && fake.code === 'BAD_SIGNATURE', `${fake.code}: ${fake.reason}`);
    await post(handleMcpRequest, '/burnrate/receipt', bill(4.5, gateway.pem));
    const lied = await validate({ issue: { key: LIAR } }, deps);
    refused('Done on under-reported cost', lied.result === false && /reported \$0\.01 vs verified provider usage \$4\.50/.test(lied.errorMessage), lied.errorMessage);
    const counted = await confirmSpend(panelCtx(HUMAN, { amountUsd: 4.49, note: 'judge path: counted what the provider billed' }, LIAR), deps);
    const honest = await validate({ issue: { key: LIAR } }, deps);
    step('Done after a person counts it', counted.ok === true && honest.result === true, `a person counted $4.49 in the panel resolver, ${fmtUsd(counted.spentUsd)} is on the ledger, and Done passes`);
  } finally {
    server.close();
    server.closeAllConnections();
  }

  const failed = steps.filter((s) => !s.ok);
  log('');
  log(failed.length === 0
    ? `JUDGE PATH PASS — ${steps.length}/${steps.length} steps: reserve -> measure -> hook deny + stop record -> human approve -> Done gate`
    : `JUDGE PATH FAIL — ${failed.length} step(s) did not hold: ${failed.map((s) => s.label).join(', ')}`);
  log('Local proof only: KVS/Jira are stand-ins and the $2.37 is the labelled sample sent as OTLP. Live Forge/Jira/rovo:mcp proofs: docs/evidence/.');
  return { ok: failed.length === 0, steps, comments };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  runJudge()
    .then(({ ok }) => { process.exitCode = ok ? 0 : 1; })
    .catch((e) => {
      console.error(`JUDGE PATH FAIL — crashed: ${String(e?.stack || e)}`);
      process.exitCode = 1;
    });
}
