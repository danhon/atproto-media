import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createEpisodeServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';

const runFile = promisify(execFile);
const runner = fileURLToPath(new URL('../public/docs/conformance/run.py', import.meta.url));
const hasPython = spawnSync('python3', ['--version']).status === 0;
const testDid = 'did:plc:abcdefghijklmnopqrstuvwx';
const ambiguousUrl = 'https://www.imdb.com/title/tt99999999/';

async function fixture(t, { docsOnly, catalogDid, withAmbiguity = false } = {}) {
  const requests = [];
  const store = docsOnly ? null : openStore(':memory:');
  let app;
  const server = createServer((req, res) => {
    requests.push({ method: req.method, cookie: req.headers.cookie, authorization: req.headers.authorization });
    const url = new URL(req.url, 'http://127.0.0.1');
    if (withAmbiguity && url.pathname === '/api/resolve' && url.searchParams.get('url') === ambiguousUrl) {
      res.writeHead(409, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end('{"status":"ambiguous"}');
      return;
    }
    app.emit('request', req, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store?.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  app = createEpisodeServer({ origin, store, docsOnly, catalogDid });
  return { origin, requests };
}

async function run(origin, ...args) {
  return runFile('python3', [runner, '--base-url', origin, '--json', ...args], { timeout: 15_000 });
}

test('public conformance runner checks the supported deployment profiles with anonymous reads', { skip: !hasPython }, async t => {
  for (const [name, options, args] of [
    ['docs', { docsOnly: true }, ['--profile', 'docs']],
    ['app demo', {}, ['--profile', 'app', '--catalog', 'demo']],
    ['app live catalog', { catalogDid: testDid, withAmbiguity: true },
      ['--profile', 'app', '--catalog', 'live', '--ambiguous-url', ambiguousUrl]],
  ]) {
    await t.test(name, async t => {
      const { origin, requests } = await fixture(t, options);
      const { stdout } = await run(origin, ...args);
      const result = JSON.parse(stdout);
      assert.ok(result.passed > 0);
      assert.equal(result.failed, 0);
      if (options.withAmbiguity) assert.ok(result.checks.some(check => check.name === 'ambiguous fixture returns 409'));
      assert.ok(requests.some(request => request.method === 'HEAD'));
      assert.ok(requests.every(({ method, cookie, authorization }) => (
        ['GET', 'HEAD'].includes(method) && cookie === undefined && authorization === undefined
      )));
    });
  }
});

test('public conformance runner reports a version mismatch with exit code 1 and invalid arguments with exit code 2', { skip: !hasPython }, async t => {
  const { origin } = await fixture(t, { docsOnly: true });
  await assert.rejects(run(origin, '--profile', 'docs', '--expect-version', '99.0.0'), error => {
    assert.equal(error.code, 1);
    const result = JSON.parse(error.stdout);
    assert.equal(result.failed, 1);
    assert.match(result.checks.find(check => check.status === 'fail').message, /99\.0\.0/);
    return true;
  });
  await assert.rejects(run(origin, '--profile', 'docs', '--catalog', 'demo'), { code: 2 });
});
