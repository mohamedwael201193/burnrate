import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { router } from '@forge/bridge';
import facts from 'virtual:burnrate-facts';
import { CopyBlock, Glyph, Listbox, hasSample } from '../../shared/lib.jsx';
import { Head, Pills } from './Ui.jsx';
import { go, href } from './router.js';
import { INSTALL_URL, IS_WEB, SITE } from './web.js';
import './proof.css';

// Proof & Judges: what was recorded on live Jira, what a judge can try, and every evidence document. It reads nothing from
// the ledger except the sample ticket's key, so it works before the dashboard has loaded.

const LOGS = [{ id: 'v4', label: 'v4 rules', file: 'v4-live.json' }, { id: 'provider', label: 'Provider bill', file: 'provider-live.json' }];
const external = (url) => (IS_WEB ? { href: url, target: '_blank', rel: 'noopener' } : { href: url, onClick: (e) => { e.preventDefault(); router.open(url); } });

// The entries differ in shape: an answer can sit on the entry, under out, under body, or under the jira call that a demo
// step made. Jira's own transition answer decides where there is one. Otherwise any ok:false or status from 400 up is a
// refusal. A 404 is the check that a removed ticket is gone, not a refusal, so it counts as neither.
export function verdict(e) {
  const out = typeof e.out === 'object' ? e.out : null;
  const jira = e.jira || out?.jira;
  if (jira) return { kind: jira.status >= 400 ? 'refused' : 'allowed', code: jira.status };
  const parts = [e, out, e.body, out?.body].filter(Boolean);
  const code = parts.map((p) => p.status).find(Number.isInteger);
  const oks = parts.map((p) => p.ok).filter((x) => typeof x === 'boolean');
  if (code === 404) return { kind: 'none', code };
  if (oks.includes(false) || code >= 400) return { kind: 'refused', code };
  if (oks.includes(true) || (code >= 200 && code < 300)) return { kind: 'allowed', code };
  return { kind: 'none', code };
}
const WORD = { refused: 'Refused', allowed: 'Allowed', none: 'No verdict' };
const Mark = ({ v }) => <span className={`pf-mark ${v.kind}`}>{WORD[v.kind]}{v.code ? <span className="num"> {v.code}</span> : null}</span>;

export default function Proof({ d, sub }) {
  const [log, setLog] = useState('v4');
  const [filter, setFilter] = useState('all');
  const [n, setN] = useState(1);
  const tab = !sub ? 'evidence' : sub === 'judges' ? 'judges' : 'documents';
  const reading = tab === 'documents' && sub !== 'documents';
  useEffect(() => { window.scrollTo(0, 0); }, [sub]);

  return (
    <div className="pf">
      <Head title="Proof & Judges" action={tab === 'judges' && <a className="btn primary" href={href('proof', 'guide')}>Read the full guide<Glyph name="arrow" size={18} /></a>}>
        {tab === 'evidence' ? 'What Jira and the app answered, as recorded.' : tab === 'judges' ? 'What you can check yourself in a few minutes. Ticks stay in this tab.' : 'The evidence documents and the judge guide, from the repository.'}
      </Head>
      <div className="pf-top">
        <Pills label="Proof sections" value={tab} onChange={(id) => go('proof', id === 'evidence' ? null : id)} items={[{ id: 'evidence', label: 'Live evidence' }, { id: 'judges', label: 'For judges' }, { id: 'documents', label: 'Documents' }]} />
        {tab === 'evidence' && <Counts />}
      </div>
      <div role="tabpanel" className="pf-panel" key={reading ? 'documents' : tab}>
        {tab === 'evidence' && <Evidence log={log} setLog={setLog} filter={filter} setFilter={setFilter} n={n} setN={setN} />}
        {tab === 'judges' && <Judges d={d} showRefused={() => { setLog('v4'); setFilter('refused'); setN(19); go('proof'); }} />}
        {tab === 'documents' && <Documents id={reading ? sub : null} />}
      </div>
    </div>
  );
}

/* ---------- live evidence ---------- */

const COUNTS = [
  { id: 'tests', label: 'tests pass' },
  { id: 'judge', label: 'judge steps pass' },
  { id: 'attacks', label: 'attacks blocked' },
];

function Counts() {
  return (
    <div className="pf-counts">
      <ul>{COUNTS.map((c) => <li key={c.id}><b className="num">{facts.counts[c.id].pass}/{facts.counts[c.id].of}</b><span>{c.label}</span></li>)}</ul>
      <p>Local, Jira and storage are stand-ins</p>
    </div>
  );
}

