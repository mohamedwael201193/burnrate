import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { Glyph, IS_SHIM, Logo, ShimBanner, clock, when } from '../../shared/lib.jsx';
import { useLive } from '../../shared/motion.jsx';
import { VIEWS, go, href, useRoute } from './router.js';
import { INSTALL_URL, IS_WEB } from './web.js';
import Home from './Home.jsx';
import Issues from './Issues.jsx';
import Gates from './Gates.jsx';
import Activity from './Activity.jsx';
import Proof from './Proof.jsx';
import Setup from './Setup.jsx';

const SCREEN = { home: Home, issues: Issues, gates: Gates, activity: Activity, proof: Proof, setup: Setup };

// One shell in Jira and on the web: a sidebar with every view, and one view at a time beside it.
// restart: web only, puts the sample tickets back to the beginning.
export default function App({ restart }) {
  const route = useRoute();
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [at, setAt] = useState(null);

  const seq = useRef(0); // only the newest answer may paint
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const out = await invoke('getDashboard');
      if (n !== seq.current) return;
      if (out?.ok === false) throw new Error(out.error || 'Burnrate could not load');
      setD(out);
      setErr(null);
      setAt(new Date().toISOString());
    } catch (e) {
      if (n === seq.current) setErr(String(e?.message || e));
    }
  }, []);
  useLive(load, 30000);

  const name = VIEWS.find((v) => v.id === route.view).name;
  useEffect(() => { window.scrollTo(0, 0); document.title = `${name} · Burnrate+`; }, [name]);

  const waiting = (d?.ledgers || []).reduce((n, x) => n + (x.pendingIncreases || 0), 0);
  const View = SCREEN[route.view];
  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href={href()}><Logo size={34} /><span>Burnrate+</span></a>
        <Nav view={route.view} waiting={waiting} />
        <div className="side-foot">
          {IS_WEB && (
            <>
              <p className="side-tag">SAMPLE data, not live Jira</p>
              <button type="button" className="side-link" onClick={async () => { await restart(); go('home'); }}>Start over</button>
              <a className="side-link" href={INSTALL_URL}>Install in Jira</a>
              <a className="side-link" href="/">Back to site</a>
            </>
          )}
          <Status err={err} hasData={!!d} at={at} />
        </div>
      </aside>
      <main className="main" id="main">
        <ShimBanner />
        {IS_WEB && <p className="tag sample web-tag">SAMPLE data, not live Jira</p>}
        {err && d && <p className="strip bad" role="alert"><span>Burnrate could not refresh: {err}</span><button type="button" className="link" onClick={load}>Retry</button></p>}
        <div className="view" key={route.view}>
          {err && !d && route.view !== 'proof' ? <Failed err={err} load={load} />
            : !d && route.view !== 'proof' ? <Loading name={name} />
              : <View d={d} sub={route.sub} refresh={load} restart={restart} />}
        </div>
      </main>
    </div>
  );
}

function Nav({ view, waiting }) {
  const at = VIEWS.findIndex((v) => v.id === view);
  const list = useRef(null);
  useEffect(() => { // on a phone the row scrolls: keep the open view in sight without moving the page
    const show = () => {
      const row = list.current;
      const on = row?.querySelector('[aria-current]');
      if (on && row.scrollWidth > row.clientWidth) row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2 });
    };
    show();
    document.fonts?.ready.then(show); // the labels grow when the typeface lands, and when a count appears
  }, [view, waiting > 0]);
  return (
    <nav className="nav" aria-label="Burnrate views" ref={list} style={{ '--at': at }}>
      <span className="nav-ink" aria-hidden="true" />
      {VIEWS.map((v) => (
        <a key={v.id} href={href(v.id)} aria-current={v.id === view ? 'page' : undefined}>
          <Glyph name={v.icon} size={20} /><span>{v.name}</span>
          {v.id === 'issues' && waiting > 0 && <i className="nav-n num"><span className="sr">, waiting for a person: </span>{waiting}</i>}
        </a>
      ))}
    </nav>
  );
}

// "Live" is only claimed for a real Forge backend.
function Status({ err, hasData, at }) {
  let text = 'Connecting';
  if (err) text = hasData ? 'Showing last data' : 'Backend error';
  else if (at) text = `${IS_SHIM ? 'Updated' : 'Live, updated'} ${clock(at)}`;
  return <p className={`status num${err ? ' bad' : at ? ' on' : ''}`} title={at ? when(at) : undefined}>{text}</p>;
}

function Failed({ err, load }) {
  return (
    <section className="card failed" role="alert">
      <Glyph name="lock" size={32} /><h1>Burnrate could not load</h1><p className="muted">{err}</p>
      <button className="btn primary" type="button" onClick={load}>Retry</button>
    </section>
  );
}

// The shape of a view with nothing in it. No digits, no spinner.
function Loading({ name }) {
  return (
    <div aria-busy="true" aria-label="Loading budgets" className="stack">
      <header className="head"><div><h1>{name}</h1><p>Reading the meters.</p></div></header>
      <div className="ghost stage-ghost" /><div className="ghost-row"><div className="ghost" /><div className="ghost" /><div className="ghost" /><div className="ghost" /></div>
    </div>
  );
}
