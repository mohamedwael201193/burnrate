import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Glyph, Logo } from '../../shared/Glyphs.jsx';
import { prefersReduced } from '../../shared/motion.jsx';
import { fmtUsd as usd } from '../../../src/budget.js';
import { STATUSES } from './backend.js';
import { nextStep } from './story.js';
import Proof, { Entry } from './Proof.jsx';
import Road from './Road.jsx';

const INSTALL = 'https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira';
const SITE = 'https://burnrate-james32135s-projects.vercel.app';
const STORY = 'BURN-1';
const DASH = 'dashboard';
const DEMO = 'demo'; // the dashboard, with the guided demo already running
const DRIVE_MS = 1500; // the opening: the cab drives up to what was spent, then asks for its next tool

const useHash = () => useSyncExternalStore(
  (fn) => { window.addEventListener('hashchange', fn); return () => window.removeEventListener('hashchange', fn); },
  () => window.location.hash.slice(1),
);
const untouched = (x) => x.issueKey === STORY && !x.log.length && !x.approvedUsd && !x.refusals && x.status !== 'Done';
// The label changes under the pointer, so the second half of a double-click must not press the next step.
const once = (fn) => (e) => { if (e.detail < 2) fn(); };

export default function Shell({ mirror }) {
  useSyncExternalStore(mirror.subscribe, mirror.version);
  const hash = useHash();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [round, setRound] = useState(0); // a restart also restarts the frames and the opening
  const app = useRef(null);
  const top = useRef(null);

  const issues = mirror.issues();
  const dash = hash === DASH || hash === DEMO;
  const [direct] = useState(hash === DEMO);
  const [issueKey, setIssueKey] = useState(STORY);
  const open = issues.find((i) => i.key === hash.toUpperCase())?.key || (issues.some((i) => i.key === issueKey) ? issueKey : STORY); // the dashboard keeps the last ticket behind it
  useEffect(() => { setIssueKey(open); }, [open]);
  useEffect(() => { if (hash && !dash && hash !== open) window.history.replaceState(null, '', `#${open}`); }, [hash, dash, open]); // a link to a ticket that does not exist
  useEffect(() => { if (hash) app.current?.scrollIntoView({ block: 'start' }); }, []); // a link to a screen lands on that screen
  const x = mirror.look(open);
  const b = x.budget;

  const act = async (fn) => {
    clearTimeout(opening.current);
    setDriving(false);
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(`That did not work: ${String(e?.message || e)}`); }
    setBusy(false);
  };
  const run = () => act(() => mirror.runAgent(open));
  const move = (status) => act(() => mirror.move(open, status));
  const approve = () => act(async () => {
    const out = JSON.parse(await mirror.invoke('approve', JSON.stringify({ id: x.request.id }), open)); // the panel's own button calls the same resolver
    if (!out.ok) throw new Error(out.reason);
  });
  const confirm = () => act(async () => {
    const out = JSON.parse(await mirror.invoke('confirmSpend', JSON.stringify({ amountUsd: b.heldUsd, note: 'Demo: confirmed as reported' }), open));
    if (!out.ok) throw new Error(out.reason);
  });
  const show = (to) => { window.location.hash = to; app.current?.scrollIntoView({ block: 'start', behavior: prefersReduced() ? 'auto' : 'smooth' }); };
  const restart = () => act(async () => {
    await mirror.reset();
    window.history.pushState(null, '', window.location.pathname + window.location.search);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    setIssueKey(STORY);
    setRound((n) => n + 1);
    window.scrollTo(0, 0);
  });

  // The opening. Nobody has to press anything to see the point: the sample spend drives past the limit, the agent asks
  // for its next tool, and the real hook denies it. Any key press skips it; reduced motion goes straight to the answer.
  const opening = useRef(0);
  const [driving, setDriving] = useState(false);
  const [rolled, setRolled] = useState(() => !untouched(x) || prefersReduced());
  useEffect(() => {
    if (!untouched(mirror.look(STORY)) || (hash && hash !== STORY)) { setRolled(true); return undefined; }
    if (prefersReduced()) { mirror.runAgent(STORY); return undefined; }
    setRolled(false);
    setDriving(true);
    const go = requestAnimationFrame(() => requestAnimationFrame(() => setRolled(true)));
    opening.current = setTimeout(() => { setDriving(false); opening.current = setTimeout(() => mirror.runAgent(STORY), 420); }, DRIVE_MS);
    return () => { cancelAnimationFrame(go); clearTimeout(opening.current); };
  }, [round]);

  const step = nextStep(x, { run, move, approve, confirm, dashboard: () => show(DASH), restart });
  const last = x.log.findLast((e) => e.t !== 'say');
  const closed = b.verdict === 'over' || b.verdict === 'unconfigured';
  const shut = closed && !driving; // the gate itself comes down when the cab reaches it
  const denied = closed && last?.t === 'denied';
  const call = driving || x.status === 'Done' ? null : denied ? { ...last, denied: true } : x.nextTool;
  const waits = closed || b.heldUsd > 0; // Jira also refuses Done while cost is on hold
  const doneText = x.status === 'Done' ? 'Closed' : waits ? (x.refusal ? 'Refused' : 'Try it') : 'Allowed';

  return (
    <>
      <div className="stage" ref={top}>
        <header className="top">
          <a className="top-brand" href={SITE}><Logo size={34} /><b>Burnrate+</b></a>
          <span className="top-tag">SAMPLE data, not live Jira</span>
          <nav>
            <a className="wide-only" href={`${SITE}/judges.html`}>Judge guide</a>
            <a className="wide-only" href={INSTALL}>Install in Jira</a>
            <button type="button" className="link" onClick={restart}>Start over</button>
          </nav>
        </header>

        <div className="say-it" aria-live="polite">
          <h1 key={step.h}>{step.h}</h1>
          <p>{step.p}</p>
          {(error || x.saveError) && <p className="err" role="alert">{error || 'This browser blocks storage, so a reload starts the demo over.'}</p>}
        </div>
        <Proof x={x} />
        <Road x={x} parked={!rolled} driving={driving} shut={shut} hit={denied ? x.log.length : 0} call={call} />

        <div className="keys" role="group" aria-label="What you can do">
          <Key who="The agent" lit={step.key === 'agent'} state={x.finished || !closed ? 'ok' : 'no'} disabled={busy || x.finished || x.status === 'Done'} onClick={run}
            title={step.key === 'agent' ? step.label : 'Run next tool'} note={x.finished ? 'Work finished' : denied ? 'Denied' : closed ? 'Try it' : 'Allowed'} />
          <Key who="Jira" lit={step.key === 'done'} state={waits ? 'no' : 'ok'} disabled={busy || x.status === 'Done'} onClick={() => move('Done')} title="Move to Done" note={doneText} />
          {['dashboard', 'restart', 'confirm'].includes(step.key)
            ? <Key who="You" lit disabled={busy} onClick={step.fn} title={step.label} note={{ dashboard: 'Every ticket, one ledger', restart: 'From the beginning', confirm: 'Cost is waiting' }[step.key]} state={step.key === 'confirm' ? 'ask' : 'ok'} />
            : <Key who="You" lit={step.key === 'approve'} state={x.request ? 'ask' : 'ok'} disabled={busy || !x.request} onClick={approve}
              title={x.request ? `Approve +${usd(x.request.amountUsd)}` : 'Approve more'} note={x.request ? 'The agent is asking' : x.approvedUsd > 0 ? `+${usd(x.approvedUsd)} approved` : 'Nothing to approve'} />}
        </div>
      </div>

      <section className="app" ref={app} aria-labelledby="app-title">
        <div className="app-h">
          <h2 id="app-title">The same ledger, in the app’s own screens</h2>
          <p>This is the code that runs in Jira. Click anything: the road above follows.</p>
        </div>
        <div className="win">
          <div className="tabs" role="tablist" aria-label="App screens">
            <button type="button" role="tab" aria-selected={!dash} onClick={() => { window.location.hash = open; }}>Panel on the ticket</button>
            <button type="button" role="tab" aria-selected={dash} onClick={() => { window.location.hash = DASH; }}>Team dashboard</button>
            <label className="pick">
              <span className="sr">Ticket</span>
              <select value={open} onChange={(e) => { window.location.hash = e.target.value; }}>
                {issues.map((i) => <option key={i.key} value={i.key}>{i.key} {i.summary}</option>)}
              </select>
            </label>
          </div>
          {/* Both screens stay loaded, so changing tabs is instant. */}
          <iframe key={`dash-${round}`} hidden={!dash} className="dash" title="Burnrate+ dashboard" src={`./dashboard/index.html${direct ? '#demo' : ''}`} />
          <article className="ticket" hidden={dash}>
            <div className="ticket-main">
              <p className="crumb">Projects / Burnrate demo / {open}</p>
              <h3>{x.summary}</h3>
              <PanelFrame key={`${open}-${round}`} issueKey={open} />
            </div>
            <aside>
              <label className={`status${x.status === 'Done' ? ' is-done' : ''}`}><span>Status</span>
                <select value={x.status} disabled={busy} onChange={(e) => move(e.target.value)}>{STATUSES.map((v) => <option key={v}>{v}</option>)}</select>
              </label>
              {x.refusal && waits && <div className="refusal"><b>{open} did not move to Done</b><p>{x.refusal.message}</p></div>}
              <Session x={x} busy={busy} subagent={() => act(() => mirror.trySubagent(open))} />
              {x.comments.length > 0 && <><h4>Comments</h4><ul className="comments">{x.comments.map((c, i) => <li key={`${c.at}-${i}`}><b>Burnrate</b><p>{c.text}</p></li>)}</ul></>}
            </aside>
          </article>
        </div>
      </section>
    </>
  );
}

