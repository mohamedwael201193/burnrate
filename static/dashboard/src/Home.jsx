import React from 'react';
import { Glyph, SampleBadge, usd } from '../../shared/lib.jsx';
import Answer from './Answer.jsx';
import Road from './Road.jsx';
import { useSample, useStory } from './tour.js';
import { Metric } from './Ui.jsx';
import { go } from './router.js';
import { IS_WEB } from './web.js';
import './home.css';

const useTour = IS_WEB ? useStory : useSample; // a build constant, so the order of hooks never changes
// The label changes under the pointer, so the second half of a double-click must not press the next step.
const once = (fn) => (e) => { if (e.detail < 2) fn(); };

export default function Home({ d, refresh, restart }) {
  const t = useTour(d, refresh, restart);
  return (
    <div className="home">
      <header className="head">
        <div aria-live="polite"><h1 key={t.step.h}>{t.step.h}</h1><p>{t.step.p}</p></div>
        <div className="head-act">
          <button type="button" className="btn primary big next" disabled={t.busy} onClick={once(t.step.fn)}>{t.step.label}<Glyph name="arrow" className="gl-arrow" /></button>
        </div>
      </header>
      {t.error && <p className="strip bad" role="alert">{t.error}</p>}

      <section className="stage" aria-label={`The meter of ${t.x.issueKey}`}>
        <Road x={t.x} parked={t.parked} driving={t.driving} shut={t.shut} hit={t.hit} call={t.call} />
        <Answer x={t.x} dry={t.dry} />
      </section>

      <ol className="five" aria-label="One ticket, five steps">
        {t.marks.map((s, i) => (
          <li key={s.id} className={`${s.done ? 'done' : ''}${s.bad ? ' bad' : ''}${t.now === s.id ? ' now' : ''}`}>
            <button type="button" disabled={t.busy || !s.fn} aria-current={t.now === s.id ? 'step' : undefined} onClick={once(() => s.fn())}>
              <i>{s.done ? <Glyph name={s.bad ? 'close' : 'check'} size={18} /> : i + 1}</i>
              <b>{s.title}</b>
              <span className="num">{s.value}</span>
            </button>
          </li>
        ))}
      </ol>

      <Metrics d={d} />
    </div>
  );
}

// Real money and sample money are never added together. With no real issue yet, the cards show the sample and say so.
function Metrics({ d }) {
  const { real, sample } = d.receipts;
  const isSample = !(real.issues > 0);
  const n = isSample ? sample : real;
  const from = isSample ? <SampleBadge /> : sample.issues > 0 ? `and ${usd(sample.spentUsd)} of sample` : 'Reported cost';
  const waits = (d.queue || []).length;
  return (
    <div className="metrics" aria-label="Across every ticket">
      <Metric label="Spent" value={usd(n.spentUsd)} note={from} onClick={() => go('activity', 'totals')} />
      <Metric label="Waiting for a person" value={waits} note={waits ? 'Open the request' : 'Nothing to decide'} onClick={() => go('issues', d.queue?.[0]?.issueKey)} />
      <Metric label="Over the limit" value={n.overBudget} tone={n.overBudget ? 'over' : ''} note={`of ${n.issues} on the meter`} onClick={() => go('issues')} />
      <Metric label="Agent stops" value={n.stops} note="Recorded by the hook" onClick={() => go('activity')} />
    </div>
  );
}
