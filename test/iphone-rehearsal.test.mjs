import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { guide, safari, steps } from '../scripts/iphone-rehearsal.mjs';
import { clubManifest, clubPwaHead } from '../src/club-pwa.mjs';
import { shareMetadata } from '../src/share-metadata.mjs';

test('guided report keeps contexts separate and never repeats arbitrary input', async () => {
  const answers = ['p', 'p', 'private note', 'b', 'f', 'q'];
  const rows = [];
  await guide(async () => answers.shift(), (...row) => rows.push(row));
  assert.deepEqual(rows, [
    ['1 Install', 'Home Screen', 'pass'], ['2 Guest · A private', 'Safari', 'pass'],
    ['2 Guest · A private', 'Home Screen', 'blocked'], ['2 Guest · B unlisted', 'Safari', 'fail'],
  ]);
  const full = [];
  await guide(async () => 'p', (...row) => full.push(row));
  assert.deepEqual(full.filter(([name]) => name.startsWith('3 Invitation')).map(([name, context]) => [name, context]), [
    ['3 Invitation · A private', 'Safari'], ['3 Invitation · A private', 'Home Screen'],
    ['3 Invitation · B unlisted', 'Safari'], ['3 Invitation · B unlisted', 'Home Screen'],
  ]);
  assert.equal(full.length, steps.flatMap(([, contexts]) => contexts).length);
  assert.ok(full.findIndex(([name]) => name.startsWith('9')) > full.findLastIndex(([name]) => name.startsWith('8')));
});

function driver({ extra = false, wrong = false, brokenManifest = false, missing = '', platformName = 'iOS' } = {}) {
  const calls = [];
  let url;
  async function command(method, path, body) {
    calls.push([method, path]);
    if (path === '/session') {
      assert.deepEqual(body.capabilities.alwaysMatch, {
        browserName: 'Safari', platformName: 'ios', 'safari:deviceType': 'iPhone', 'safari:useSimulator': false,
      });
      return { sessionId: 'fixture', capabilities: { platformName } };
    }
    if (method === 'DELETE') return;
    if (path.endsWith('/url')) {
      url = body.url;
      assert.ok(!new URL(url).search);
      return;
    }
    // Exercise the actual WebDriver scripts against synthetic page metadata.
    assert.deepEqual(body.args, [url]);
    const html = path.endsWith('/async') ? clubPwaHead() :
      shareMetadata({ canonical: wrong ? url.replace('episode-2', 'episode-1') : url,
        title: 'Episode', description: 'Example' }) + '<h1>Episode</h1>';
    const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
    const win = dom.window;
    win.fetch = async resource => ({
      ok: !missing || !resource.endsWith(missing),
      headers: { get: () => 'image/png' },
      json: async () => brokenManifest ? null : clubManifest,
    });
    win.navigator.serviceWorker = { ready: Promise.resolve({ active: { scriptURL: url + 'tvclub-worker.js' } }) };
    const assets = ['offline.html', 'offline.css', 'pwa.js'].map(file => ({ url: url + 'tvclub/v1/' + file }));
    if (extra) assets.push({ url: url + 'clubs' });
    win.caches = { keys: async () => ['fixture'], open: async () => ({ keys: async () => assets }) };
    try {
      const script = win.Function(body.script);
      return path.endsWith('/async') ? await new Promise(resolve => script(url, resolve)) : script(url);
    } finally { win.close(); }
  }
  return { calls, command };
}

test('Safari checks manifest, offline allowlist and independent episode destinations', async () => {
  const good = driver();
  assert.deepEqual(Array.from(await safari(good.command)), [true, true, true, true]);
  assert.deepEqual(good.calls.at(-1), ['DELETE', '/session/fixture']);
  const bad = driver({ extra: true, wrong: true });
  assert.deepEqual(Array.from(await safari(bad.command)), [true, false, true, false]);
});

test('a desktop session is closed without navigation', async () => {
  const desktop = driver({ platformName: 'macOS' });
  await assert.rejects(safari(desktop.command), /platform/);
  assert.deepEqual(desktop.calls, [['POST', '/session'], ['DELETE', '/session/fixture']]);
});

test('a broken manifest and a later navigation error preserve independent results', async () => {
  const { command, calls } = driver({ brokenManifest: true });
  const results = [];
  await assert.rejects(safari(async (method, path, body) => {
    if (body?.url?.endsWith('/episode-2')) throw new Error('navigation failed');
    return command(method, path, body);
  }, results), /navigation failed/);
  assert.deepEqual(results, [false, true, true]);
  assert.deepEqual(calls.at(-1), ['DELETE', '/session/fixture']);
});

test('HTTP errors for installation resources fail only the metadata check', async () => {
  for (const missing of ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']) {
    assert.deepEqual(await safari(driver({ missing }).command), [false, true, true, true], missing);
  }
});
