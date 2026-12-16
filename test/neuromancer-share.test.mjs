import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createFranchiseNavigation } from '../src/franchise-navigation.mjs';
import { clubEpisodeEvents, eventCollection, neuromancerEventPublisher, neuromancerReleaseAtPilotPath } from '../src/episode-events.mjs';
import { pilotClubPath } from '../src/club-address.mjs';
import { mediaCollections } from '../src/record-contract.mjs';
import { createEpisodeServer, start as startServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';

const origin = 'https://media.example';
const show = '/shows/neuromancer';
const catalogDid = 'did:plc:' + 'a'.repeat(24);
const clubOrigin = 'https://tvclub.example';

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
  const request = (path, init) => fetch(address + path, { redirect: 'manual', ...init });
  return { read: (path, headers) => request(path, { headers }), request, store };
}

test('the read-only review shows the exact Neuromancer proposal independently of the live catalog', async t => {
  const path = '/catalog/review/neuromancer';
  let reads = 0;
  const { read, request } = await start(t, { catalogDid, catalogBrowser: {
    did: catalogDid, current: async () => { reads++; return { did: catalogDid, records: [] }; },
  } });
  const review = await read(path);
  assert.equal(review.status, 200);
  assert.match(review.headers.get('content-type'), /^text\/html/);
  assert.equal(review.headers.get('set-cookie'), null);
  assert.equal(review.headers.get('x-robots-tag'), 'noindex');
  const { document } = new JSDOM(await review.text()).window;
  assert.equal(document.querySelector('form, script'), null);
  assert.match(document.body.textContent, /10 of 10 episodes link to the series and season/);
  const json = '/api/catalog?scope=neuromancer';
  assert.ok(document.querySelector(`a[href="${json}"]`));
  const { records } = await (await read(json)).json();
  const hash = createHash('sha256').update(JSON.stringify(records)).digest('hex');
  assert.ok(document.body.textContent.includes(hash));
  const rows = [...document.querySelectorAll('details.review-row')];
  assert.equal(rows.length, 12);
  assert.deepEqual(rows.map(row => JSON.parse(row.querySelector('pre').textContent)), records);
  assert.equal(document.querySelectorAll('time[datetime="2027-01-22"]').length, 2);
  for (const { record, collection, rkey } of records) {
    const row = document.getElementById(rkey);
    assert.equal(row.querySelector('summary strong').textContent, record.title);
    assert.equal(row.querySelector('dd code').textContent, `at://${catalogDid}/${collection}/${rkey}`);
    if (record.airDate) {
      assert.equal(row.querySelector('time').dateTime, record.airDate);
      assert.equal(row.querySelector('a').getAttribute('href'), show + '/episodes/episode-' + rkey.split('-').at(-1));
    }
  }
  assert.equal((await request(path, { method: 'HEAD' })).status, 200);
  assert.equal((await request(path, { method: 'POST' })).status, 404);
  assert.equal(reads, 0);
  assert.ok((await (await read('/catalog')).text()).includes(`href="${path}"`));
  assert.equal((await (await start(t, {})).read(path)).status, 503);
  assert.equal((await (await start(t, { docsOnly: true, catalogDid })).read(path)).status, 404);
});

