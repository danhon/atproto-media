import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createCatalogBrowser } from '../src/catalog-browser.mjs';
import { catalogLexicons } from '../src/catalog-contract.mjs';
import { buildBackfillRecords, buildCatalogRecords, buildDoctorWhoRecords } from '../src/media.mjs';
import { lexiconCollection, mediaCollections } from '../src/record-contract.mjs';
import { createEpisodeServer } from '../src/server.mjs';

const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const pds = 'https://pds.example.com';
const cid = 'bafyreifzcokgxt5t3bmpmjdpjkbo47m6govgyfz5oj23kqfpz6t7udkm3i';
const rev = '3n3uh2gmnu32p';

function publicRepo({ doctorWho = false, starTrek = false, revise, didDocumentPadding = 0 } = {}) {
  const options = { catalogDid: did, publicOrigin: 'https://media.example.com' };
  const entries = [
    ...buildCatalogRecords(options),
    ...(doctorWho ? buildDoctorWhoRecords(options) : []),
    ...(starTrek ? buildBackfillRecords('star-trek', options) : []),
    ...catalogLexicons.map(lexicon => ({ collection: lexiconCollection, rkey: lexicon.id, record: { ...lexicon, $type: lexiconCollection } })),
  ];
  revise?.(entries);
  let clock = 0;
  let offline = false;
  const lookups = [];
  const json = (value, status = 200) => Response.json(value, { status });
  const browser = createCatalogBrowser(did, {
    now: () => clock,
    async fetcher(input, request) {
      const url = new URL(input);
      assert.equal(request.credentials, 'omit');
      assert.ok(!request.headers?.Authorization);
      assert.ok(!request.method || request.method === 'GET');
      lookups.push(url.pathname);
      if (offline) return json({ error: 'Unavailable' }, 503);
      if (url.origin === 'https://plc.directory') return json({
        id: did, alsoKnownAs: ['at://catalog.example.com'], description: 'x'.repeat(didDocumentPadding),
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }],
      });
      assert.equal(url.origin, pds);
      if (url.pathname.endsWith('/com.atproto.sync.getRepoStatus')) return json({ did, active: true, rev });
      if (url.pathname.endsWith('/com.atproto.sync.getLatestCommit')) return json({ cid, rev });
      assert.ok(url.pathname.endsWith('/com.atproto.repo.listRecords'));
      assert.equal(url.searchParams.get('repo'), did);
      const collection = url.searchParams.get('collection');
      const records = entries.filter(entry => entry.collection === collection).map(({ rkey, record }) => ({
        uri: `at://${did}/${collection}/${rkey}`, cid, value: record,
      }));
      const offset = Number(url.searchParams.get('cursor') || 0);
      const limit = offset === 0 ? 1 : Number(url.searchParams.get('limit'));
      const next = offset + limit;
      return json({ records: records.slice(offset, next), ...(next < records.length ? { cursor: String(next) } : {}) });
    },
  });
  return { browser, lookups, goOffline: () => { clock = 61_000; offline = true; } };
}

test('the public catalog reads a valid publisher DID document larger than the sign-in budget', async () => {
  const { browser } = publicRepo({ didDocumentPadding: 65536 });
  const snapshot = await browser.current();
  assert.equal(snapshot?.handle, 'catalog.example.com');
  assert.ok(snapshot.records.length > 0);
});