// Real and scripted stay in view where there is room. On a narrow screen they fold, so the log is not two screens down.
const NARROW = '(max-width: 899px)';
const narrowNow = () => window.matchMedia(NARROW).matches;
const watchNarrow = (fn) => { const m = window.matchMedia(NARROW); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn); };

function About({ data }) {
  const narrow = useSyncExternalStore(watchNarrow, narrowNow);
  const parts = (
    <div className="pf-parts">
      <div><h2>Real</h2><ul>{data.real.map((x) => <li key={x}>{x}</li>)}</ul></div>
      <div><h2>Scripted</h2><ul>{data.scripted.map((x) => <li key={x}>{x}</li>)}</ul></div>
      <div><h2>Afterwards</h2><p>{data.cleanup}</p></div>
    </div>
  );
  return (
    <div className="pf-about">
      <p><b>Development install, not production.</b> {data.what.replace(/ Not the production install\.$/, '')}</p>
      {narrow ? <details><summary><Glyph name="chevron" size={16} />What was real, what was scripted</summary>{parts}</details> : parts}
    </div>
  );
}

function Evidence({ log, setLog, filter, setFilter, n, setN }) {
  const data = facts.logs[log];
  const all = data.log.map((e) => ({ e, v: verdict(e) }));
  const shown = all.filter((x) => filter === 'all' || x.v.kind === filter);
  const on = shown.find((x) => x.e.n === n) || shown[0];
  const count = (kind) => all.filter((x) => x.v.kind === kind).length;
  const list = useRef(null);
  const detail = useRef(null);

  // The chosen row stays in sight inside its own list; the page does not move.
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector('[aria-current]');
    if (!row) return;
    const top = row.offsetTop - box.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + row.offsetHeight - box.clientHeight;
    if (detail.current) detail.current.scrollTop = 0;
  }, [on?.e.n, log]);

  const pick = (e) => {
    setN(e.n);
    // On a phone the answer is under the list.
    if (narrowNow()) detail.current?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (ev) => {
    const i = shown.indexOf(on);
    const to = { ArrowDown: Math.min(shown.length - 1, i + 1), ArrowUp: Math.max(0, i - 1), Home: 0, End: shown.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    setN(shown[to].e.n);
    list.current.querySelectorAll('button')[to]?.focus({ preventScroll: true });
  };

  return (
    <>
      <section className="card pf-viewer" aria-label="Recorded live log">
        <div className="pf-tools">
          <Listbox label="Log" value={log} onChange={(v) => { setLog(v); setN(1); }} options={LOGS.map((l) => ({ value: l.id, label: `${l.label}, ${facts.logs[l.id].log.length} entries` }))} />
          <Pills kind="filter" label="Filter by answer" value={filter} onChange={setFilter} items={[{ id: 'all', label: 'All', count: all.length }, { id: 'refused', label: 'Refused', count: count('refused') }, { id: 'allowed', label: 'Allowed', count: count('allowed') }]} />
          <a className="pf-dl" {...external(SITE + LOGS.find((l) => l.id === log).file)}>Whole log as JSON</a>
        </div>
        <About data={data} />
        {on ? (
          <div className="pf-split">
            <ul className="pf-list" ref={list} onKeyDown={onKey} aria-label="Log entries. Up and down arrows move through them.">
              {shown.map(({ e, v }) => (
                <li key={e.n}>
                  <button type="button" aria-current={e.n === on.e.n ? 'true' : undefined} tabIndex={e.n === on.e.n ? 0 : -1} onClick={() => pick(e)}>
                    <span className="num pf-n">{e.n}</span>
                    <span className="pf-w">{e.what}</span>
                    <span className="num pf-t">{e.at.slice(11, 19)} UTC</span>
                    <Mark v={v} />
                  </button>
                </li>
              ))}
            </ul>
            <Entry x={on} box={detail} />
          </div>
        ) : <p className="muted">No entry in this log is {filter}.</p>}
      </section>
    </>
  );
}

function Entry({ x: { e, v }, box }) {
  const out = typeof e.out === 'object' ? e.out : null;
  const jira = e.jira || out?.jira;
  // Jira's words are a transition's message or its REST errors; a reason or error is Burnrate's own.
  const said = [jira?.message, e.message, out?.message, ...(out?.body?.errorMessages || [])].filter(Boolean);
  const silent = !said.length && [jira, e, out].some((p) => p && p.message === null);
  const parts = [jira, e, out, e.body, out?.body].filter(Boolean);
  const reason = parts.map((p) => p.reason || p.error).find(Boolean);
  const code = parts.map((p) => p.code).find(Boolean);
  const recorded = [
    v.code && `Status ${v.code}`,
    // Beside a Jira answer, the step's own ok only says that the step ran.
    ...(jira ? [] : [...new Set(parts.map((p) => p.ok).filter((o) => o !== undefined))].map((o) => `ok: ${o}`)),
    code && `code: ${code}`,
    typeof e.value === 'boolean' && `value: ${e.value}`,
    typeof jira?.moved === 'boolean' && (jira.moved ? 'The ticket moved' : 'The ticket did not move'),
    typeof e.out === 'string' && e.out,
    typeof e.status === 'object' && e.status?.value?.label && `Badge: ${e.status.value.label}`,
  ].filter(Boolean);
  return (
    <article className="pf-entry" ref={box} tabIndex={0} aria-label={`Entry ${e.n}`}>
      <p className="pf-meta"><Mark v={v} /><span className="num">Entry {e.n}</span><span className="num">{e.at.slice(0, 10)} {e.at.slice(11, 19)} UTC</span></p>
      <h2>What was tried</h2>
      <p className="pf-tried">{e.what}{e.issue ? <span className="num muted"> ({e.issue})</span> : null}</p>
      <h2>Answer</h2>
      {recorded.length ? <p className="pf-facts num">{recorded.map((f) => <span key={f}>{f}</span>)}</p> : <p className="muted">No status or ok value was recorded. The raw entry is below.</p>}
      {reason && <p><span className="muted">Burnrate&apos;s reason: </span>{reason}</p>}
      {said.map((m) => <figure className={`pf-jira ${v.kind}`} key={m}><figcaption>Jira&apos;s message, word for word</figcaption><blockquote>{m}</blockquote></figure>)}
      {silent && <p className="muted">Jira returned no message.</p>}
      <h2>Raw JSON</h2>
      <pre className="pf-raw">{JSON.stringify(e, null, 2)}</pre>
    </article>
  );
}

/* ---------- for judges ---------- */

// Drawn from JUDGES.md, with the app's own addresses. In Jira the sample is loaded on the reader's own issue.
function tries(d) {
  const sample = IS_WEB ? 'BURN-1' : (d?.ledgers || []).find(hasSample)?.issueKey;
  return [
    { id: 'demo', time: '1 minute', title: 'Get a Done refused', text: 'An agent said $0.01, the provider billed $4.50. Count the $4.49 and the ticket moves.', to: href('gates', 'run'), act: 'Run the demo' },
    { id: 'sample', time: '2 minutes', title: 'Stop an agent, then approve', text: sample ? `${sample} spent $2.37 of $2.00. It is refused until you approve more.` : 'Open any issue, the Burnrate panel, then Load sample: $2.37 of $2.00.', to: sample ? href('issues', sample) : href('issues'), act: sample ? `Open ${sample}` : 'Open issues' },
    { id: 'refused', time: '1 minute', title: 'Read what live Jira refused', text: 'Recorded on the development install, with scripted people and amounts.', act: 'See refusals' },
    { id: 'tools', time: '1 minute', title: 'See what an agent can call', text: `${facts.tools.length} tools. None of them approves.`, to: href('setup', 'tools'), act: 'Open tools' },
    { id: 'gate', time: '2 minutes', title: 'See a request held before it is sent', text: 'Seven runs of one refactor on $0.20 to $0.40, none over. Local harness.', to: href('proof', 'gate-session'), act: 'Read the runs' },
    { id: 'connect', time: '5 minutes', title: 'Connect your own agent', text: 'Claude Code and a Jira site. Make the agent secret, paste one command.', to: href('setup'), act: 'Open Setup' },
  ];
}
const COMMANDS = [
  { id: 'judge', cmd: 'npm run judge', text: `${facts.counts.judge.pass}/${facts.counts.judge.of} steps. No install, no Atlassian account.` },
  { id: 'test', cmd: 'npm test', text: `${facts.counts.tests.pass}/${facts.counts.tests.of} tests: the rules and a rogue agent.` },
  { id: 'attacks', cmd: 'npm run attacks', text: `${facts.counts.attacks.of} ways to reach Done unaccounted. ${facts.counts.attacks.pass} blocked.` },
];
const KEY = 'burnrate-judge-ticks';
// Jira's frame may block storage: then the ticks last as long as the screen.
const stored = () => { try { const x = JSON.parse(window.sessionStorage.getItem(KEY)); return Array.isArray(x) ? x : []; } catch { return []; } };

function Judges({ d, showRefused }) {
  const [done, setDone] = useState(stored);
  const items = tries(d);
  const total = items.length + COMMANDS.length;
  const ticked = [...items, ...COMMANDS].filter((x) => done.includes(x.id)).length;
  const toggle = (id) => {
    const next = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
    setDone(next);
    try { window.sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* blocked: keep them on screen only */ }
  };
  const tick = (id, title) => (
    <button type="button" className="pf-tick" role="checkbox" aria-checked={done.includes(id)} aria-label={`Tried: ${title}`} onClick={() => toggle(id)}>
      <Glyph name="check" size={18} />
    </button>
  );
  return (
    <>
      <div className="pf-progress">
        <b className="num" aria-live="polite">{ticked} of {total} tried</b>
        <span className="pf-bar" aria-hidden="true"><i style={{ transform: `scaleX(${ticked / total})` }} /></span>
        {IS_WEB && <a className="pf-dl" {...external(INSTALL_URL)}>Install in your Jira site</a>}
      </div>
      <div className="pf-judges">
        <section className="card" aria-label="In the app">
          <h2>In the app</h2>
          <ul className="pf-tries">
            {items.map((x) => (
              <li key={x.id} className={done.includes(x.id) ? 'done' : ''}>
                {tick(x.id, x.title)}
                <div><b>{x.title}</b><p>{x.text} <span className="pf-time">{x.time}.</span></p></div>
                {x.to ? <a className="btn small" href={x.to}>{x.act}</a> : <button type="button" className="btn small" onClick={showRefused}>{x.act}</button>}
              </li>
            ))}
          </ul>
        </section>
        <section className="card" aria-label="In the repository">
          <h2>In the repository</h2>
          <ul className="pf-cmds">
            {COMMANDS.map((c) => (
              <li key={c.id} className={done.includes(c.id) ? 'done' : ''}>
                <div className="pf-cmd">{tick(c.id, c.cmd)}<p>{c.text}</p></div>
                <CopyBlock title="Terminal" text={c.cmd} label={`Command ${c.cmd}`} />
              </li>
            ))}
          </ul>
          <p className="muted small">Jira and storage are stand-ins here. This does not replace the live proofs.</p>
        </section>
      </div>
    </>
  );
}

/* ---------- documents ---------- */

const plain = (html) => html.replace(/<[^>]+>/g, '');
// A link to the web app opens it here, in Jira too. Other web links leave: a new tab on the web, Jira's router in Jira.
const APP = `${SITE}#/app`;
const prepare = (html) => (IS_WEB ? html.replace(/<a href="(https?:[^"]*)"/g, (a, url) => (url.startsWith(APP) ? a : `${a} target="_blank" rel="noopener"`)) : html);

function Documents({ id }) {
  const [docs, setDocs] = useState(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    import('virtual:burnrate-docs').then((m) => live && setDocs(m.default), () => live && setFailed(true));
    return () => { live = false; };
  }, [round]);

  if (failed) return <div className="strip bad" role="alert"><span>The documents did not load.</span><button type="button" className="link" onClick={() => setRound(round + 1)}>Retry</button></div>;
  if (!docs) return <div className="stackish" aria-busy="true" aria-label="Loading documents"><div className="ghost pf-ghost" /><div className="ghost pf-ghost" /></div>;
  if (!docs.length) return <p className="muted">This build holds no documents.</p>;

  const doc = docs.find((x) => x.id === id);
  if (!doc) {
    return (
      <ul className="card pf-index">
        {docs.map((x) => <li key={x.id}><a href={href('proof', x.id)}><Glyph name="approve" size={20} /><span dangerouslySetInnerHTML={{ __html: x.title }} /></a></li>)}
      </ul>
    );
  }
  return (
    <div className="pf-reader">
      <nav className="pf-side" aria-label="Documents">
        {docs.map((x) => <a key={x.id} href={href('proof', x.id)} aria-current={x.id === doc.id ? 'page' : undefined} dangerouslySetInnerHTML={{ __html: x.title }} />)}
      </nav>
      <div className="pf-pick"><Listbox label="Document" value={doc.id} onChange={(v) => go('proof', v)} options={docs.map((x) => ({ value: x.id, label: plain(x.title).replaceAll('&amp;', '&') }))} /></div>
      <Page key={doc.id} doc={doc} />
    </div>
  );
}

function Page({ doc }) {
  const box = useRef(null);
  const onClick = (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    const to = a.dataset.to;
    const url = a.getAttribute('href');
    if (to) {
      e.preventDefault();
      const h = box.current.querySelector(`[id="${to}"]`);
      if (!h) return;
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
      h.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } else if (url.startsWith(APP)) {
      e.preventDefault();
      window.location.hash = url.slice(SITE.length);
    } else if (!IS_WEB && /^https?:/.test(url)) {
      e.preventDefault();
      router.open(url);
    }
  };
  return (
    <article className="card pf-doc" ref={box} onClick={onClick}>
      <h2 className="pf-title" dangerouslySetInnerHTML={{ __html: doc.title }} />
      <div dangerouslySetInnerHTML={{ __html: prepare(doc.html) }} />
    </article>
  );
}
