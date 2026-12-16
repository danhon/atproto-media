import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { href, parseInput, skins, views } from '../design/club-skins/contract.mjs';
import { renderPage } from '../design/club-skins/render.mjs';
import { startFixture } from '../design/club-skins/server.mjs';

const defaults = parseInput(new URLSearchParams());
const page = options => new JSDOM(renderPage({ ...defaults, ...options })).window.document;
const hooks = {
  home: ['figure img[alt]', 'figcaption', '.letter', '.signed', '#schedule', '#episode', '.badges'],
  schedule: ['#schedule'],
  episode: ['#episode'],
  threads: ['#threads'],
  discussion: ['#thread', 'article .author'],
  reply: ['#thread', 'article#message-2 .author'],
  member: ['#member', '.author'],
};

test('every design shares the standard structure and styling hooks on each member view', () => {
  assert.deepEqual(views, Object.keys(hooks));
  for (const view of views) {
    let structure;
    for (const skin of skins) {
      const doc = page({ skin, view });
      const club = doc.querySelector('[data-club]');
      for (const hook of ['header h1', '.stamp', 'nav.menu', 'footer', ...hooks[view]]) {
        assert.ok(club.querySelector(hook), `${skin} ${view} needs ${hook}`);
      }
      assert.equal(club.querySelector('[data-control]'), null);
      assert.equal(doc.querySelector('script, style, [style]'), null);
      assert.equal(doc.querySelector('.menu [aria-current]').getAttribute('href'), href({ skin, view }));
      const tree = [...club.querySelectorAll('*')].map(el => [el.localName, el.id, el.className]);
      structure ??= tree;
      assert.deepEqual(tree, structure, `${skin} diverges from standard ${view}`);
      doc.defaultView.close();
    }
  }
});

test('Friday Night clubs keep the same content, cover and exact reply across a styling change', () => {
  for (const view of views) {
    const a = page({ skin: 'dialup', pair: 'a', view });
    const b = page({ skin: 'iris', pair: 'b', view });
    const standard = page({ skin: 'iris', pair: 'b', standard: true, view });
    assert.notEqual(a.querySelector('[data-control=identity]').textContent, b.querySelector('[data-control=identity]').textContent);
    for (const other of [b, standard]) {
      assert.equal(a.querySelector('[data-club]').textContent, other.querySelector('[data-club]').textContent);
      assert.equal(a.querySelector('figure img')?.src, other.querySelector('figure img')?.src);
    }
    assert.equal(standard.body.dataset.skin, 'standard');
    for (const doc of [a, b, standard]) doc.defaultView.close();
  }
});

test('renderer policies and prepared assets are confined to their own fixture', async t => {
  const custom = await startFixture({
    prepare(files) {
      files.set('/assets/iris.css', 'main { color: teal }');
      return (input, origin, url) => ({
        html: [input.skin, input.view, origin === url.origin, url.searchParams.has('compose')].join(' '),
        policy: "default-src 'none'",
      });
    },
  });
  t.after(custom.close);
  const reference = await startFixture();
  t.after(reference.close);
  const page = await fetch(custom.origin + '/club?skin=iris&view=reply&compose=1');
  assert.equal(await page.text(), 'iris reply true true');
  assert.equal(page.headers.get('content-security-policy'), "default-src 'none'");
  assert.equal((await fetch(custom.origin + '/club?view=unknown')).status, 400);
  const sheet = '/assets/iris.css';
  assert.equal(await (await fetch(custom.origin + sheet)).text(), 'main { color: teal }');
  assert.notEqual(await (await fetch(reference.origin + sheet)).text(), 'main { color: teal }');
  const original = await fetch(reference.origin + '/club?skin=iris');
  assert.match(original.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(await original.text(), /data-skin="iris"/);
});

test('gallery links select known views and the server serves only local, declared resources', async t => {
  const { origin, close } = await startFixture();
  t.after(close);
  const gallery = await fetch(origin);
  const doc = new JSDOM(await gallery.text(), { url: origin }).window.document;
  const designs = [...doc.querySelectorAll('article a:first-child')];
  assert.deepEqual(designs.map(a => parseInput(new URL(a.href).searchParams).skin), skins);
  doc.defaultView.close();
  const jump = await fetch(origin + '/visit?skin=iris&view=reply&state=spoiler', { redirect: 'manual' });
  assert.equal(jump.status, 303);
  assert.equal(jump.headers.get('location'), '/club?skin=iris&view=reply&state=spoiler#message-2');
  const gated = await fetch(origin + jump.headers.get('location'));
  assert.equal(gated.status, 200);
  assert.match(gated.headers.get('content-security-policy'), /default-src 'none'/);
  assert.doesNotMatch(await gated.text(), /The hum changes|That hum in the opening|softserve/);
  for (const state of ['unauthorized', 'revoked']) {
    const denied = await fetch(origin + href({ state, skin: 'iris', view: 'reply' }));
    const html = await denied.text();
    assert.match(html, /Page unavailable/);
    assert.doesNotMatch(html, /Neuromancer|\.svg|iris\.css|@rae|softserve|<article/);
  }
  assert.equal((await fetch(origin + '/club?skin=unknown')).status, 400);
  assert.equal((await fetch(origin + '/club', { method: 'POST' })).status, 405);
  for (const path of ['/server.mjs', '/assets/../render.mjs', '/assets/missing.css', '/package.json']) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
});
