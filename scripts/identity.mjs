// DEV ONLY. Draws the Meter identity assets from one set of tokens, so every surface shows the same figure.
// Writes docs/design/*.svg, static/identity/index.html, and PNG copies (rendered with the product fonts, because GitHub
// does not load fonts inside an SVG) to docs/readme/ and docs/screens/identity-*.png.
//
// Usage: node scripts/identity.mjs     env PW_DIR: playwright-core install dir (default /var/tmp/pw), as in screens.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(ROOT, ...p);
const C = { cab: '#FFCB1F', lo: '#B98A00', ink: '#14161B', ink2: '#23262E', line: '#3A3F4B', ground: '#EFEFEA', white: '#FFFFFF', text: '#F4F4F0', muted: '#A9ADB8', mutedL: '#555860', stop: '#FF6B5E', stopL: '#C4201C', go: '#45DB91', goL: '#0A7340', hold: '#82B8FF' };
const SANS = `font-family="Archivo, 'Helvetica Neue', Arial, sans-serif"`;
const MONO = `font-family="'Spline Sans Mono', ui-monospace, Menlo, Consolas, monospace"`;
const LIMIT = 1 / 1.3; // 100% of budget on a 0 to 130% scale, as in static/shared/Meter.jsx

const T = (x, y, s, { size = 16, fill = C.text, w = 500, mono = false, end = false, mid = false, wide = false, extra = '' } = {}) =>
  `<text x="${x}" y="${y}" ${mono ? MONO : SANS} font-size="${size}" font-weight="${w}" fill="${fill}"${end ? ' text-anchor="end"' : mid ? ' text-anchor="middle"' : ''}${wide ? ' style="font-stretch:114%;letter-spacing:-.035em"' : ''} ${extra}>${s.replace(/&/g, '&amp;')}</text>`;
const R = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${x.toFixed(1)}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''} fill="${fill}" ${extra}/>`;

// spent and held are fractions of the budget. on: colour of lit ticks.
function meter(x, y, w, h, { spent = 0, held = 0, pitch = 11, tick = 5, on = C.cab, off = C.line, post = C.white, back = C.ink, past = C.stop, pastOff = '#5E3532' } = {}) {
  let s = '';
  const to = (f) => f / 1.3;
  for (let p = 0; p + tick <= w; p += pitch) {
    const f = (p + tick / 2) / w;
    const beyond = f > LIMIT;
    const lit = f <= to(spent);
    s += R(x + p, y, tick, h, lit ? (beyond ? past : on) : (beyond ? pastOff : off));
    if (!lit && f <= to(spent + held)) s += R(x + p, y + h / 2, tick, h / 2, C.hold);
  }
  const px = x + w * LIMIT;
  return s + R(px - 7, y - 10, 14, h + 20, back) + R(px - 3, y - 10, 6, h + 20, post, 3);
}
const mark = (x, y, s, bg = C.cab, fg = C.ink) => `<g transform="translate(${x} ${y}) scale(${s / 32})"><rect width="32" height="32" rx="8" fill="${bg}"/><g fill="${fg}"><rect x="5" y="14" width="2.6" height="11" rx=".6"/><rect x="9.2" y="14" width="2.6" height="11" rx=".6"/><rect x="13.4" y="14" width="2.6" height="11" rx=".6"/><rect x="17.6" y="7" width="3.6" height="18" rx=".8"/><path d="M25.1 7h2v2.7h2.7v2h-2.7v2.7h-2v-2.7h-2.7v-2h2.7z"/></g></g>`;
const svg = (w, h, label, body, bg = C.ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${bg ? R(0, 0, w, h, bg, 24) : ''}${body}</svg>\n`;
const lead = (x1, y1, x2, y2, c = C.muted) => `<path d="M${x1} ${y1}V${y2}${x2 !== x1 ? `H${x2}` : ''}" fill="none" stroke="${c}" stroke-width="1.5"/>`;

