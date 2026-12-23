// Builds the pages and files that sit next to the landing page, from the same Markdown and code the repo holds, so a visitor
// never needs the repository to read the judge guide, the proof, the privacy notes, or to get the hook.
//
// Usage: node scripts/pages.mjs      (writes into static/landing; the output is not committed. Run it before a deploy.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'static/landing';
const E = 'docs/evidence';
export const PAGES = {
  'privacy.html': { title: 'Privacy', from: ['PRIVACY.md'] },
  'support.html': { title: 'Support', from: ['SUPPORT.md'] },
};
// Shown inside the app, under Proof & Judges. The old addresses, judges.html and proof.html, forward there (static/landing/vercel.json).
export const IN_APP = {
  'judges.html': { title: 'Judge guide', from: ['JUDGES.md'] },
  'proof.html': { title: 'Proof', from: [`${E}/FOUNDATION-LIVE.md`, `${E}/PRODUCTION-DEPLOY.md`, `${E}/PROVIDER-LIVE.md`, `${E}/V4.1-LIVE.md`, `${E}/V4-LIVE.md`, `${E}/ROVO-OAUTH-LIVE.md`, `${E}/GATE-SESSION.md`, `${E}/BILLING-SESSION.md`, `${E}/CODING-SESSION.md`, `${E}/SETUP-SESSION.md`, `${E}/JUDGE-RUN.md`] },
};
export const DOCS = Object.values(IN_APP).flatMap((p) => p.from);
export const SITE = 'https://burnrate-plus.vercel.app/';
export const FILES = {
  'burnrate-hook.mjs': 'hooks/burnrate-hook.mjs', 'burnrate-gate.mjs': 'hooks/burnrate-gate.mjs', 'burnrate-setup.mjs': 'hooks/burnrate-setup.mjs', 'provider-receipt.mjs': 'connectors/provider-receipt.mjs',
  'foundation-live.json': `${E}/foundation-live.json`, 'provider-live.json': `${E}/provider-live.json`, 'v4-live.json': `${E}/v4-live.json`, 'gate-session.json': `${E}/gate-session.json`, 'coding-session.json': `${E}/coding-session.json`, 'billing-session.json': `${E}/billing-session.json`,
};

const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const slug = (s) => s.toLowerCase().replace(/[^\w\- ]/g, '').trim().replaceAll(' ', '-');
const idOf = (file) => slug(path.basename(file, '.md'));

// A link to a document that is a page here goes to that page. A link to anything else in the repo becomes plain text.
export function target(href, from) {
  if (/^https?:/.test(href)) return href;
  const [file, hash] = href.split('#');
  if (!file) return `#${hash}`;
  const full = path.posix.normalize(path.posix.join(path.posix.dirname(from), file));
  if (full === `${E}/README.md` || full === E) return 'proof.html';
  for (const [name, source] of Object.entries(FILES)) if (source === full) return name;
  for (const [page, { from: docs }] of Object.entries({ ...PAGES, ...IN_APP })) if (docs.includes(full)) return docs.length > 1 ? `${page}#${idOf(full)}` : page + (hash ? `#${hash}` : '');
  return null;
}

function inline(text, from) {
  const code = [];
  return esc(text.replace(/`([^`]+)`/g, (_, c) => `\u0001${code.push(c) - 1}\u0001`))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => { const to = target(href.replaceAll('&amp;', '&'), from); return to ? `<a href="${esc(to)}">${label}</a>` : label; })
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replaceAll('&lt;br&gt;', '<br>')
    .replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${esc(code[i])}</code>`);
}