// A physical key: who acts, what it does, and what the rules say about it right now.
function Key({ who, title, note, lit, state, disabled, onClick }) {
  return (
    <button type="button" className={`key${lit ? ' lit' : ''}`} disabled={disabled} onClick={once(onClick)}>
      <span className="key-who">{who}</span>
      <b>{title}{lit && <Glyph name="arrow" size={22} />}</b>
      <span className={`key-note is-${state}`}>{note}</span>
    </button>
  );
}

function Session({ x, busy, subagent }) {
  const body = useRef(null);
  useEffect(() => { body.current?.scrollTo({ top: body.current.scrollHeight }); }, [x.log.length, x.issueKey]);
  return (
    <section className="tty session" aria-label={`Agent session on ${x.issueKey}`}>
      <p className="proof-h"><b>Claude Code</b><span>scripted agent, real hook</span></p>
      <div className="session-log" ref={body} role="log" tabIndex={0} aria-label="Session output">
        {x.log.length ? x.log.map((e, i) => <Entry key={i} e={e} />) : <p className="say">Nothing has run in this tab yet.</p>}
      </div>
      <button type="button" className="btn small" disabled={busy || x.status === 'Done'} onClick={once(subagent)}>Try a subagent</button>
    </section>
  );
}

// The issue panel, sized to its content as Jira does.
function PanelFrame({ issueKey }) {
  const frame = useRef(null);
  const [height, setHeight] = useState(520);
  const seen = useRef(null);
  useEffect(() => () => seen.current?.disconnect(), []);
  const watch = () => {
    const root = frame.current?.contentDocument?.getElementById('root');
    if (!root) return;
    seen.current?.disconnect();
    seen.current = new ResizeObserver(() => { const h = Math.ceil(root.getBoundingClientRect().height); if (h) setHeight(h); });
    seen.current.observe(root);
  };
  return <iframe ref={frame} className="panel-frame" title={`Burnrate panel on ${issueKey}`} src={`./issue-panel/index.html?issue=${issueKey}`} style={{ height }} onLoad={watch} />;
}
