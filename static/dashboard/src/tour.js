import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { invoke } from '@forge/bridge';
import { usd } from '../../shared/lib.jsx';
import { prefersReduced } from '../../shared/motion.jsx';
import { nextStep } from './story.js';
import { go } from './router.js';
import { byUse, focalKey, headline, waiting } from './data.jsx';

// The five steps on Home. One ticket, from limit to Done, always read from its ledger.
//   web:  the page's own backend plays Jira, so the agent, the refusal and Done really happen to BURN-1
//   Jira: the agent and Done are dry runs of the same rules on the sample ticket; the approval is real
// Both return { x, step, act, marks, ... }, where x has the shape of look() in static/mirror/src/backend.js.
const DRIVE_MS = 1500; // the opening: the cab drives up to what was spent, then asks for its next tool

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const act = async (fn) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(String(e?.message || e)); }
    setBusy(false);
  };
  return { busy, error, act };
}
const okOr = (out) => { if (!out || out.ok === false) throw new Error(out?.reason || out?.error || 'Burnrate did not answer.'); return out; };

const marksOf = (x, words, does) => {
  const b = x.budget;
  const more = x.approvedUsd > 0;
  const closed = x.status === 'Done';
  return [
    { id: 'limit', title: 'A person sets a limit', done: b.budgetUsd > 0, value: b.budgetUsd > 0 ? usd(b.budgetUsd) : 'Not set', fn: does.limit },
    { id: 'agent', title: 'The agent is stopped', done: Boolean(b.lastStop), value: b.lastStop ? 'Denied' : 'Not yet', bad: true, fn: does.agent },
    { id: 'done', title: 'Done is refused', done: x.refusals > 0, value: x.refusals > 0 ? 'Refused' : 'Not yet', bad: true, fn: does.done },
    { id: 'approve', title: 'You approve more', done: more, value: more ? `+${usd(x.approvedUsd)}` : x.request ? `Asks +${usd(x.request.amountUsd)}` : 'Nothing asked', fn: x.request ? does.approve : null },
    { id: 'close', title: words.close, done: closed, value: closed ? words.closed : 'Not yet', fn: does.close },
  ];
};
const nowOf = (step, x) => ({ agent: x.approvedUsd > 0 ? 'close' : 'agent', done: x.approvedUsd > 0 ? 'close' : 'done', approve: 'approve', confirm: 'close', seed: 'limit' }[step.key] || null);

export function useStory(_d, refresh, restart) {
  const m = window.burnrateMirror;
  useSyncExternalStore(m.subscribe, m.version);
  const key = 'BURN-1';
  const x = m.look(key);
  const { busy, error, act } = useBusy();
  const fresh = (y) => !y.log.length && !y.approvedUsd && !y.refusals && y.status !== 'Done';
  const [driving, setDriving] = useState(false);
  const [parked, setParked] = useState(() => fresh(x) && !prefersReduced());
  const timer = useRef(0);
  const call = async (name, payload) => okOr(await invoke(name, payload));

  // The opening. Nobody has to press anything to see the point. Any press skips it; reduced motion goes to the answer.
  useEffect(() => {
    if (!fresh(m.look(key))) return undefined;
    if (prefersReduced()) { m.runAgent(key); return undefined; }
    setDriving(true);
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setParked(false)));
    timer.current = setTimeout(() => { setDriving(false); timer.current = setTimeout(() => m.runAgent(key), 420); }, DRIVE_MS);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer.current); };
  }, []);

  const press = (fn) => () => { clearTimeout(timer.current); setParked(false); setDriving(false); return act(async () => { await fn(); await refresh(); }); };
  const run = press(() => m.runAgent(key));
  const move = press(() => m.move(key, 'Done'));
  const approve = press(() => call('approveForIssue', { issueKey: key, id: x.request.id, amountUsd: x.request.amountUsd }));
  const confirm = press(() => call('confirmForIssue', { issueKey: key, amountUsd: x.budget.heldUsd, note: 'Demo: confirmed as reported' }));
  const step = nextStep(x, { run, move, approve, confirm, dashboard: () => go('gates'), restart });
  if (step.key === 'dashboard') step.label = 'Try the gates';
  const over = x.budget.verdict === 'over' || x.budget.verdict === 'unconfigured';
  const last = x.log.findLast((e) => e.t !== 'say');
  const denied = over && last?.t === 'denied';
  const open = x.status !== 'Done';
  return {
    x, step, busy, error, driving, parked, sample: true, shut: over && !driving, hit: denied ? x.log.length : 0,
    call: driving || !open ? null : denied ? { ...last, denied: true } : x.nextTool,
    now: nowOf(step, x),
    marks: marksOf(x, { close: 'The ticket closes', closed: 'Done' }, { limit: null, agent: open && !x.finished ? run : null, done: open ? move : null, approve, close: !open ? null : x.finished || over ? move : run }),
  };
}