test('the public catalog groups expanded season and episode results by show', async t => {
  const repo = publicRepo({ doctorWho: true });
  const snapshot = await repo.browser.current();
  assert.equal(snapshot.records.length, 1129);
  assert.equal(snapshot.records.filter(record => record.kind === 'episode').length, 1056);
  const server = createEpisodeServer({
    origin: 'https://media.example.com', catalogBrowser: repo.browser, catalogDid: did,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const episodes = await (await fetch(`${base}/catalog/episode`)).text();
  const seasons = await (await fetch(`${base}/catalog/season`)).text();
  const seasonRedirect = await fetch(`${base}/catalog/season/?q=Classic`, { redirect: 'manual' });
  assert.equal(seasonRedirect.status, 308);
  assert.equal(seasonRedirect.headers.get('location'), '/catalog/season?q=Classic');
  assert.match(episodes, /class="show-card"/);
  assert.match(episodes, /href="\/shows\/doctor-who-1963\/seasons\/1"/);
  assert.match(seasons, /href="\/shows\/widows-bay\/seasons\/1"/);
  assert.doesNotMatch(seasons, /widows-bay-s01e02/);
  const shows = await (await fetch(`${base}/catalog/show`)).text();
  assert.match(shows, /href="\/shows\/widows-bay"/);
  const filtered = await (await fetch(`${base}/catalog?kind=episode&q=The+Five+Doctors`)).text();
  assert.match(filtered, /\/catalog\/episode\/doctor-who-1963-tvmaze-324313/);
  const detail = await (await fetch(`${base}/catalog/episode/doctor-who-1963-tvmaze-324313`)).text();
  assert.match(detail, /href="\/shows\/doctor-who-1963\/episodes\/the-five-doctors"/);
  const classic = await (await fetch(`${base}/catalog/episode/doctor-who-1963-tvmaze-67360`)).text();
  assert.match(classic, /https:\/\/www\.bbc\.co\.uk\/programmes\/b03jprm9/);
  const series = await (await fetch(`${base}/catalog/series/doctor-who-1963`)).text();
  assert.match(series, /https:\/\/www\.bbc\.co\.uk\/programmes\/p0ggwr8l/);
});

test('the repository browser can read more than two thousand released episodes', async () => {
  const { browser } = publicRepo({ doctorWho: true, starTrek: true });
  const snapshot = await browser.current();
  assert.equal(snapshot?.records.filter(({ kind }) => kind === 'episode').length, 2060);
  assert.ok(snapshot.records.some(({ rkey }) => rkey === 'star-trek-very-short-treks'));
});

test('hierarchical show and season pages use the current published snapshot', async t => {
  const repo = publicRepo({
    revise(entries) {
      entries.find(({ rkey }) => rkey === 'widows-bay').record.title = 'Widow’s Bay · Revised';
      const index = entries.findIndex(({ rkey }) => rkey === 'widows-bay-s01e02');
      const removed = entries[index];
      entries.splice(index, 1, {
        ...removed, rkey: 'new-widows-bay-episode', record: { ...removed.record, title: 'A Different Episode' },
      });
    },
  });
  const server = createEpisodeServer({
    origin: 'https://media.example.com', catalogBrowser: repo.browser, catalogDid: did,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const show = await (await fetch(`${base}/catalog/show/widows-bay`)).text();
  const season = await (await fetch(`${base}/catalog/show/widows-bay/season/1`)).text();
  assert.match(show, /Widow’s Bay · Revised/);
  assert.match(season, /A Different Episode/);
  assert.doesNotMatch(season, /Lodging/);
  const mapped = await fetch(`${base}/api/resolve?${new URLSearchParams({
    url: 'https://media.example.com/episodes/widows-bay-s01e02',
  })}`);
  assert.equal(mapped.status, 503);
  assert.deepEqual(await mapped.json(), { status: 'mapping-target-unavailable' });
  repo.goOffline();
  const unavailable = await fetch(`${base}/catalog/show/widows-bay/season/1`);
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(await unavailable.text(), /Lodging|A Different Episode/);
});

test('the public catalog caches one complete anonymous read and reports a failed refresh as unavailable', async () => {
  const repo = publicRepo();
  const [first, concurrent] = await Promise.all([repo.browser.current(), repo.browser.current()]);
  assert.equal(first, concurrent);
  assert.equal(first.records.length, 42);
  assert.equal(first.records.filter(record => record.kind === 'episode').length, 11);
  assert.equal(first.handle, 'catalog.example.com');
  assert.equal(repo.lookups.filter(path => path === `/${did}`).length, 1);
  assert.equal(await repo.browser.current(), first);
  repo.goOffline();
  assert.equal(await repo.browser.current(), null);
});

test('docs-only deployment lets guests browse, filter, and follow provenance without enabling app routes', async t => {
  const repo = publicRepo();
  const server = createEpisodeServer({ origin: 'http://127.0.0.1', docsOnly: true, catalogBrowser: repo.browser });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = path => fetch(`${base}${path}`);

  const index = await get('/catalog');
  assert.equal(index.status, 200);
  assert.equal(index.headers.get('set-cookie'), null);
  const html = await index.text();
  assert.match(html, /Media catalog/);
  assert.match(html, /Doctor Who/);
  assert.match(html, /\/catalog\/episode\/doctor-who-2024-73-yards/);
  assert.match(html, /\/catalog\/episode\/widows-bay-s01e10/);

  const filtered = await get('/catalog?kind=episode&q=Seasickness');
  const results = await filtered.text();
  assert.match(results, /Seasickness/);
  assert.doesNotMatch(results, /73 Yards/);

  const detail = await (await get('/catalog/episode/doctor-who-2024-73-yards')).text();
  assert.ok(detail.includes(`at://${did}/${mediaCollections.episode}/doctor-who-2024-73-yards`));
  assert.ok(detail.includes(cid));
  assert.match(detail, /https:\/\/pds\.example\.com\/xrpc\/com\.atproto\.repo\.getRecord/);
  assert.match(detail, /\/catalog\/series\/doctor-who-2024/);
  assert.match(detail, /\/catalog\/mapping\//);

  const help = await (await get('/docs')).text();
  assert.match(help, /href="\/catalog"/);
  assert.match(help, /href="\/docs\/reference\/episode"/);
  const fieldReference = await (await get('/docs/reference/episode')).text();
  assert.match(fieldReference, /seriesUri/);
  assert.ok(fieldReference.includes(`/docs/lexicons/${mediaCollections.episode}.json`));
  assert.equal((await get('/docs/reference/unknown')).status, 404);
  assert.equal((await get('/catalog/watch/secret')).status, 404);
  assert.equal((await get('/api/catalog')).status, 404);
  repo.goOffline();
  const error = await get('/catalog');
  assert.equal(error.status, 503);
  assert.match(await error.text(), /Catalog unavailable/);
});