const anatomy = (() => {
  const x = 60; const w = 1080; const y = 170; const h = 120; const post = x + w * LIMIT;
  return svg(1200, 440, 'The meter, annotated: yellow ticks are money spent, half-height blue ticks are held by the agent and not spent, grey is left, the post is the limit at 100 percent of budget, red is past the limit.',
    T(60, 72, 'One figure on every surface', { size: 30, w: 700, wide: true })
    + meter(x, y, w, h, { spent: .45, held: .25 })
    + lead(200, 164, 200, 142) + T(200, 130, 'Spent', { mid: true, size: 18, w: 650, fill: C.cab })
    + lead(478, 224, 478, 142) + T(478, 130, 'Held, not spent', { mid: true, size: 18, w: 650, fill: C.hold })
    + lead(768, 164, 768, 142) + T(768, 130, 'Left', { mid: true, size: 18, w: 650 })
    + T(post, 130, 'Limit', { mid: true, size: 18, w: 650 })
    + lead(1064, 164, 1064, 142) + T(1064, 130, 'Past the limit', { mid: true, size: 18, w: 650, fill: C.stop })
    + T(60, 334, '0', { mono: true, fill: C.muted }) + T(post, 334, '100% of budget', { mono: true, mid: true }) + T(1140, 334, '130%', { mono: true, end: true, fill: C.muted })
    + T(60, 392, 'Held is half height, so the shape says it is not spent without the colour. The post stands in the same place on every meter.', { size: 17, fill: C.muted }));
})();

const flow = (() => {
  const beats = [
    ['1', 'A person sets the limit', 'on the Jira issue', { spent: 0 }],
    ['2', 'The agent holds money', 'through Atlassian MCP', { spent: 0, held: .25 }],
    ['3', 'Real cost lands', 'over OpenTelemetry', { spent: .965 }],
    ['4', 'The hook stops it', 'and Done is refused', { spent: 1.185 }],
    ['5', 'A person approves', 'the limit moves, work resumes', { spent: .79 }],
  ];
  const w = 224;
  return svg(1240, 330, 'Five steps: a person sets the limit, the agent holds money, real cost lands, the hook stops the agent, a person approves.',
    beats.map(([n, a, b, m], i) => {
      const x = 32 + i * (w + 14); const stop = i === 3;
      return R(x, 36, w, 258, C.ink2, 18) + R(x + 18, 54, 36, 40, stop ? '#A8362C' : C.lo, 10) + R(x + 18, 54, 36, 36, stop ? C.stop : C.cab, 10)
        + T(x + 36, 79, n, { mono: true, mid: true, size: 18, w: 700, fill: C.ink })
        + meter(x + 18, 124, w - 36, 62, { ...m, pitch: 8, tick: 4, back: C.ink2, post: stop ? C.stop : C.white })
        + T(x + 18, 236, a, { size: 17, w: 650 }) + T(x + 18, 262, b, { size: 14.5, fill: C.muted });
    }).join(''));
})();

