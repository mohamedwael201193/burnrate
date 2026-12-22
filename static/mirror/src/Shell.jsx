import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Glyph, Logo } from '../../shared/Glyphs.jsx';
import { fmtUsd as usd } from '../../../src/budget.js';
import { STATUSES } from './backend.js';
import { nextStep } from './story.js';

const INSTALL = 'https://developer.atlassian.com/console/install/bfc2dcf6-c831-47c2-8f4b-dc03349b1f7c?signature=AYABeOD1E%2F2uiBDvTxNSuL%2BvuSAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAANIlyGPcdC%2FVa9Jf1Ysn5CX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJuDh4dnN9hWDqhjX9q6hKoFPTcLU1HmRNo7St7grthJLe%2FXXgZr1BO9ZQffp2pDVVNiJ%2BaBS1PCPhjbIOOgQbMgnc%3D&product=jira';
const SITE = 'https://burnrate-james32135s-projects.vercel.app';
const REPO = 'https://github.com/mohamedwael201193/burnrate';
const STORY = 'BURN-1';
const DASH = 'dashboard';

const useHash = () => useSyncExternalStore(
  (fn) => { window.addEventListener('hashchange', fn); return () => window.removeEventListener('hashchange', fn); },
  () => window.location.hash.slice(1),
);

export default function Shell({ mirror }) {
  useSyncExternalStore(mirror.subscribe, mirror.version);
  const hash = useHash();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [round, setRound] = useState(0); // a restart also restarts the frames
  const term = useRef(null);
  const ticket = useRef(null);
  const frame = useRef(null);

  const issues = mirror.issues();
  const dash = hash === DASH;
  const [issueKey, setIssueKey] = useState(STORY);
  const open = issues.find((i) => i.key === hash.toUpperCase())?.key || issueKey; // the dashboard keeps the last ticket behind it
  useEffect(() => { setIssueKey(open); }, [open]);
  useEffect(() => { if (hash && !dash && hash !== open) window.history.replaceState(null, '', `#${open}`); }, [hash, dash, open]); // a link to a ticket that does not exist
  const x = mirror.look(open);

  const go = (to) => { window.location.hash = to; };
  const act = async (fn, ref) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(`That did not work: ${String(e?.message || e)}`); }
    setBusy(false);
    ref?.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const run = () => act(() => mirror.runAgent(open), term);
  const move = (status) => act(() => mirror.move(open, status), ticket);
  const showRequest = () => {
    const key = frame.current?.contentDocument?.querySelector('.ask .btn.primary');
    (key || frame.current)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    key?.focus({ preventScroll: true });
  };
  const restart = () => act(async () => { await mirror.reset(); setRound((n) => n + 1); go(STORY); window.scrollTo(0, 0); });

  // The label changes under the pointer, so the second half of a double-click must not press the next step.
  const step = dash
    ? { h: 'The dashboard a team lead opens: every ticket, one ledger.', p: 'What you did on the ticket is already here.', label: `Back to ${open}`, fn: () => go(open) }
    : nextStep(x, { run, move, showRequest, dashboard: () => go(DASH), restart });

  return (
    <div className="page">
      <header className="top">
        <a className="top-brand" href={SITE}><Logo size={28} /><b>Burnrate+</b></a>
        <span className="top-tag">Demo mirror</span>
        <nav>
          <a className="wide-only" href={REPO}>Source</a>
          <a className="wide-only" href={INSTALL}>Install in Jira</a>
          <button type="button" className="link" onClick={restart}>Start over</button>
        </nav>
      </header>

      <div className="intro">
        <h1>{!dash && open === STORY ? 'This ticket’s AI budget is used up. See what happens next.' : 'Agents work on your tickets. You hold the budget.'}</h1>
        <p><b>Not live Jira.</b> These are the app’s real screens and rules, running in this tab on SAMPLE data, with a scripted agent.</p>
      </div>

      <section className="guide" aria-label="What to do next">
        {!dash && open === STORY && <Steps x={x} />}
        <div className="guide-row">
          <div aria-live="polite">
            <h2>{step.h}</h2>
            <p>{step.p}</p>
          </div>
          <div className="guide-act">
            {step.install && <a className="btn" href={INSTALL}>Install in Jira</a>}
            <button type="button" className="btn primary" disabled={busy} onClick={(e) => { if (e.detail < 2) step.fn(); }}>{step.label}<Glyph name="arrow" size={18} /></button>
          </div>
        </div>
        {(error || x.saveError) && <p className="err" role="alert">{error || 'This browser blocks storage, so a reload starts the demo over.'}</p>}
      </section>

      <div className={`stage${dash ? ' wide' : ''}`}>
        {!dash && <Terminal x={x} box={term} busy={busy} run={run} subagent={() => act(() => mirror.trySubagent(open), term)} />}
        <section className="jira" aria-label="Jira window">
          <div className="tabs">
            <label className="pick">
              <span className="sr">Ticket</span>
              <select value={open} onChange={(e) => go(e.target.value)}>
                {issues.map((i) => <option key={i.key} value={i.key}>{i.key} {i.summary}</option>)}
              </select>
            </label>
            <button type="button" aria-current={!dash || undefined} onClick={() => go(open)}>Ticket</button>
            <button type="button" aria-current={dash || undefined} onClick={() => go(DASH)}>Burnrate+ dashboard</button>
          </div>
          {dash
            ? <iframe key={`dash-${round}`} className="dash" title="Burnrate+ dashboard" src="./dashboard/index.html" />
            : (
              <article className="ticket">
                <Ticket x={x} box={ticket} busy={busy} move={move} />
                <h3>Burnrate</h3>
                <PanelFrame key={`${open}-${round}`} frame={frame} issueKey={open} />
                {x.comments.length > 0 && (
                  <>
                    <h3>Comments</h3>
                    <ul className="comments">{x.comments.map((c, i) => <li key={`${c.at}-${i}`}><b>Burnrate</b><p>{c.text}</p></li>)}</ul>
                  </>
                )}
              </article>
            )}
        </section>
      </div>
    </div>
  );
}

