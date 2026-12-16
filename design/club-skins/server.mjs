import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { href, modes, parseInput, scenarios, skins, states, views } from './contract.mjs';
import { renderPage } from './render.mjs';

export const designs = {
  standard: ['Standard', 'Reading view'],
  dialup: ['Night Shift', '1993 · Bulletin board'],
  cutup: ['Dead Channel', '1995 · Photocopied zine'],
  orbit: ['Orbital 9', '1996 · Web ring'],
  desk: ['ClubWare', '1998 · Desktop'],
  liquid: ['Phase 01', '2001 · Music player'],
  block: ['Portside', '2003 · Pixel city'],
  iris: ['Glass Garden', '2004 · Fan shrine'],
};

function select(label, key, values) {
  return `<label>${label}<select name="${key}">${values.map(value =>
    `<option value="${value}">${key === 'skin' ? designs[value][0] : value}</option>`
  ).join('')}</select></label>`;
}

function gallery() {
  const cards = skins.map(skin => {
    const [name, description] = designs[skin];
    const art = skin === 'standard'
      ? '<span class="type" aria-hidden="true">Aa</span>'
      : `<img src="/assets/${skin}.svg" alt="" width="660" height="360">`;
    return `<article><a href="${href({ skin })}">${art}<h2>${name}</h2></a>
      <p>${description}</p><a href="${href({ skin, view: 'reply' })}">Open reply ↗</a></article>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Neuromancer · TV Club skin studies</title>
    <link rel="stylesheet" href="/gallery.css"></head><body>
    <header><b>TV Club</b> Neuromancer <a href="#controls">Choose a view ↓</a></header>
    <main><h1>One club, <em>eight looks</em></h1>
    <p>Compare seven fansites and the standard reading view. All accounts and posts are fictional.</p>
    <section class="grid" aria-label="Designs">${cards}</section>
    <section id="controls"><h2>Try a different visit</h2>
    <p>Preview and published pages share a renderer. The access states and failures are simulations.</p>
    <form action="/visit" method="get">
      ${select('Design', 'skin', skins)}${select('View', 'view', views)}
      ${select('Access', 'state', states)}${select('Mode', 'mode', modes)}
      ${select('Scenario', 'scenario', scenarios)}
      <button>Open view ↗</button>
    </form></section>
    <section><h2>Two clubs called Friday Night</h2>
    <p>Compare the same cover, welcome message and posts in two layouts. Can you recognize each club from its reply page?</p>
    <p><a href="${href({ skin: 'dialup', pair: 'a', view: 'reply' })}">Rae’s club ↗</a>
    &nbsp; <a href="${href({ skin: 'iris', pair: 'b', view: 'reply' })}">Jo’s club ↗</a></p></section>
    </main></body></html>`;
}

const policy = "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

async function assets() {
  const files = new Map();
  const names = ['gallery.css', 'assets/club.css', 'assets/stars.svg',
    ...skins.map(skin => `assets/${skin}.css`),
    ...skins.filter(skin => skin !== 'standard').map(skin => `assets/${skin}.svg`)];
  for (const file of names) {
    files.set('/' + file, await readFile(new URL(file, import.meta.url)));
  }
  files.set('/assets/invalid.css', 'article { color: }');
  return files;
}

// Adapters prepare their own copy of the bundled assets before serving pages.
// Only local modules can supply a renderer. Requests select fixture inputs.
export async function startFixture({ prepare } = {}) {
  const files = await assets();
  const render = prepare ? await prepare(files) : input => ({ html: renderPage(input) });
  const server = createServer((req, res) => {
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const send = (status, body, type = 'text/plain') => {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' });
      res.end(body);
    };
    if (req.method !== 'GET') return send(405, 'GET only');
    const url = URL.parse(req.url, origin);
    if (!url || url.origin !== origin || req.headers.host !== url.host) return send(400, 'Invalid fixture request');
    if (url.pathname === '/') return send(200, gallery(), 'text/html');
    if (url.pathname === '/assets/missing.css') return send(404, '', 'text/css');
    if (files.has(url.pathname)) {
      return send(200, files.get(url.pathname), url.pathname.endsWith('.svg') ? 'image/svg+xml' : 'text/css');
    }
    if (url.pathname !== '/club' && url.pathname !== '/visit') return send(404, 'Fixture not found');
    const input = parseInput(url.searchParams);
    if (!input) return send(400, 'Unknown fixture selection');
    if (url.pathname === '/visit') {
      res.writeHead(303, { Location: href(input) });
      return res.end();
    }
    const page = render(input, origin, url);
    if (page.policy) res.setHeader('Content-Security-Policy', page.policy);
    let html = page.html;
    if (['missing', 'invalid'].includes(input.scenario)) {
      html = html.replace('</head>', `<link rel="stylesheet" href="/assets/${input.scenario}.css"></head>`);
    }
    send(200, html, 'text/html');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { origin, close: () => new Promise(resolve => server.close(resolve)) };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin, close } = await startFixture();
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  console.log(`TV Club skin studies  ${origin}/\nFictional accounts only. Ctrl+C stops the server.`);
}