const architecture = (() => {
  const box = (x, y, w, h, t, lines, edge = '#0B0C0F', fill = C.white, ink = C.ink, sub = C.mutedL) => R(x, y + 6, w, h, edge, 16) + R(x, y, w, h, fill, 16) + T(x + 22, y + 38, t, { size: 20, w: 700, fill: ink }) + lines.map((l, i) => T(x + 22, y + 66 + i * 23, l, { size: 15.5, fill: sub })).join('');
  const wire = (d, c = C.ink, dash = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const tip = (x, y, dir = 1, c = C.ink) => `<path d="M${x} ${y}l${-12 * dir} -8v16z" fill="${c}"/>`;
  return svg(1200, 560, 'Architecture: Claude Code reaches the Forge ledger through the hook, Atlassian MCP and OpenTelemetry. The ledger feeds the Done validator, the issue panel and the dashboard in Jira. Only a person in the panel or dashboard can approve.',
    T(48, 62, 'On your machine', { size: 17, w: 650, fill: C.mutedL }) + T(446, 62, 'Forge app', { size: 17, w: 650, fill: C.mutedL }) + T(828, 62, 'In Jira', { size: 17, w: 650, fill: C.mutedL })
    + wire('M370 146H410V230H434') + wire('M370 286H434') + wire('M370 426H410V342H434') + tip(446, 230) + tip(446, 286) + tip(446, 342)
    + wire('M752 230H790V146H814') + wire('M752 286H814') + wire('M752 342H790V426H814') + tip(826, 146) + tip(826, 286) + tip(826, 426)
    + box(48, 88, 322, 112, 'PreToolUse hook', ['Asks before every tool call', 'Denies it over budget'], C.stopL)
    + box(48, 230, 322, 112, 'Agent tools, rovo:mcp', ['Read, hold, release, ask, report', 'No approve tool'])
    + box(48, 372, 322, 112, 'Claude Code telemetry', ['Real cost of each request', 'over OpenTelemetry'])
    + box(446, 148, 306, 276, 'One ledger per issue', ['Budget, spent, held', 'Requests and approvals', 'Stops', 'Mirrored to an issue property'], '#000', C.ink, C.text, C.muted)
    + meter(468, 336, 262, 46, { spent: .7, held: .15, pitch: 9, tick: 4 })
    + box(828, 88, 324, 112, 'Done validator', ['Refuses the transition', 'while over budget'], C.stopL)
    + box(828, 230, 324, 112, 'Issue panel', ['A person sets the limit', 'and approves more'], C.lo, C.cab, C.ink, '#35321F')
    + box(828, 372, 324, 112, 'Dashboard', ['Every meter, every request', 'and the queue to decide'], C.lo, C.cab, C.ink, '#35321F')
    + T(48, 530, 'Yellow is where a person decides. No external backend and no outbound network permission in the manifest.', { size: 16, fill: C.mutedL }), C.ground);
})();

const receipt = (() => {
  const row = (y, k, v) => T(118, y, k, { mono: true, size: 16, fill: C.mutedL }) + T(402, y, v, { mono: true, size: 16, w: 600, fill: C.ink, end: true });
  let teeth = 'M92 150H428V604'; for (let x = 428; x > 92; x -= 24) teeth += `l-12 11l-12 -11`; teeth += 'Z';
  let bars = ''; for (let x = 0, i = 0; x < 280; i += 1) { const n = 'BURN-1 sample'.charCodeAt(i % 13) + i * 7; const w = 1 + (n & 3); bars += R(118 + x, 536, w, 44, C.ink); x += w + 1 + ((n >> 2) & 1) * 2; }
  return svg(520, 660, 'Sample receipt, printed after a person approves: BURN-1, new budget $3.00, spent $2.37, remaining $0.63, increase +$1.00.',
    R(48, 34, 424, 140, '#08090B', 28) + R(48, 24, 424, 138, '#2B2F39', 28) + T(78, 58, 'Burnrate+', { size: 16, w: 650 }) + `<circle cx="440" cy="53" r="6" fill="${C.go}"/>`
    + R(66, 74, 388, 58, '#0B0C0F', 14) + T(86, 110, 'Approved', { mono: true, size: 18, w: 600, fill: C.cab }) + T(434, 112, '+$1.00', { mono: true, size: 28, w: 600, fill: C.cab, end: true }) + R(78, 143, 364, 9, '#050608', 4)
    + `<path d="${teeth}" fill="#FFFFFF"/>` + R(92, 148, 336, 12, '#0B0C0F', 0, 'opacity=".22"')
    + T(260, 202, 'Increase approved', { mono: true, size: 20, w: 700, fill: C.ink, mid: true }) + T(260, 228, 'Sample receipt', { mono: true, size: 15, fill: C.mutedL, mid: true })
    + `<path d="M118 248H402M118 408H402" stroke="#A4A69F" stroke-width="2" stroke-dasharray="6 5"/>`
    + row(280, 'Issue', 'BURN-1') + row(307, 'Asked by', 'sample-agent') + row(334, 'New budget', '$3.00') + row(361, 'Spent', '$2.37') + row(388, 'Remaining', '$0.63')
    + T(118, 440, 'Increase', { mono: true, size: 22, w: 700, fill: C.ink }) + T(402, 440, '+$1.00', { mono: true, size: 22, w: 700, fill: C.ink, end: true })
    + `<g transform="rotate(-7 260 490)">${R(180, 464, 160, 48, 'none', 8, `stroke="${C.goL}" stroke-width="4"`)}${T(260, 497, 'Approved', { size: 25, w: 700, fill: C.goL, mid: true, wide: true })}</g>${bars}`, C.cab);
})();

const banner = svg(1280, 400, 'Burnrate+: put the agent on a meter. At the limit, it stops.',
  mark(64, 56, 46, C.ink, C.cab) + T(124, 90, 'Burnrate+', { size: 28, w: 700, fill: C.ink, wide: true })
  + T(62, 186, 'Put the agent on a meter.', { size: 48, w: 700, fill: C.ink, wide: true }) + T(62, 240, 'At the limit, it stops.', { size: 48, w: 700, fill: C.ink, wide: true })
  + T(64, 298, 'AI budgets for Jira issues. Real spend lands on the ticket, a hook', { size: 19, fill: '#35321F' }) + T(64, 325, 'stops the next tool call, and only a person approves more.', { size: 19, fill: '#35321F' })
  + R(734, 66, 486, 280, '#08090B', 26) + R(734, 54, 486, 280, C.ink, 26)
  + T(766, 102, 'BURN-1, sample', { mono: true, size: 17, w: 600 }) + T(1188, 102, 'Over budget', { size: 17, w: 650, fill: C.stop, end: true })
  + T(762, 186, '$2.37', { size: 78, w: 700, fill: C.stop, wide: true }) + T(1188, 184, 'of $2.00 budget', { size: 18, fill: C.muted, end: true })
  + meter(766, 222, 422, 62, { spent: 1.185, pitch: 10, tick: 5, post: C.stop }) + T(766 + 422 * LIMIT, 318, 'Limit $2.00', { mono: true, size: 14, w: 600, mid: true }), C.cab);

const proof = (() => {
  const rows = [['Real agents stopped', 'two denied at the limit, one at the 80% note, cost exact'], ['Under-reported cost', '$0.01 said, $4.50 billed: Jira answered 400'], ['rovo:mcp over OAuth', 'read, reserve, one refused reserve, ask, release'], ['Production', 'Done refused: over budget, no receipt (sample)']];
  return svg(1200, 340, 'Ran live on Forge, 21 to 23 December 2026. Development install: three real Claude Code sessions, two denied at the limit and one stopped at the 80 percent note, an agent’s $0.01 against a signed bill of $4.50 refused by Jira with scripted amounts, rovo:mcp calls over OAuth. Production install: Done refused over budget and without a receipt, sample data. 429 of 429 local tests pass.',
    T(48, 66, 'Ran live on Forge, 21 to 23 December 2026', { size: 24, w: 700, wide: true })
    + T(48, 308, 'First three rows: development install, people and row two’s amounts scripted. Last row: production install.', { size: 16, fill: C.muted })
    + rows.map(([a, b], i) => `<circle cx="58" cy="${111 + i * 46}" r="7" fill="${C.go}"/>` + T(82, 117 + i * 46, a, { size: 20, w: 650 }) + T(330, 117 + i * 46, b, { size: 18, fill: C.muted })).join('')
    + R(864, 60, 288, 226, C.lo, 22) + R(864, 52, 288, 226, C.cab, 22) + T(1008, 176, '429/429', { size: 56, w: 700, fill: C.ink, mid: true, wide: true }) + T(1008, 216, 'tests pass on your machine', { size: 17, w: 600, fill: '#35321F', mid: true }) + T(1008, 243, 'npm test', { mono: true, size: 16, w: 600, fill: C.ink, mid: true }));
})();

const logo = svg(32, 32, 'Burnrate+ mark', mark(0, 0, 32), null);
for (const [name, body] of Object.entries({ logo, 'meter-anatomy': anatomy, flow, architecture, receipt })) fs.writeFileSync(at('docs/design', `${name}.svg`), body);

const swatch = (hex, name, job, dark) => `<li style="background:${hex};color:${dark ? '#F4F4F0' : '#14161B'}"><b>${name}</b><span>${job}</span><code>${hex}</code></li>`;
fs.writeFileSync(at('static/identity/index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Burnrate+ identity: the Meter</title>
<!-- Generated by scripts/identity.mjs. Edit that file, not this one. -->
<style>
@font-face { font-family: "Archivo"; src: url("../shared/fonts/archivo.woff2") format("woff2"); font-weight: 400 800; font-stretch: 100% 118%; }
@font-face { font-family: "Spline Sans Mono"; src: url("../shared/fonts/spline-mono.woff2") format("woff2"); font-weight: 400 700; }
* { box-sizing: border-box; } body { margin: 0; background: #EFEFEA; color: #14161B; font: 400 17px/1.55 Archivo, Arial, sans-serif; }
main, .in { width: 100%; max-width: 1240px; margin: 0 auto; padding-inline: clamp(20px, 4vw, 48px); } h1, h2, p, ul { margin: 0; padding: 0; }
header { background: #FFCB1F; padding-block: 72px; } h1 { max-width: 14ch; margin-top: 40px; font: 700 clamp(42px, 6vw, 84px)/.98 Archivo, Arial, sans-serif; font-stretch: 114%; letter-spacing: -.045em; }
h2 { font: 700 clamp(28px, 3.4vw, 44px)/1.05 Archivo, Arial, sans-serif; font-stretch: 114%; letter-spacing: -.035em; } header p, section > p { max-width: 62ch; margin-top: 18px; } section > p { color: #555860; }
section { padding-block: 84px 0; } section:last-child { padding-bottom: 96px; } .fig { margin-top: 36px; overflow-x: auto; } .fig svg { display: block; width: 100%; min-width: 720px; height: auto; } .fig.small svg { min-width: 0; max-width: 460px; }
.sw { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; margin-top: 36px; list-style: none; } .sw li { display: grid; gap: 4px; align-content: end; min-height: 170px; padding: 18px; border-radius: 16px; } .sw code { font: 500 14px "Spline Sans Mono", monospace; }
</style></head><body>
<header><div class="in">${mark(0, 0, 64, C.ink, C.cab).replace(/^/, '<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">')}</svg><h1>The meter runs. A person decides.</h1><p>Every ticket runs on a meter, the way a cab does. Ticks light up as money is spent, a post marks the limit, and a printer prints only after a person approves.</p></div></header>
<main>
<section><h2>The meter</h2><p>The same component draws the issue panel, the dashboard, the landing page and these files.</p><div class="fig">${anatomy}</div></section>
<section><h2>Five steps</h2><p>The agent can do the second one. A person does the first and the last.</p><div class="fig">${flow}</div></section>
<section><h2>Where it runs</h2><p>Everything on the Forge side is one app. The hook and telemetry settings live with Claude Code.</p><div class="fig">${architecture}</div></section>
<section><h2>The receipt</h2><p>It shows the values the backend returned for the approval. This one is the sample scenario.</p><div class="fig small">${receipt}</div></section>
<section><h2>Colour has a job</h2><p>Nothing is coloured for decoration. Shape or words always say the same thing as the colour.</p><ul class="sw">${swatch(C.cab, 'Cab yellow', 'Money running, and the one action to take')}${swatch(C.ink, 'Ink', 'The device', true)}${swatch(C.ground, 'Ground', 'The desk it stands on')}${swatch(C.stopL, 'Red', 'Stopped', true)}${swatch(C.goL, 'Green', 'Open', true)}${swatch('#1D5BCB', 'Blue', 'Held, not spent', true)}</ul></section>
</main></body></html>
`);

const PW_DIR = process.env.PW_DIR || '/var/tmp/pw';
if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(PW_DIR, 'browsers');
const { chromium } = createRequire(path.join(PW_DIR, 'noop.js'))('playwright-core');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined, args: ['--disable-dev-shm-usage', '--no-sandbox'] });
try {
  const page = await (await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1300, height: 900 } })).newPage();
  await page.goto(pathToFileURL(at('static/identity/index.html')).href, { waitUntil: 'networkidle' });
  for (const [body, w, outs] of [
    [banner, 1280, ['docs/readme/banner.png']], [proof, 1200, ['docs/readme/proof.png']],
    [anatomy, 1200, ['docs/readme/meter-anatomy.png', 'docs/screens/identity-meter-anatomy.png']], [flow, 1240, ['docs/readme/flow.png', 'docs/screens/identity-flow.png']],
    [architecture, 1200, ['docs/screens/identity-architecture.png']], [receipt, 520, ['docs/readme/receipt.png', 'docs/screens/identity-receipt.png']],
  ]) {
    await page.evaluate(([html, width]) => { document.body.innerHTML = `<div id="f" style="width:${width}px">${html}</div>`; document.body.style.background = 'transparent'; document.querySelector('#f svg').style.display = 'block'; }, [body, w]);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const png = await page.locator('#f').screenshot({ omitBackground: true });
    for (const o of outs) { fs.writeFileSync(at(o), png); console.log(o, `${Math.round(png.length / 1024)} KB`); }
  }
} finally { await browser.close(); }