function Steps({ x }) {
  const steps = [['Agent stopped', !!x.budget.lastStop], ['Done refused', x.refusals > 0], ['You approve', x.approvedUsd > 0], ['Ticket closes', x.status === 'Done']];
  const now = steps.findIndex(([, ok]) => !ok);
  return (
    <ol className="story">
      {steps.map(([name, ok], i) => (
        <li key={name} className={ok ? 'ok' : ''} aria-current={i === now ? 'step' : undefined}>
          <i>{ok ? <Glyph name="check" size={14} /> : i + 1}</i>{name}{ok && <span className="sr">, happened</span>}
        </li>
      ))}
    </ol>
  );
}

function Terminal({ x, box, busy, run, subagent }) {
  const body = useRef(null);
  useEffect(() => { body.current?.scrollTo({ top: body.current.scrollHeight }); }, [x.log.length, x.issueKey]);
  return (
    <section className="term" ref={box} aria-label={`Agent session on ${x.issueKey}`}>
      <div className="term-bar"><b>Claude Code on {x.issueKey}</b><span>scripted agent, real hook</span></div>
      <div className="term-body" ref={body} role="log" tabIndex={0} aria-label="Session output">
        <p className="cmd">{x.summary}</p>
        {x.requests > 0 && !x.log.length && <p className="say">{x.requests} requests so far, {usd(x.budget.spentUsd)} spent on this ticket.</p>}
        {x.log.map((e, i) => <Entry key={i} e={e} />)}
      </div>
      <div className="term-keys">
        {x.finished
          ? <button type="button" className="btn small" disabled={busy} onClick={subagent}>Try a subagent</button>
          : <button type="button" className="btn small wide-only" disabled={busy} onClick={(e) => { if (e.detail < 2) run(); }}>Run next tool</button>}
      </div>
    </section>
  );
}

function Entry({ e }) {
  if (e.t === 'say') return <p className="say">{e.text}</p>;
  return (
    <div className={`call ${e.t}`}>
      <p><b>{e.tool}</b>({e.arg})</p>
      {e.t === 'denied'
        ? <><p className="res">Denied by the Burnrate hook</p><p className="why">{e.text}</p></>
        : <><p className="res">{e.text} <span>+{usd(e.costUsd)}</span></p>{e.context && <p className="why">{e.context}</p>}</>}
    </div>
  );
}

function Ticket({ x, box, busy, move }) {
  const stale = x.budget.verdict !== 'over'; // the refusal was true when Jira gave it; after an approval it is history
  return (
    <header className="t-head" ref={box}>
      <p className="crumb">Projects / Burnrate demo / {x.issueKey}</p>
      <div className="t-row">
        <h2>{x.summary}</h2>
        <label className={`status s-${x.status === 'Done' ? 'done' : 'open'}`}>
          <span className="sr">Status</span>
          <select value={x.status} disabled={busy} onChange={(e) => move(e.target.value)}>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      {x.refusal && !stale && (
        <div className="refusal" role="alert">
          <Glyph name="lock" size={20} />
          <div><b>{x.issueKey} did not move to Done</b><p>{x.refusal.message}</p></div>
        </div>
      )}
    </header>
  );
}

// The issue panel, sized to its content as Jira does.
function PanelFrame({ issueKey, frame }) {
  const [height, setHeight] = useState(520);
  const seen = useRef(null);
  useEffect(() => () => seen.current?.disconnect(), []);
  const watch = () => {
    const root = frame.current?.contentDocument?.getElementById('root');
    if (!root) return;
    seen.current?.disconnect();
    seen.current = new ResizeObserver(() => setHeight(Math.ceil(root.getBoundingClientRect().height)));
    seen.current.observe(root);
  };
  return <iframe ref={frame} className="panel-frame" title={`Burnrate panel on ${issueKey}`} src={`./issue-panel/index.html?issue=${issueKey}`} style={{ height }} onLoad={watch} />;
}