const TOOL = { tool: 'Bash', arg: 'npm test' };
export function useSample(d, refresh) {
  const { busy, error, act } = useBusy();
  const [mine, setMine] = useState({}); // what this person tried here: { stop, refusal, refusals, passed, log }
  const E = d.events || [];
  const rows = byUse(d.ledgers || []);
  const sampleKey = d.sample?.tryIssueKey || null;
  const items = waiting(rows, E, d);
  const row = rows.find((r) => r.issueKey === (sampleKey || focalKey(rows, items))) || null;
  const key = row?.issueKey;
  const sample = Boolean(sampleKey);

  const press = (fn) => () => act(async () => { await fn(); await refresh(); });
  const seed = press(async () => { okOr(await invoke('seedSampleData', {})); setMine({}); });
  const again = press(async () => {
    const issueKeys = d.sample.seededIssueKeys;
    okOr(await invoke('clearSampleData', { issueKeys }));
    okOr(await invoke('seedSampleData', { issueKeys }));
    setMine({});
  });
  const now = () => new Date().toISOString();
  const tryIt = async (kind) => okOr(await invoke('trySampleRefusal', { issueKey: key, kind }));
  const run = press(async () => {
    const out = await tryIt('hook');
    const at = now();
    setMine((s) => ({ ...s, stop: out.refused ? { tool: out.tool, at } : s.stop, log: [...(s.log || []), { t: out.refused ? 'denied' : 'say', ...TOOL, text: out.reason, at }] }));
  });
  const move = press(async () => {
    const out = await tryIt('done');
    setMine((s) => (out.refused ? { ...s, passed: false, refusal: { at: now(), message: out.reason }, refusals: (s.refusals || 0) + 1 } : { ...s, passed: true, refusal: null, passedText: out.reason }));
  });
  if (!row) {
    return {
      x: { issueKey: 'BURN', log: [], status: null, budget: { budgetUsd: 0, spentUsd: 0, verdict: 'unconfigured', budgetSet: false } }, busy, error, sample: false, shut: true, parked: true, hit: 0, call: null, now: 'limit',
      step: { h: 'No ticket is on the meter yet.', p: 'Load a labelled sample and walk one ticket from limit to Done.', key: 'seed', label: 'Load the sample', fn: seed },
      marks: marksOf({ budget: {}, approvedUsd: 0 }, { close: 'Done would pass' }, {}),
    };
  }
  const own = E.filter((e) => e.issueKey === key);
  const approvals = own.filter((e) => e.kind === 'approve');
  const request = items.find((i) => i.issueKey === key)?.asks[0] || null;
  const x = {
    issueKey: key, status: mine.passed && row.verdict !== 'over' ? 'Done' : row.status, budget: { ...row, lastStop: row.lastStop || mine.stop || null }, log: mine.log || [],
    refusal: mine.refusal || null, refusals: mine.refusals || 0, approvedUsd: approvals.reduce((n, e) => n + (e.amountUsd || 0), 0), approval: approvals[0] || null, request,
    requests: own.filter((e) => e.kind === 'spend').length, finished: approvals.length > 0, nextTool: TOOL,
  };
  const approve = press(async () => { okOr(await invoke('approveForIssue', { issueKey: key, id: request.id, amountUsd: request.amountUsd })); });
  const over = row.verdict === 'over' || row.verdict === 'unconfigured';
  let step;
  if (!sample) {
    const [h, p] = headline(rows, row, request ? 1 : 0);
    step = { h: `${h}.`, p, key: 'real', label: request ? 'Decide' : 'Open it', fn: () => go('issues', key) };
  } else if (x.status === 'Done') step = { h: 'Done would pass.', p: `${key} is inside the ${usd(row.budgetUsd)} a person approved, so no Burnrate rule refuses it now.`, key: 'dashboard', label: 'Ask Jira itself', fn: () => go('gates') };
  else {
    step = nextStep(x, { run, move, approve, confirm: () => go('issues', key), dashboard: () => go('gates'), restart: again });
    if (step.key === 'done') step = { ...step, ...(x.approvedUsd > 0 ? { h: 'Gate open.', p: `${usd(x.approvedUsd)} more was approved, so the limit is ${usd(row.budgetUsd)}. Now try to close the ticket.` } : {}), label: 'Try to close it' };
    if (step.key === 'agent') step.label = 'Try the next tool';
  }
  const denied = over && Boolean(x.budget.lastStop);
  return {
    x, step, busy, error, sample, shut: over, parked: false, hit: x.log.length, dry: sample, restart: sample ? again : null,
    call: x.status === 'Done' ? null : denied ? { ...TOOL, tool: x.budget.lastStop.tool || TOOL.tool, denied: true } : TOOL, now: sample ? nowOf(step, x) : null,
    marks: marksOf(x, { close: 'Done would pass', closed: 'Allowed' }, sample ? { limit: null, agent: run, done: move, approve, close: move } : {}),
  };
}
