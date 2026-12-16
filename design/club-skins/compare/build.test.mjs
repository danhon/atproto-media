import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { clubSkins } from '../../../src/club-skins.mjs';
import { messages } from '../render.mjs';
import { build } from './build.mjs';

test('static comparison keeps matching posts, real TV Club hooks and isolated local resources', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'skin-review-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const site = join(temp, 'compare');
  await build(site);
  await assert.rejects(build(site), { code: 'EEXIST' });
  const page = async file => new JSDOM(await readFile(join(site, file), 'utf8')).window.document;
  const index = await page('index.html');
  const options = Array.from(index.querySelectorAll('#left option'), option => option.value);
  assert.equal(options.filter(id => id.startsWith('concept-')).length, 7);
  const implementations = options.filter(id => id.startsWith('app-'));
  assert.deepEqual(implementations, Object.keys(clubSkins).map(key => 'app-' + key));
  for (const id of ['app-standard', 'app-dialup', 'app-iris', 'app-orbit']) assert.ok(implementations.includes(id));
  assert.equal(index.querySelectorAll('iframe[sandbox=""]').length, 2);
  for (const id of options) {
    const app = id.startsWith('app-');
    for (const view of ['home', 'home-same', 'thread', 'reply']) {
      const doc = await page(id + '-' + view + '.html');
      assert.equal(doc.querySelector('script, a[href], form[action], button:enabled, textarea:enabled'), null);
      assert.match(doc.querySelector('meta[http-equiv]').content, /form-action 'none'/);
      for (const tag of doc.querySelectorAll('[src], [href]')) {
        assert.match(tag.getAttribute('src') ?? tag.getAttribute('href'), /^(assets\/)?[a-z-]+\.(css|svg)$/);
      }
      if (app) {
        assert.equal(doc.documentElement.dataset.skin, id.slice(4));
        assert.equal(doc.querySelector('[data-control="reset"]').hidden, id === 'app-standard');
        assert.ok(doc.querySelector('link[href="club-skins.css"]'));
        assert.ok(doc.querySelector(view.startsWith('home') ? '[data-club-part=hero]' : '[data-club-part=discussion]'));
      }
      if (view.startsWith('home')) {
        assert.match(doc.body.textContent, /Join us on Friday/);
        if (view === 'home-same') assert.ok(doc.querySelector('img[src="assets/block.svg"]'));
      } else {
        for (const [author, , text] of messages) {
          assert.ok(doc.body.textContent.includes(author));
          assert.ok(doc.body.textContent.includes(text));
        }
        if (view === 'reply') {
          const target = doc.getElementById('message-' + (app ? index.body.dataset.message : '2'));
          assert.ok(target.textContent.includes(messages[1][2]));
          if (app) assert.ok(target.classList.contains('club-thread-post--target'));
        }
      }
      doc.defaultView.close();
    }
  }
});