test('signed-out readers can browse ten distinct Neuromancer release slots on the media host', async t => {
  const publications = clubEpisodeEvents({ origin, catalogDid });
  const records = publications.map(({ uri, record }) => ({ uri, value: record, pds: 'https://catalog.example' }));
  let publisherReads = 0;
  const eventDirectory = { current: async () => {
    publisherReads++;
    return { publishers: 1, unavailable: 0, records };
  } };
  const { read } = await start(t, { clubOrigin, catalogDid, eventDirectory });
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
    const legacyLink = records[index].value.uris.find(link => link.name === 'Episode page').uri;
    assert.equal(legacyLink, `${origin}/clubs/neuromancer/episodes/${number}`);
    const redirect = await read(new URL(legacyLink).pathname);
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get('location'), origin + path);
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
  const calendar = async () => (await read('/events?show=neuromancer')).text();
  const before = await calendar();
  for (const { uri, smokeSignalUrl, episodePage } of publications) {
    assert.ok(before.includes(`id="${uri}"`));
    assert.ok(before.includes(`href="${smokeSignalUrl}"`));
    assert.ok(before.includes(`href="${new URL(episodePage).pathname}"`));
  }
  // A guarded publisher correction can stop after any successfully written event.
  for (let index = 0; index < 4; index++) {
    const { value } = records[index];
    records[index].value = { ...value, uris: value.uris.map(link => link.name === 'Episode page'
      ? { ...link, uri: publications[index].episodePage } : link) };
  }
  assert.equal(await calendar(), before);
  const release = neuromancerReleaseAtPilotPath('/clubs/neuromancer/episodes/1');
  const number = release.number;
  try {
    release.number = 11;
    assert.match(await calendar(), /href="\/shows\/neuromancer\/episodes\/episode-1">Episode 11<\/a>/);
  } finally {
    release.number = number;
  }
  const firstRecord = records[0].value;
  records[0].value = { ...firstRecord, uris: firstRecord.uris.map(link => link.name === 'Episode page'
    ? { ...link, uri: publications[1].episodePage } : link) };
  const mismatch = await calendar();
  assert.doesNotMatch(mismatch, new RegExp(publications[0].uri));
  assert.ok(mismatch.includes(publications[1].uri));

  const privateLink = await read('/clubs/neuromancer/episodes/1?thread=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(privateLink.status, 308);
  assert.equal(new URL(privateLink.headers.get('location')).origin, clubOrigin);
  assert.match(privateLink.headers.get('location'), /\/episodes\/1\?thread=/);
});

test('a slow publisher leaves the club, topics and releases available without verified bindings', { timeout: 5000 }, async t => {
  const { read } = await start(t, { catalogDid, episodeCatalog: { current: () => new Promise(() => {}) } });
  const [home, topic, feed, release] = await Promise.all([
    pilotClubPath, pilotClubPath + '/episodes/1', pilotClubPath + '/events.json', show + '/episodes/episode-1',
  ].map(path => read(path)));
  assert.match(await home.text(), /Watch schedule/);
  assert.equal(topic.status, 200);
  assert.doesNotMatch(await topic.text(), /data-episode-uri/);
  assert.ok((await feed.json()).events.every(event => event.episodeUri === null));
  assert.match(await release.text(), /Catalog episode unverified/);
});

