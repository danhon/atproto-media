import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createFranchiseNavigation } from '../src/franchise-navigation.mjs';
import { clubEpisodeEvents, eventCollection } from '../src/episode-events.mjs';
import { createEpisodeServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';

const origin = 'https://media.example';
const show = '/shows/neuromancer';
const catalogDid = 'did:plc:' + 'a'.repeat(24);

async function start(t, options) {
  const store = openStore(':memory:');
  const server = createEpisodeServer({ origin, store, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const address = 'http://127.0.0.1:' + server.address().port;
  return path => fetch(address + path, { redirect: 'manual' });
}

test('signed-out readers can browse ten distinct Neuromancer release slots on the media host', async t => {
  const publications = clubEpisodeEvents({ origin, catalogDid });
  let publisherReads = 0;
  const eventDirectory = { current: async () => {
    publisherReads++;
    return { publishers: 1, unavailable: 0, records: publications.map(({ uri, record }) =>
      ({ uri, value: record, pds: 'https://catalog.example' })) };
  } };
  const read = await start(t, { clubOrigin: 'https://tvclub.example', catalogDid, eventDirectory });
  const index = await read('/shows');
  assert.ok((await index.text()).includes(`href="${show}"`));
  const overview = await read(show);
  assert.equal(overview.status, 200);
  const html = await overview.text();
  assert.ok(html.includes(`rel="canonical" href="${origin}${show}"`));
  const dates = ['2027-01-22', '2027-01-22', '2027-01-29', '2027-02-05', '2027-02-12',
    '2027-02-19', '2027-02-26', '2027-03-05', '2027-03-12', '2027-03-19'];
  for (const [index, date] of dates.entries()) {
    const number = index + 1;
    const path = `${show}/episodes/episode-${number}`;
    assert.ok(html.includes(`href="${path}"`));
    const response = await read(path + '?from=calendar');
    assert.equal(response.status, 200, path);
    const episode = await response.text();
    assert.ok(episode.includes(`rel="canonical" href="${origin}${path}"`));
    assert.ok(episode.includes(`property="og:url" content="${origin}${path}"`));
    assert.match(episode, new RegExp(`<h1>Neuromancer[^<]*Episode ${number}</h1>`));
    assert.ok(episode.includes(`<time datetime="${date}">`));
    assert.ok(episode.includes(`href="${show}"`));
    assert.match(episode, /href="https:\/\/tv\.apple\.com\//);
    if (number <= 2) {
      const rkey = ['3n3v4k34hvc6b', '3n3v4k34hvd6b'][index];
      const uri = `at://${catalogDid}/${eventCollection}/${rkey}`;
      assert.ok(episode.includes(`href="/events?show=neuromancer#${encodeURIComponent(uri)}"`));
    }
  }
  assert.equal((await read(show + '/episodes/episode-11')).status, 404);
  const slash = await read(show + '/episodes/episode-2/?from=calendar');
  assert.equal(slash.status, 308);
  assert.equal(slash.headers.get('location'), show + '/episodes/episode-2?from=calendar');
  assert.equal(publisherReads, 0);
  const calendar = await (await read('/events?show=neuromancer')).text();
  for (const { uri, smokeSignalUrl } of publications) {
    assert.ok(calendar.includes(`id="${uri}"`));
    assert.ok(calendar.includes(`href="${smokeSignalUrl}"`));
  }
});

test('the public show keeps its announcement index while a Catalog season awaits episode bindings', () => {
  const seriesUri = `at://${catalogDid}/com.verylittlegravitas.media.series/neuromancer`;
  const navigation = createFranchiseNavigation([{
    series: { key: 'neuromancer', uri: seriesUri, title: 'Neuromancer' },
    season: { key: 'season-1', number: 1, title: 'Season 1' },
    episode: { key: 'first', id: 'first', uri: `at://${catalogDid}/com.verylittlegravitas.media.episode/first`,
      path: '/episodes/first', title: 'The first published title' },
  }], { origin, catalogDid });
  const overview = navigation.get(show);
  assert.equal(overview.recordUri, undefined);
  assert.equal(navigation.resolveFirstParty(origin + show + '/episodes/episode-1', origin), null);
  assert.ok(overview.html.includes(`href="${show}/seasons/1"`));
  assert.ok(navigation.get(show + '/seasons/1').html.includes('The first published title'));
  for (let number = 1; number <= 10; number++) {
    assert.ok(overview.html.includes(`href="${show}/episodes/episode-${number}"`));
  }
});

test('the docs-only deployment keeps shared pages off both forms of the episode route', async t => {
  const read = await start(t, { docsOnly: true });
  for (const suffix of ['', '/']) {
    assert.equal((await read(show + '/episodes/episode-2' + suffix)).status, 404);
  }
  for (const guide of ['/docs/episode-urls', '/docs/agents']) {
    const html = await (await read(guide)).text();
    assert.ok(html.includes(`href="https://media.experiments.verylittlegravitas.com${show}"`), guide);
  }
  const aims = await (await read('/docs/project-aims')).text();
  assert.ok(aims.includes('href="/docs#try-it"'));
});