// The Markdown these documents use: headings, paragraphs, lists, tables, quotes and fenced code. Nothing else.
export function render(md, from, { nested = false } = {}) {
  const out = [];
  const lines = md.split('\n');
  const isTable = (i) => /^\|/.test(lines[i] || '') && /^\|[\s:|-]+\|$/.test(lines[i + 1] || '');
  const plain = (l) => l.trim() && !/^(#{1,4} |\||```|> ?|- |\d+\. )/.test(l);
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    let m;
    if (!l.trim()) i += 1;
    else if ((m = /^(#{1,4}) (.+)$/.exec(l))) {
      const level = Math.min(4, m[1].length + (nested ? 1 : 0));
      const id = nested && m[1].length === 1 ? idOf(from) : slug(m[2]);
      out.push(`<h${level} id="${id}">${inline(m[2], from)}</h${level}>`);
      i += 1;
    } else if (l.startsWith('```')) {
      const end = lines.indexOf('```', i + 1);
      out.push(`<pre tabindex="0">${esc(lines.slice(i + 1, end).join('\n'))}</pre>`);
      i = end + 1;
    } else if (isTable(i)) {
      const cells = (row) => row.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim(), from));
      const head = cells(l);
      const rows = [];
      for (i += 2; /^\|/.test(lines[i] || ''); i += 1) rows.push(cells(lines[i]));
      const th = head.some(Boolean) ? `<thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead>` : '';
      out.push(`<div class="scroll" tabindex="0"><table>${th}<tbody>${rows.map((r) => `<tr>${r.map((c, k) => `<td${head[k] ? ` data-h="${head[k].replace(/<[^>]+>/g, '')}"` : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (/^(- |\d+\. )/.test(l)) {
      const tag = l.startsWith('- ') ? 'ul' : 'ol';
      const items = [];
      for (; /^(- |\d+\. |\s+\S)/.test(lines[i] || ''); i += 1) {
        if (/^\s/.test(lines[i])) items[items.length - 1] += ` ${lines[i].trim()}`;
        else items.push(lines[i].replace(/^(- |\d+\. )/, ''));
      }
      out.push(`<${tag}>${items.map((x) => `<li>${inline(x, from)}</li>`).join('')}</${tag}>`);
    } else if (l.startsWith('>')) {
      const q = [];
      for (; (lines[i] || '').startsWith('>'); i += 1) q.push(lines[i].replace(/^> ?/, ''));
      out.push(`<blockquote>${inline(q.join(' '), from)}</blockquote>`);
    } else {
      const p = [];
      for (; plain(lines[i] || ''); i += 1) p.push(lines[i].trim());
      if (!p.length) throw new Error(`${from}:${i + 1}: this Markdown is not supported here: ${l}`);
      out.push(`<p>${inline(p.join(' '), from)}</p>`);
    }
  }
  return out.join('\n');
}

const CSS = `@font-face{font-family:Archivo;src:url(assets/archivo.woff2) format("woff2");font-weight:400 800;font-stretch:100% 118%;font-display:swap}
@font-face{font-family:"Spline Sans Mono";src:url(assets/spline-mono.woff2) format("woff2");font-weight:400 700;font-display:swap}
*{box-sizing:border-box}html{background:#F4F5F7;scroll-padding-top:24px;-webkit-text-size-adjust:100%}
body{margin:0;color:#14161B;font:400 17px/1.6 Archivo,"Helvetica Neue",Arial,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
header{background:#FFCB1F;border-bottom:10px solid #14161B}
header div{max-width:980px;margin:auto;padding:18px 20px;display:flex;flex-wrap:wrap;gap:6px 22px;align-items:center}
header a{min-height:44px;display:inline-flex;align-items:center;color:inherit;font-weight:600;text-decoration:none}header a:hover{text-decoration:underline}
header .brand{margin-right:auto;font-size:20px;font-weight:700;font-stretch:114%;letter-spacing:-.02em}header [aria-current]{text-decoration:underline;text-underline-offset:6px;text-decoration-thickness:3px}
main{max-width:980px;margin:auto;padding:40px 20px 96px}
h1,h2,h3,h4{font-weight:700;font-stretch:114%;letter-spacing:-.03em;line-height:1.12;text-wrap:balance}
h1{margin:0 0 20px;font-size:clamp(36px,6vw,60px)}h2{margin:64px 0 16px;font-size:clamp(26px,3.4vw,36px)}h3{margin:40px 0 12px;font-size:22px}h4{margin:28px 0 8px;font-size:18px}
p,ul,ol,pre,blockquote,.scroll{margin:0 0 18px}p,li{max-width:74ch;overflow-wrap:break-word}li{margin-bottom:8px}ul,ol{padding-left:24px}b{font-weight:650}
a{color:#1549A8;text-underline-offset:3px}:focus-visible{outline:3px solid #1D5BCB;outline-offset:3px;border-radius:4px}
code{font:500 .88em/1.4 "Spline Sans Mono",ui-monospace,Menlo,monospace;overflow-wrap:anywhere;background:#E6EAEF;border-radius:5px;padding:1px 5px}
pre{padding:18px;border-radius:12px;background:#14161B;color:#F4F5F7;font:500 14px/1.7 "Spline Sans Mono",ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
blockquote{padding:14px 18px;border-radius:12px;background:#FFF3D1}
.scroll{overflow-x:auto;border:1px solid #DFE3E8;border-radius:12px;background:#fff}table{width:100%;border-collapse:collapse;font-size:16px;line-height:1.5}
th,td{padding:12px 16px;text-align:left;vertical-align:top;border-top:1px solid #DFE3E8}thead th{border-top:0;font-weight:650;background:#F8FAFC}td:first-child{min-width:150px}
@media(max-width:640px){thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}tr{display:block;padding:10px 0;border-top:1px solid #DFE3E8}tbody tr:first-child{border-top:0}td{display:block;padding:4px 16px;border:0}
td:empty{display:none}td[data-h]::before{content:attr(data-h);display:block;font-size:14px;color:#555860}}
`;

export function page(name, read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')) {
  const { title, from } = PAGES[name];
  const nav = Object.entries({ ...IN_APP, ...PAGES }).map(([f, p]) => `<a href="${f}"${f === name ? ' aria-current="page"' : ''}>${p.title}</a>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#FFCB1F">
<title>${title} · Burnrate+</title>
<style>${CSS}</style></head>
<body><header><div><a class="brand" href="./">Burnrate+</a>${nav}</div></header>
<main>
${from.map((f) => render(read(f), f)).join('\n')}
</main></body></html>
`;
}

// The same documents for the app. A link to another document opens it there; a link to a file or a page goes to the site.
export function documents(read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')) {
  const app = (html) => html
    .replace(/href="proof\.html#([^"]+)"/g, 'href="#/app/proof/$1"').replace(/href="proof\.html"/g, 'href="#/app/proof"')
    .replace(/href="judges\.html(?:#[^"]*)?"/g, 'href="#/app/proof/judges"')
    .replace(/href="#(?!\/)([^"]+)"/g, 'href="#/app/proof" data-to="$1"')
    .replace(/href="([\w-]+\.(?:html|mjs|json)(?:#[^"]*)?)"/g, `href="${SITE}$1"`);
  return DOCS.map((f) => ({ id: f === 'JUDGES.md' ? 'guide' : idOf(f), title: inline(/^# (.+)$/m.exec(read(f))[1], f), html: app(render(read(f).replace(/^# .+\n/m, ''), f)) }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const name of Object.keys(PAGES)) fs.writeFileSync(path.join(ROOT, OUT, name), page(name));
  for (const [name, from] of Object.entries(FILES)) fs.copyFileSync(path.join(ROOT, from), path.join(ROOT, OUT, name));
  // The app the landing page opens at #/app.
  const dash = path.join(ROOT, OUT, 'dash');
  const built = path.join(ROOT, 'static/mirror/dist');
  if (!fs.existsSync(path.join(built, 'app.js'))) throw new Error('Build the app first: npm --prefix static run build:web');
  fs.rmSync(dash, { recursive: true, force: true });
  fs.cpSync(built, dash, { recursive: true });
  console.log(`wrote ${[...Object.keys(PAGES), ...Object.keys(FILES), 'dash/'].join(', ')} to ${OUT}`);
}