test('the 12-record manifest binds each original slot only after public readback confirms both parents', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-21T12:00:00Z') });
  const published = { did: catalogDid, records: [] };
  const claims = [];
  const episodeCatalog = { current: async () => published };
  const { read } = await start(t, { catalogDid, episodeCatalog, mappingPublisherDids: [catalogDid],
    mappingDirectory: { current: async () => ({ available: true, claims }) } });
  const json = async path => (await read(path)).json();
  const { records } = await json('/api/catalog?scope=neuromancer');
  assert.equal(records.length, 12);
  const seriesUri = `at://${catalogDid}/${mediaCollections.series}/neuromancer`;
  const seasonUri = `at://${catalogDid}/${mediaCollections.season}/neuromancer-season-1`;
  const expected = slot => `at://${catalogDid}/${mediaCollections.episode}/neuromancer-slot-${slot}`;
  const path = slot => `${show}/episodes/episode-${slot}`;
  const resolve = slot => '/api/resolve?' + new URLSearchParams({ url: origin + path(slot) });
  const feed = () => json(pilotClubPath + '/events.json');
  const calendar = async () => (await read(pilotClubPath + '/releases.ics')).text();
  const before = await feed();
  const beforeCalendar = await calendar();
  assert.ok(before.events.every(event => event.episodeUri === null));
  assert.doesNotMatch(await (await read(show)).text(), /neuromancer\/seasons\/1/);
  assert.match(await (await read(path(1))).text(), /Catalog episode unverified/);
  assert.equal((await read(resolve(1))).status, 503);
  assert.equal((await read('/api/episodes/neuromancer-slot-1')).status, 503);
  for (const { collection, rkey, record } of records) {
    assert.equal(record.$type, collection);
    published.records.push({ kind: collection.split('.').at(-1), rkey, uri: `at://${catalogDid}/${collection}/${rkey}`, value: record });
  }
  const byUri = new Map(published.records.map(record => [record.uri, record.value]));
  assert.equal(byUri.size, 12);
  assert.equal(byUri.get(seriesUri).title, 'Neuromancer');
  assert.equal(byUri.get(seasonUri).seriesUri, seriesUri);
  assert.equal(byUri.get(seasonUri).number, 1);
  const verified = await feed();
  assert.match(await (await read(show)).text(), /neuromancer\/seasons\/1/);
  assert.equal(new Set(verified.events.map(event => event.episodeUri)).size, 10);
  for (const [index, event] of verified.events.entries()) {
    const slot = index + 1;
    const uri = expected(slot);
    assert.deepEqual(event, { ...before.events[index], episodeUri: uri });
    assert.equal(byUri.get(uri).seriesUri, seriesUri);
    assert.equal(byUri.get(uri).seasonUri, seasonUri);
    const page = await read(path(slot));
    assert.equal(page.headers.get('set-cookie'), null);
    const html = await page.text();
    assert.ok(html.includes(`<code>${uri}</code>`));
    assert.ok(html.includes(`rel="canonical" href="${event.episodePage}"`));
    assert.doesNotMatch(html, /<form|Media Discussions/);
    const { episode } = await json(resolve(slot));
    assert.equal(episode.uri, uri);
    assert.equal(episode.canonicalUrl, event.episodePage);
    const detail = await json('/api' + episode.path);
    assert.deepEqual(detail.events, [event]);
    assert.deepEqual(await json(`${pilotClubPath}/episodes/${slot}/event.json`), event);
  }

  const first = byUri.get(expected(1));
  delete first.episodeNumber;
  assert.doesNotMatch(await (await read(pilotClubPath)).text(), /Episodes undefined/);
  const url = 'https://www.imdb.com/title/tt99999999/';
  claims.push({ url, source: 'imdb', externalId: 'tt99999999', publisherDid: catalogDid, episodeUri: expected(1) });
  const external = await json('/api/resolve?' + new URLSearchParams({ url }));
  assert.equal(external.episode.uri, expected(1));
  const detail = await json('/api/episodes/neuromancer-slot-1');
  assert.deepEqual(detail.mappings.find(mapping => mapping.url === url), external.mapping);
  assert.deepEqual(detail.discussions, []);

  const release = neuromancerReleaseAtPilotPath('/clubs/neuromancer/episodes/1');
  const scheduled = release.date;
  try {
    delete release.date;
    const undated = await start(t, { catalogDid, episodeCatalog });
    const page = await (await undated.read(pilotClubPath + '/episodes/1')).text();
    assert.ok(page.includes(`href="${origin}${path(1)}" data-episode-uri="${expected(1)}"`));
    assert.equal((await undated.read(pilotClubPath + '/episodes/1/event.json')).status, 404);
  } finally {
    release.date = scheduled;
  }
  Object.assign(first, { title: 'An example <correction>', episodeNumber: 2, airDate: '2027-01-23' });
  const corrected = await json(resolve(1));
  assert.equal(corrected.episode.uri, expected(1));
  assert.equal(corrected.episode.episodeNumber, 2);
  assert.equal(corrected.episode.airDate, '2027-01-23');
  assert.equal((await json('/api/episodes/neuromancer-slot-1')).episode.airDate, '2027-01-23');
  const landing = await (await read(pilotClubPath)).text();
  assert.match(landing, /Multiple episodes premiere/);
  assert.doesNotMatch(landing, /Episodes 2 and 2 premiere/);
  assert.ok(landing.includes(`href="${pilotClubPath}/episodes/1">An example &lt;correction&gt;</a>`));
  assert.doesNotMatch(landing, /<correction>/);
  const seasonPage = async () => (await read(show + '/seasons/1')).text();
  assert.ok((await seasonPage()).includes(`href="${path(1)}">An example &lt;correction&gt; <time datetime="2027-01-23"`));
  assert.equal(corrected.episode.canonicalUrl, origin + path(1));
  assert.match(await (await read(path(1))).text(), /An example &lt;correction&gt;/);
  assert.equal((await read('/clubs/neuromancer/episodes/1')).headers.get('location'), origin + path(1));
  const topic = await (await read(pilotClubPath + '/episodes/1')).text();
  assert.ok(topic.includes(`data-episode-uri="${expected(1)}"`));
  assert.match(topic, /An example &lt;correction&gt;/);
  assert.deepEqual(await feed(), verified);
  assert.equal(await calendar(), beforeCalendar);

  let reads = 0;
  const browser = await start(t, { catalogDid, catalogBrowser: { did: catalogDid, current: async () => {
    reads++;
    if (reads === 1) await new Promise(resolve => setTimeout(resolve, 1100));
    return published;
  } } });
  const seasonHtml = await (await browser.read(show + '/seasons/1')).text();
  assert.equal(reads, 1);
  assert.ok(seasonHtml.includes(`href="${path(1)}">An example &lt;correction&gt;`));
  assert.equal(seasonHtml.match(/href="\/shows\/neuromancer\/episodes\//g)?.length, 10);
  const recordPage = async () => (await browser.read('/catalog/episode/neuromancer-slot-1')).text();
  assert.ok((await recordPage()).includes(`href="${path(1)}">Shared episode page</a>`));
  first.seasonUri = seasonUri + '-other';
  assert.ok(!(await seasonPage()).includes(`href="${path(1)}"`));
  assert.doesNotMatch(await recordPage(), /Shared episode page|Episode discussion/);
  assert.equal((await read(resolve(1))).status, 503);
  assert.equal((await read(resolve(2))).status, 200);
  assert.equal((await feed()).events[0].episodeUri, null);
  assert.match(await (await read(path(1))).text(), /Catalog episode unverified/);
  assert.doesNotMatch(await (await read(pilotClubPath + '/episodes/1')).text(), /data-episode-uri=/);
  first.seasonUri = seasonUri;
  byUri.get(seasonUri).seriesUri = seriesUri + '-other';
  assert.deepEqual(await feed(), before);
  byUri.get(seasonUri).seriesUri = seriesUri;
  published.did = 'did:plc:' + 'b'.repeat(24);
  assert.deepEqual(await feed(), before);
  published.did = catalogDid;
  published.records = published.records.filter(record => record.uri !== seriesUri);
  assert.deepEqual(await feed(), before);
});

test('the exact published link redirects on a single origin while permanent club discussion keeps event-app links', async t => {
  const { read } = await start(t, { catalogDid });
  const previous = '/clubs/neuromancer/episodes/1';
  const publicLink = await read(previous);
  assert.equal(publicLink.status, 308);
  assert.equal(publicLink.headers.get('location'), origin + show + '/episodes/episode-1');
  const discussion = await read(pilotClubPath + '/episodes/1');
  assert.equal(discussion.status, 200);
  const body = await discussion.text();
  const event = await (await read(pilotClubPath + '/episodes/1/event.json')).json();
  assert.ok(body.includes(`href="${event.smokeSignalUrl}">Open in Smoke Signal`));
  assert.ok(body.includes(`href="${event.atmoRsvpUrl}">Open in atmo.rsvp`));
  for (const suffix of ['/events.json', '/releases.ics', '/episodes/1/event.json']) {
    const legacy = await read('/clubs/neuromancer' + suffix);
    assert.equal(legacy.status, 200);
    assert.equal(legacy.headers.get('location'), null);
    assert.equal(await legacy.text(), await (await read(pilotClubPath + suffix)).text());
  }
});

test('an independently hosted calendar accepts only recognized publisher links across a manifest correction', async t => {
  const publisher = neuromancerEventPublisher;
  const options = { origin: publisher.origin, catalogDid: publisher.did };
  const before = clubEpisodeEvents(options);
  const release = neuromancerReleaseAtPilotPath('/clubs/neuromancer/episodes/1');
  release.publishSharedLinkFor = [publisher.did];
  t.after(() => { delete release.publishSharedLinkFor; });
  const after = clubEpisodeEvents(options);
  const corrected = after[0].record.uris.find(link => link.name === 'Episode page');
  assert.equal(corrected.uri, publisher.origin + show + '/episodes/episode-1');
  assert.notDeepEqual(after[0].record, before[0].record);
  assert.deepEqual(after.slice(1), before.slice(1));
  const custom = clubEpisodeEvents({ origin, catalogDid })[0];
  assert.equal(custom.record.uris.find(link => link.name === 'Episode page').uri, origin + '/clubs/neuromancer/episodes/1');
  const records = after.map(({ uri, record }) => ({ uri, value: record, pds: 'https://catalog.example' }));
  const { read } = await start(t, { catalogDid: publisher.did, eventDirectory: { current: async () => ({
    publishers: 1, unavailable: 0, records,
  }) } });
  const calendar = async () => (await read('/events?show=neuromancer')).text();
  const html = await calendar();
  assert.equal((html.match(/class="event-row"/g) ?? []).length, 10);
  assert.ok(html.includes(`href="${show}/episodes/episode-1">Episode 1`));
  const mirror = await (await read(pilotClubPath + '/events.json')).json();
  assert.equal(mirror.events[0].episodePage, origin + show + '/episodes/episode-1');
  assert.deepEqual(mirror.events[0].record, after[0].record);
  records[0].value = { ...after[0].record, uris: after[0].record.uris.map(link => link === corrected
    ? { ...link, uri: 'https://untrusted.example' + new URL(link.uri).pathname } : link) };
  const untrusted = await calendar();
  assert.equal((untrusted.match(/class="event-row"/g) ?? []).length, 9);
  assert.ok(!untrusted.includes(after[0].uri));
});

test('an independent calendar can trust the selected custom catalog’s public publishing origin', async t => {
  const eventCatalogOrigin = 'https://publisher.example';
  const events = clubEpisodeEvents({ origin: eventCatalogOrigin, catalogDid });
  const records = events.map(({ uri, record }) => ({ uri, value: record, pds: 'https://catalog.example' }));
  const { read } = await start(t, { catalogDid, eventCatalogOrigin, eventDirectory: { current: async () => ({
    publishers: 1, unavailable: 0, records,
  }) } });
  const html = await (await read('/events?show=neuromancer')).text();
  assert.equal((html.match(/class="event-row"/g) ?? []).length, 10);
  assert.ok(html.includes(`href="${show}/episodes/episode-1">Episode 1`));
  const feed = await (await read(pilotClubPath + '/events.json')).json();
  assert.deepEqual(feed.events.map(event => event.record), events.map(event => event.record));
  const manifest = await (await read('/api/catalog?scope=episode-events')).json();
  assert.deepEqual(manifest.records.find(entry => entry.rkey === events[0].uri.split('/').at(-1)).record, events[0].record);
  const oldDiscussion = await read('/clubs/neuromancer/episodes/1');
  assert.equal(oldDiscussion.status, 308);
  assert.equal(oldDiscussion.headers.get('location'), origin + pilotClubPath + '/episodes/1');
});

test('a legacy media-host session moves to the distinct discussion address and keeps its grant', async t => {
  const session = 'a'.repeat(64);
  const csrf = 'b'.repeat(64);
  const posts = [];
  const { read, request, store } = await start(t, { clubOrigin, catalogDid,
    fetchImpl: async () => new Response(null, { status: 404 }), clubSpace: {
    authority: catalogDid, oauth: {
      matchesBrowserState: async (_state, id) => id === session,
      client: { callback: async () => ({ state: session, session: { did: catalogDid } }) },
    },
    async post(viewer, topic, text) {
      assert.equal(viewer, catalogDid);
      assert.equal(topic, 'kickoff');
      const uri = `at:space/${catalogDid}/com.verylittlegravitas.media.clubspace/test/${viewer}/com.verylittlegravitas.media.clubpost/3m22222222222`;
      posts.push({ uri, author: viewer, text, createdAt: '2026-12-07T10:00:00Z' });
      return uri;
    },
    async read(viewer, topic) {
      assert.equal(viewer, catalogDid);
      return { state: 'ready', canPost: true, posts: topic === 'kickoff' ? posts : topic ? [] : undefined };
    },
  } });
  store.set('club-browser', session, { id: session, csrf, viewer: { did: catalogDid } });
  const legacy = await read('/clubs/neuromancer', { Cookie: 'media_club=' + session });
  assert.equal(legacy.status, 308);
  assert.equal(legacy.headers.get('location'), origin + pilotClubPath);
  const scopedCookie = legacy.headers.get('set-cookie').split(';')[0];
  const landing = await read(pilotClubPath, { Cookie: scopedCookie });
  assert.ok((await landing.text()).includes(`href="${pilotClubPath}/episodes/1"`));
  const discussion = await read(pilotClubPath + '/episodes/1', { Cookie: scopedCookie });
  assert.equal(discussion.status, 200);
  assert.match(await discussion.text(), /Start a thread/);

  const oldForm = { method: 'POST', headers: { Origin: origin, Cookie: 'media_club=' + session } };
  const message = 'An introduction from the pre-cutover tab';
  const post = await request('/clubs/neuromancer/post', { ...oldForm,
    body: new URLSearchParams({ _csrf: csrf, topic: 'kickoff', text: message }) });
  assert.equal(post.status, 303);
  assert.match(post.headers.get('location'), new RegExp('^' + pilotClubPath + '/kickoff\\?thread=[a-f0-9]{32}&notice=posted$'));
  const postSession = post.headers.get('set-cookie').split(';')[0];
  const returned = await read(post.headers.get('location'), { Cookie: postSession });
  assert.match(await returned.text(), new RegExp(message));
  const logout = await request('/clubs/neuromancer/logout', { ...oldForm,
    body: new URLSearchParams({ _csrf: csrf, topic: 'episode-1' }) });
  assert.equal(logout.headers.get('location'), pilotClubPath + '/episodes/1');
  assert.ok(logout.headers.get('set-cookie').includes('media_tvclub=;'));
  assert.equal(store.get('club-browser', session), undefined);

  store.set('club-browser', session, { id: session, topic: 'episode-1' });
  const callback = await read('/clubs/neuromancer/oauth/callback?state=fixture', { Cookie: 'media_club=' + session });
  assert.equal(callback.headers.get('location'), pilotClubPath + '/episodes/1');
});

test('a site account callback started before cutover opens the permanent club discussion', async t => {
  const session = 'a'.repeat(64);
  const { read, store } = await start(t, { catalogDid, clubAccountOAuth: {
    matchesBrowserState: async (state, id) => state === 'fixture' && id === session,
    completeAccountCallback: async () => ({ state: session, did: catalogDid }),
  }, clubHandleFor: async () => undefined });
  store.set('tvclub-account-browser', session, { id: session, pendingLogin: true, expectedDid: catalogDid,
    next: '/clubs/neuromancer/episodes/1' });
  const callback = await read('/account/oauth/callback?state=fixture', { Cookie: 'tvclub_account=' + session });
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('location'), pilotClubPath + '/episodes/1');
});

