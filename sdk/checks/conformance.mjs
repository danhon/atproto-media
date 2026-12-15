// Use the same public fixture inputs as the independent Python runner.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { createEpisodeServer } from '../../src/server.mjs';
import { openStore } from '../../src/store.mjs';
import { createCatalogReader, createAppViewProvider, parseSubjectUri } from 'atproto-media-reader';
import { episode } from 'atproto-media-reader/lexicons';

const fixtures = JSON.parse(execFileSync('python3', ['-B', '-c',
  'import json, runpy; print(json.dumps(runpy.run_path("../public/docs/conformance/run.py")["EPISODES"]))']));
const origin = 'https://media.example';
const catalogDid = 'did:web:publisher.example';

test('AppView supports every anonymous episode fixture as unverified display data', async t => {
  const store = openStore(':memory:');
  const app = createEpisodeServer({ origin, store, catalogDid });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(async () => {
    await new Promise(resolve => app.close(resolve));
    store.close();
  });
  const episodeIds = {};
  for (const [id, key] of fixtures) episodeIds['at://' + catalogDid + '/' + episode.$nsid + '/' + key] = id;
  const provider = createAppViewProvider({
    origin, catalogDid, episodeIds,
    fetch: (input, init) => {
      const url = new URL(input);
      assert.equal(url.origin, origin);
      assert.equal(init.credentials, 'omit');
      assert.equal(init.method, 'GET');
      return fetch('http://127.0.0.1:' + app.address().port + url.pathname + url.search, init);
    },
  });
  const reader = createCatalogReader({ provider, episodeOrigins: [origin] });
  for (const alias of ['/series/widows-bay/seasons/1/episodes/2', '/catalog/show/widows-bay/season/1/episode/2']) {
    const result = await reader.resolveUrl(origin + alias);
    assert.equal(result.status, 'candidate', alias);
    assert.equal(result.value.episode.id, 'widows-bay-s01e02');
  }
  for (const [id, key, , title, , , sources] of fixtures) {
    const { ref } = parseSubjectUri('at://' + catalogDid + '/' + episode.$nsid + '/' + key);
    const result = await reader.getSubject(ref);
    assert.equal(result.status, 'candidate', id);
    assert.equal(result.value.title, title);
    const canonical = await reader.resolveUrl(result.value.canonicalUrl);
    assert.equal(canonical.status, 'candidate', result.value.canonicalUrl);
    assert.equal(canonical.value.episode.uri, ref.uri);
    for (const [, , input] of [...sources, ['episode-page', id, origin + '/episodes/' + id]]) {
      const resolution = await reader.resolveUrl(input);
      assert.equal(resolution.status, 'candidate', id);
      assert.equal(resolution.value.episode.uri, ref.uri);
    }
  }
});