test('legacy management and provider retry links return to the permanent club discussion', async t => {
  const account = 'a'.repeat(64);
  const attempt = 'b'.repeat(64);
  const key = 'c'.repeat(32);
  const csrf = 'd'.repeat(64);
  const { read, request, store } = await start(t, { catalogDid, clubAccountOAuth: {}, clubSpace: {
    authority: catalogDid, oauth: {
      clubGrant: async () => 'host',
      matchesBrowserState: async (state, id) => state === 'fixture' && id === attempt,
      client: { async callback() { throw new Error('Provider unavailable'); } },
    },
  } });
  store.set('tvclub-account-browser', account, { id: account, csrf, viewer: { did: catalogDid } });
  const context = `?thread=${key}&message=${key}#message-${key}`;
  const nest = new URLSearchParams({ next: '/clubs/neuromancer/episodes/1' + context });
  const manage = await read('/clubs/neuromancer/manage?' + nest, { Cookie: 'tvclub_account=' + account });
  assert.equal(manage.status, 308);
  const target = new URL(manage.headers.get('location'));
  assert.equal(target.pathname, pilotClubPath + '/manage');
  assert.equal(target.searchParams.get('next'), pilotClubPath + '/episodes/1' + context);
  const managed = await read(target.pathname + target.search, { Cookie: 'tvclub_account=' + account });
  assert.match(await managed.text(), /Back to discussion/);

  store.set('club-browser', attempt, { id: attempt, topic: 'episode-1' });
  const retry = await read('/clubs/neuromancer/oauth/callback?state=fixture', { Cookie: 'media_club=' + attempt });
  assert.equal(retry.status, 400);
  assert.ok((await retry.text()).includes(`href="${pilotClubPath}/episodes/1">`));

  const logout = await request('/clubs/neuromancer/logout', { method: 'POST',
    headers: { Origin: origin, Cookie: 'tvclub_account=' + account },
    body: new URLSearchParams({ _csrf: csrf, topic: 'episode-1' }) });
  assert.equal(logout.status, 303);
  assert.equal(logout.headers.get('location'), pilotClubPath + '/episodes/1');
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
  const { read } = await start(t, { docsOnly: true });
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

test('release information in a demo can open the calendar without a configured publisher', async t => {
  const { read } = await start(t);
  const response = await read('/events?show=neuromancer');
  assert.equal(response.status, 200);
  assert.match(await response.text(), /No event publishers have been configured/);
  const event = await (await read(pilotClubPath + '/episodes/1/event.json')).json();
  assert.equal(event.episodePage, origin + show + '/episodes/episode-1');
  assert.equal(event.record.uris.find(link => link.name === 'Episode page').uri, event.episodePage);
});

test('docs-only startup ignores unused event publisher settings', async t => {
  const server = await startServer({ DOCS_ONLY: '1', BIND_HOST: '127.0.0.1', PORT: '0', EVENT_CATALOG_ORIGIN: 'unused placeholder' });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/docs');
  assert.equal(response.status, 200);
});
