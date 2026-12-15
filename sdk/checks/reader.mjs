import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cidForLex } from '@atproto/lex-cbor';
import { createAppViewProvider, createCatalogReader, createPdsProvider, normalizeUrl, parseSubjectUri } from 'atproto-media-reader';
import { episode, mapping, season, series } from 'atproto-media-reader/lexicons';
import fixture from '../fixtures/reader.json' with { type: 'json' };

const { publisher: did, now } = fixture;
const origin = 'https://app.example';
const bbc = fixture.urls[0][0];
const input = fixture.urls[1][0];
const uri = (schema, key) => 'at://' + did + '/' + schema.$nsid + '/' + key;
const seriesUri = uri(series, 'one');
const seasonUri = uri(season, 'two');
const episodeUri = uri(episode, 'A');
const ref = parseSubjectUri(episodeUri).ref;
const show = { $type: series.$nsid, title: 'Show' };
const group = { $type: season.$nsid, title: 'Season', seriesUri };
const item = { $type: episode.$nsid, title: 'Example', seriesUri, seasonUri, airDate: '2024-02-29', future: 'kept' };
const claim = { $type: mapping.$nsid, episodeUri, url: bbc, source: 'bbc', externalId: 'm001zpzs' };
const cid = async value => String(await cidForLex(value));
const testCid = await cid(item);
const policy = { trust: (publisher, key) => publisher === did && key.key === 'bbc:m001zpzs', maxAgeMs: 60000 };
function envelope(uri, value, observedAt = now) {
  return { uri, value, publisherDid: did, cid: testCid, observedAt };
}

function memory(overrides = {}) {
  const values = new Map([[seriesUri, show], [seasonUri, group], [episodeUri, item], [uri(episode, 'a'), item]]);
  const provider = {
    coverage: fixture.coverage,
    async read({ uri }) {
      const value = values.get(uri);
      return value ? { status: 'record', record: envelope(uri, value) } : { status: 'not-found' };
    },
    async lookup() { return { status: 'claims', observedAt: now, records: [], complete: true }; },
    ...overrides,
  };
  return { values, provider, reader: createCatalogReader({ provider, mappingPolicy: policy }) };
}

test('parse strictly, including case and DID authority, without implicit handle resolution', async () => {
  assert.equal(ref.rkey, 'A');
  for (const invalid of [episodeUri.replace(did, 'catalog.example'), episodeUri.replace(did, 'did:plc:short'),
    episodeUri.replace(did, 'did:web:127.0.0.1'), episodeUri.replace(did, 'did:web:Catalog.example'),
    episodeUri.replace(did, 'did:web:' + 'a.'.repeat(125) + 'example'),
    episodeUri + '?a', episodeUri + '#b', episodeUri + '/extra', episodeUri.replace('/A', '/..'),
    episodeUri.replace('/A', '/'), episodeUri.replace('/A', '/bad key'), 'at://' + did, null]) {
    assert.equal(parseSubjectUri(invalid).status, 'invalid', invalid);
  }
  let reads = 0;
  const { reader } = memory({ read() { reads++; } });
  for (const [work, ...editions] of fixture.distinctSubjects) {
    const refs = [work, ...editions].map(key => parseSubjectUri('at://' + did + '/example.media.' + work + '/' + key).ref);
    assert.equal(new Set(refs.map(r => r.uri)).size, 3);
    for (const other of refs) assert.equal((await reader.getSubject(other)).status, 'unsupported');
  }
  const watch = parseSubjectUri(episodeUri.replace('.episode/', '.watch/')).ref;
  assert.equal((await reader.getSubject(watch)).status, 'unsupported');
  assert.equal((await reader.getSubject({ ...ref, did: 'did:web:other.example' })).status, 'invalid-record');
  assert.equal(reads, 0);
});

test('URL fixtures preserve resource identity and require an allowed episode origin', () => {
  for (const [url, expected] of fixture.urls) assert.equal(normalizeUrl(url, [origin])?.key ?? null, expected, url);
});

test('schema, calendar and hierarchy checks apply on every read', async () => {
  const { reader, values } = memory();
  const result = await reader.getSubject(ref);
  assert.equal(result.status, 'found');
  assert.equal(result.value.future, 'kept');
  assert.deepEqual(result.parents.map(p => p.uri), [seriesUri, seasonUri]);
  assert.equal(result.publisherDid, did);
  values.set(episodeUri, { ...item, title: 'Renumbered', episodeNumber: 42 });
  assert.equal((await reader.getSubject(ref)).uri, ref.uri);
  for (const change of [{ title: '  ' }, { title: '🪐'.repeat(513) }, { airDate: '2026-02-29' },
    { episodeNumber: -1 }, { seriesUri: seasonUri }, { seasonUri: seriesUri }, { $type: series.$nsid }]) {
    values.set(episodeUri, { ...item, ...change });
    assert.equal((await reader.getSubject(ref)).status, 'invalid-record', JSON.stringify(change));
  }
  values.set(episodeUri, item);
  values.set(seasonUri, { ...group, seriesUri: uri(series, 'other') });
  assert.equal((await reader.getSubject(ref)).status, 'invalid-record');
  values.delete(seasonUri);
  assert.equal((await reader.getSubject(ref)).reason, 'parent');
  values.delete(seriesUri);
  values.set(episodeUri, { ...item, seasonUri: seriesUri });
  assert.equal((await reader.getSubject(ref)).status, 'invalid-record');
  values.delete(episodeUri);
  assert.equal((await reader.getSubject(ref)).status, 'not-found');
});

test('trust, provenance, fresh conflicting evidence and stale competitors', async t => {
  t.mock.method(Date, 'now', () => now);
  for (const [keys, expected] of fixture.claims) {
    const records = keys.map((key, i) => envelope(uri(mapping, i),
      { ...claim, episodeUri: uri(episode, key) }, key === 'old' ? now - 60001 : now));
    const { provider, reader } = memory({ lookup: async () => ({ status: 'claims', observedAt: now, records, complete: true }) });
    const result = await reader.resolveUrl(input);
    assert.equal(result.status, expected, keys.join(','));
    assert.equal(result.input, input);
    if (expected === 'matched') {
      assert.equal(result.claims.length, keys.length);
      assert.equal(result.claims[0].value.url, bbc);
      assert.equal(result.subject.uri, episodeUri);
      assert.equal((await createCatalogReader({ provider }).resolveUrl(input)).status, 'candidate');
      const untrusted = createCatalogReader({ provider, mappingPolicy: { ...policy, trust: () => false } });
      assert.equal((await untrusted.resolveUrl(input)).status, 'candidate');
    }
  }
  const valid = envelope(uri(mapping, 'one'), claim);
  for (const bad of [{ ...valid, publisherDid: 'did:web:other.example' }, { ...valid, cid: 'invalid' },
    { ...valid, value: { ...claim, source: 'imdb' } }, { ...valid, value: { ...claim, episodeUri: seriesUri } },
    { ...valid, value: { ...claim, externalId: 'wrong' } }, { ...valid, value: { ...claim, url: 'https://other.example/' } }]) {
    const { reader } = memory({ lookup: async () => ({ status: 'claims', observedAt: now, records: [bad], complete: true }) });
    assert.equal((await reader.resolveUrl(input)).status, 'unavailable');
  }
});

function offline(handler) {
  return async (url, init) => {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'error');
    assert.equal(init.method, 'GET');
    assert.deepEqual(init.headers, { Accept: 'application/json' });
    return handler(new URL(url), init);
  };
}

test('AppView manifest and route hints cannot promote candidates, even with trust', async () => {
  const demo = { id: '73-yards', uri: null, title: item.title };
  let hint = episodeUri;
  let response = Response.json({ mapping: { ...claim, episodeId: demo.id, episodeUri: null }, episode: demo });
  const fetch = offline(url => {
    assert.equal(url.origin, origin);
    if (url.pathname === '/api/catalog') return Response.json({ records: [{ collection: episode.$nsid, rkey: 'A', record: item }] });
    if (url.pathname === '/api/episodes/73-yards') return Response.json({ episode: { ...demo, uri: hint } });
    assert.equal(url.pathname, '/api/resolve');
    assert.equal(url.searchParams.get('url'), input);
    return response;
  });
  const app = episodeIds => createCatalogReader({ mappingPolicy: policy,
    provider: createAppViewProvider({ origin, catalogDid: did, fetch, episodeIds }) });
  assert.equal((await app().getSubject(ref)).value.title, item.title);
  assert.equal((await app({ [episodeUri]: '73-yards' }).getSubject(ref)).status, 'candidate');
  for (hint of [null, uri(episode, 'other')]) {
    assert.deepEqual(await app({ [episodeUri]: '73-yards' }).getSubject(ref), { status: 'unavailable', reason: 'unverified' });
  }
  assert.equal((await app().resolveUrl(input)).status, 'candidate');
  assert.equal((await app().resolveUrl(input.padEnd(2001, 'x'))).reason, 'budget');
  response = Response.json({ status: 'unresolved' }, { status: 404 });
  assert.equal((await app().resolveUrl(input)).status, 'unresolved');
  response = Response.json({ mapping: { ...claim, episodeId: demo.id, episodeUri: null }, episode: demo }, { status: 206 });
  assert.equal((await app().resolveUrl(input)).status, 'unavailable');
  for (response of [Response.json({ status: 'ambiguous' }, { status: 409 }), new Response('denied', { status: 403 }),
    new Response('x'.repeat(512001)), new Response('redirect', { status: 301 }), new Response('{}', { headers: { age: '10' } })]) {
    assert.equal((await app().resolveUrl(input)).status, 'unavailable');
  }
  const error = await app().resolveUrl(input, { signal: AbortSignal.abort() });
  assert.equal(error.reason, 'canceled');
});

test('PDS verifies identities and CIDs, rechecks active heads and rejects replay after deletion', async () => {
  const values = new Map([[seriesUri, show], [seasonUri, group], [episodeUri, item]]);
  const firstRev = '3lqzxq7qgyk2z';
  const nextRev = '3lqzxq7qgym2z';
  let split = false;
  let rev = firstRev;
  let active = true;
  let omitRev = false;
  let wrongDid = false;
  let wrongCid = false;
  let hasClaim = true;
  let partial = false;
  let pause;
  const fetch = offline(async url => {
    if (url.href === 'https://catalog.example/.well-known/did.json') return Response.json({
      id: wrongDid ? 'did:web:other.example' : did,
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' }],
    });
    assert.equal(url.origin, 'https://pds.example');
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did, active, rev: omitRev ? undefined : rev });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev: split ? nextRev : rev, cid: testCid });
    assert.equal(url.searchParams.get('repo'), did);
    if (url.pathname.endsWith('listRecords')) {
      assert.equal(url.searchParams.get('collection'), mapping.$nsid);
      return Response.json({ records: hasClaim ? [{ uri: uri(mapping, 'm'), cid: await cid(claim), value: claim }] : [],
        cursor: partial ? 'more' : undefined });
    }
    assert.equal(url.pathname, '/xrpc/com.atproto.repo.getRecord');
    if (pause) await pause();
    const address = 'at://' + did + '/' + url.searchParams.get('collection') + '/' + url.searchParams.get('rkey');
    const value = values.get(address);
    return value ? Response.json({ uri: address, cid: wrongCid ? await cid(claim) : await cid(value), value })
      : Response.json({ error: 'RecordNotFound' }, { status: 400 });
  });
  const provider = createPdsProvider({ publishers: [did], fetch });
  const reader = createCatalogReader({ provider, mappingPolicy: policy });
  const result = await reader.getSubject(ref);
  assert.equal(result.status, 'found');
  assert.equal(result.cid, testCid);
  assert.equal((await reader.getSubject({ ...ref, rkey: 'gone', uri: uri(episode, 'gone') })).status, 'not-found');
  assert.equal((await reader.resolveUrl(input)).status, 'matched');
  active = 'true';
  rev = nextRev;
  assert.equal((await reader.resolveUrl(input)).status, 'unavailable');
  active = true;
  rev = firstRev;
  assert.equal((await reader.resolveUrl(input)).status, 'matched');
  const conflicting = createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  assert.equal((await conflicting.resolveUrl(input)).status, 'matched');
  hasClaim = false;
  assert.equal((await conflicting.resolveUrl(input)).status, 'unavailable');
  hasClaim = true;
  assert.equal((await conflicting.resolveUrl(input)).status, 'unavailable');
  rev = nextRev;
  assert.equal((await conflicting.resolveUrl(input)).status, 'matched');
  rev = firstRev;
  const inactive = createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  assert.equal((await inactive.resolveUrl(input)).status, 'matched');
  active = false;
  assert.equal((await inactive.resolveUrl(input)).status, 'unavailable');
  const initiallyInactive = createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  omitRev = true;
  assert.equal((await initiallyInactive.resolveUrl(input)).status, 'unavailable');
  omitRev = false;
  active = true;
  assert.equal((await inactive.resolveUrl(input)).status, 'unavailable');
  assert.equal((await initiallyInactive.resolveUrl(input)).status, 'unavailable');
  assert.equal((await initiallyInactive.resolveUrl(input)).status, 'unavailable');
  rev = nextRev;
  assert.equal((await inactive.resolveUrl(input)).status, 'matched');
  assert.equal((await initiallyInactive.resolveUrl(input)).status, 'matched');
  rev = firstRev;
  active = false;
  assert.equal((await initiallyInactive.resolveUrl(input)).status, 'unavailable');
  active = true;
  rev = nextRev;
  assert.equal((await initiallyInactive.resolveUrl(input)).status, 'matched');
  rev = firstRev;
  partial = true;
  assert.equal((await reader.resolveUrl(input)).status, 'unavailable');
  partial = false;
  const started = Promise.withResolvers();
  const resume = Promise.withResolvers();
  pause = () => { started.resolve(); return resume.promise; };
  const pending = reader.resolveUrl(input);
  await started.promise;
  rev = nextRev;
  hasClaim = false;
  assert.equal((await reader.resolveUrl(input)).status, 'unresolved');
  resume.resolve();
  pause = undefined;
  assert.equal((await pending).reason, 'stale');
  hasClaim = true;
  // Neither restored rows under the same head nor an older head can resurrect it.
  assert.equal((await reader.resolveUrl(input)).status, 'unavailable');
  rev = firstRev;
  assert.equal((await reader.resolveUrl(input)).status, 'unavailable');
  const racing = createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  assert.equal((await racing.resolveUrl(input)).status, 'matched');
  split = true;
  assert.equal((await racing.resolveUrl(input)).status, 'unavailable');
  split = false;
  assert.equal((await racing.resolveUrl(input)).status, 'unavailable');
  const advanced = createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  assert.equal((await advanced.resolveUrl(input)).status, 'matched');
  rev = nextRev;
  assert.equal((await advanced.getSubject(ref)).status, 'found');
  rev = firstRev;
  assert.equal((await advanced.resolveUrl(input)).status, 'unavailable');
  wrongDid = true;
  assert.equal((await reader.getSubject(ref)).status, 'unavailable');
  wrongDid = false;
  wrongCid = true;
  assert.equal((await reader.getSubject(ref)).status, 'unavailable');
});

test('timeouts, canceled reads and provider errors never imply a missing subject', async () => {
  const provider = {
    coverage: 'synthetic',
    async read(_ref, signal) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 1000);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(signal.reason);
        }, { once: true });
      });
      return { status: 'not-found' };
    },
    async lookup() { throw new Error('private details'); },
  };
  const reader = createCatalogReader({ provider, timeoutMs: 20 });
  assert.deepEqual(await reader.getSubject(ref), { status: 'unavailable', reason: 'timeout' });
  const controller = new AbortController();
  const pending = reader.getSubject(ref, { signal: controller.signal });
  controller.abort();
  assert.deepEqual(await pending, { status: 'unavailable', reason: 'canceled' });
  assert.deepEqual(await reader.resolveUrl(input), {
    status: 'unavailable', reason: 'provider', input, coverage: 'synthetic',
  });
});

test('a PDS scan checks later pages for competing claims before accepting a match', async () => {
  const values = new Map([[seriesUri, show], [seasonUri, group], [episodeUri, item], [uri(episode, 'a'), item]]);
  const rev = '3lqzxq7qgyk2z';
  let lastPage = 6;
  const fetch = offline(async url => {
    if (url.hostname === 'catalog.example') return Response.json({ id: did, service: [
      { id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' },
    ] });
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did, active: true, rev });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev, cid: testCid });
    if (url.pathname.endsWith('listRecords')) {
      const page = Number(url.searchParams.get('cursor') || 1);
      const value = page === 1 ? claim : page === lastPage ? { ...claim, episodeUri: uri(episode, 'a') }
        : { ...claim, source: 'imdb', externalId: 'tt28704625', url: 'https://www.imdb.com/title/tt28704625' };
      return Response.json({ records: [{ uri: uri(mapping, page), cid: await cid(value), value }],
        cursor: page < lastPage ? String(page + 1) : undefined });
    }
    const address = 'at://' + did + '/' + url.searchParams.get('collection') + '/' + url.searchParams.get('rkey');
    const value = values.get(address);
    return Response.json({ uri: address, cid: await cid(value), value });
  });
  const freshReader = () => createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  const reader = freshReader();
  assert.equal((await reader.resolveUrl(input)).status, 'ambiguous');
  lastPage = 30;
  // The existing reader rejects a changed inventory at the same revision.
  assert.equal((await reader.resolveUrl(input)).status, 'unavailable');
  assert.equal((await freshReader().resolveUrl(input)).status, 'ambiguous');
  lastPage = 31;
  assert.equal((await freshReader().resolveUrl(input)).status, 'unavailable');
});

test('AppView candidate must match the requested external episode origin', async () => {
  const external = 'https://outside.example';
  const url = external + '/episodes/73-yards';
  const response = {
    mapping: { source: 'episode-page', externalId: '73-yards', episodeId: '73-yards', episodeUri, url },
    episode: { id: '73-yards', uri: episodeUri },
  };
  const reader = createCatalogReader({
    provider: createAppViewProvider({ origin, fetch: offline(() => Response.json(response)) }),
    episodeOrigins: [origin, external],
  });
  assert.equal((await reader.resolveUrl(url)).status, 'candidate');
  response.mapping.url = origin + '/episodes/73-yards';
  assert.equal((await reader.resolveUrl(url)).reason, 'unverified');
});

test('a shared claim limit stops all publisher scans on the 401st relevant row', async () => {
  const publishers = [did, 'did:web:another.example', 'did:web:unused.example'];
  const mappingCid = await cid(claim);
  let pages = 0;
  const fetch = offline(async url => {
    if (url.pathname === '/.well-known/did.json') return Response.json({
      id: 'did:web:' + url.hostname,
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' }],
    });
    const rev = '3lqzxq7qgyk2z';
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did: url.searchParams.get('did'), active: true, rev });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev, cid: testCid });
    assert.ok(url.pathname.endsWith('listRecords'));
    const owner = url.searchParams.get('repo');
    pages++;
    const records = Array.from({ length: 100 }, (_, i) => ({
      uri: uri(mapping, pages + '-' + i).replace(did, owner), cid: mappingCid, value: claim,
    }));
    return Response.json({ records, cursor: pages === 3 ? undefined : String(pages) });
  });
  const reader = createCatalogReader({ provider: createPdsProvider({ publishers, fetch }), mappingPolicy: policy });
  assert.equal((await reader.resolveUrl(input)).reason, 'budget');
  assert.equal(pages, 5);
});

test('revoking trust while reading a target prevents the earlier lookup selecting it', async t => {
  t.mock.method(Date, 'now', () => now);
  const publishers = new Set([did]);
  const { provider } = memory({
    async lookup() {
      return { status: 'claims', observedAt: now, records: [envelope(uri(mapping, 'one'), claim)], complete: true };
    },
  });
  const read = provider.read;
  provider.read = async ref => {
    publishers.delete(did);
    return read(ref);
  };
  const reader = createCatalogReader({ provider, mappingPolicy: { ...policy, trust: owner => publishers.has(owner) } });
  assert.equal((await reader.resolveUrl(input)).reason, 'stale');
  assert.equal((await reader.resolveUrl(input)).status, 'candidate');
});

test('expired negative coverage cannot prove a match or absence', async t => {
  let time = now;
  t.mock.method(Date, 'now', () => time);
  const other = 'did:web:slow.example';
  const values = new Map([[seriesUri, show], [seasonUri, group], [episodeUri, item]]);
  let empty = false;
  const fetch = offline(async url => {
    if (url.pathname === '/.well-known/did.json') {
      const publisher = 'did:web:' + url.hostname;
      if (publisher === did && time === now) time += 60001;
      return Response.json({ id: publisher, service: [
        { id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' },
      ] });
    }
    const rev = empty ? '3lqzxq7qgym2z' : '3lqzxq7qgyk2z';
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did: url.searchParams.get('did'), active: true, rev });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev, cid: testCid });
    if (url.pathname.endsWith('listRecords')) {
      const records = !empty && url.searchParams.get('repo') === did
        ? [{ uri: uri(mapping, 'one'), cid: await cid(claim), value: claim }] : [];
      return Response.json({ records });
    }
    const address = 'at://' + did + '/' + url.searchParams.get('collection') + '/' + url.searchParams.get('rkey');
    const value = values.get(address);
    return Response.json({ uri: address, cid: await cid(value), value });
  });
  const reader = createCatalogReader({ provider: createPdsProvider({ publishers: [other, did], fetch }), mappingPolicy: policy });
  assert.equal((await reader.resolveUrl(input)).reason, 'stale');
  empty = true;
  time = now;
  assert.equal((await reader.resolveUrl(input)).reason, 'stale');
});

test('a canonical share URL must identify the returned production and legacy mapping', async () => {
  const canonicalUrl = origin + '/shows/production-a/episodes/slug';
  assert.equal(normalizeUrl(canonicalUrl, [origin]), null);
  const direct = createCatalogReader({ episodeOrigins: [origin], provider: createPdsProvider({ publishers: [did],
    fetch: () => assert.fail('AppView-only share hints cannot trigger PDS discovery') }) });
  assert.equal((await direct.resolveUrl(canonicalUrl)).status, 'unresolved');
  const response = {
    mapping: { source: 'episode-page', externalId: 'old-id', episodeId: 'old-id', episodeUri,
      url: origin + '/episodes/old-id' },
    episode: { id: 'old-id', uri: episodeUri, canonicalUrl },
  };
  const reader = createCatalogReader({ episodeOrigins: [origin],
    provider: createAppViewProvider({ origin, fetch: offline(() => Response.json(response)) }) });
  assert.equal((await reader.resolveUrl(canonicalUrl + '?ref=test')).status, 'candidate');
  assert.equal((await reader.resolveUrl(canonicalUrl.replace('production-a', 'production-b'))).reason, 'unverified');
  response.mapping.url = origin + '/episodes/slug';
  assert.equal((await reader.resolveUrl(canonicalUrl)).reason, 'unverified');
});

test('custom providers must date negative coverage and cannot erase proven ambiguity', async t => {
  t.mock.method(Date, 'now', () => now);
  const a = envelope(uri(mapping, '1'), claim);
  const b = envelope(uri(mapping, '2'), { ...claim, episodeUri: uri(episode, 'a') });
  const bad = { ...envelope(uri(mapping, '3'), claim), cid: 'invalid' };
  const resolve = (records, observedAt) => memory({
    lookup: async () => ({ status: 'claims', records, observedAt, complete: true }),
  }).reader.resolveUrl(input);
  assert.equal((await resolve([])).reason, 'stale');
  assert.equal((await resolve([a])).reason, 'stale');
  assert.equal((await resolve([a, b, bad], now)).status, 'ambiguous');
  assert.equal((await resolve([a, b, a], now)).status, 'unavailable');
});

test('failure at a superseded revision cannot invalidate an overlapping newer scan', async () => {
  let rev = '3lqzxq7qgyk2z';
  const started = Promise.withResolvers();
  const resumeOld = Promise.withResolvers();
  const startedNew = Promise.withResolvers();
  const resumeNew = Promise.withResolvers();
  let first = true;
  const fetch = offline(async url => {
    if (url.pathname === '/.well-known/did.json') return Response.json({ id: did, service: [
      { id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' },
    ] });
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did, active: true, rev });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev, cid: testCid });
    if (first) {
      first = false;
      started.resolve();
      await resumeOld.promise;
    } else {
      startedNew.resolve();
      await resumeNew.promise;
    }
    return Response.json({ records: [] });
  });
  const reader = createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  const old = reader.resolveUrl(input);
  await started.promise;
  rev = '3lqzxq7qgym2z';
  const current = reader.resolveUrl(input);
  await startedNew.promise;
  resumeOld.resolve();
  assert.equal((await old).status, 'unavailable');
  resumeNew.resolve();
  assert.equal((await current).status, 'unresolved');
});

test('migration invalidates claims read at the previous publisher PDS', async () => {
  let moved = false;
  const fetch = offline(async url => {
    if (url.pathname === '/.well-known/did.json') return Response.json({
      id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer',
        serviceEndpoint: moved ? 'https://current.example' : 'https://previous.example' }],
    });
    const rev = url.hostname === 'current.example' ? '3lqzxq7qgym2z' : '3lqzxq7qgyk2z';
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did, active: true, rev });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev, cid: testCid });
    if (url.pathname.endsWith('listRecords')) {
      if (moved) return Response.json({ records: [] });
      moved = true;
      return Response.json({ records: [{ uri: uri(mapping, 'm'), cid: await cid(claim), value: claim }] });
    }
    throw new Error('A superseded mapping must not trigger a subject read on another PDS');
  });
  const reader = createCatalogReader({ provider: createPdsProvider({ publishers: [did], fetch }), mappingPolicy: policy });
  assert.equal((await reader.resolveUrl(input)).status, 'unavailable');
  assert.equal((await reader.resolveUrl(input)).status, 'unresolved');
});

test('a superseded PDS cannot establish record absence', async () => {
  let moved = false;
  const fetch = offline(async url => {
    if (url.pathname === '/.well-known/did.json') return Response.json({
      id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer',
        serviceEndpoint: moved ? 'https://current.example' : 'https://previous.example' }],
    });
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did, active: true, rev: '3lqzxq7qgyk2z' });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev: '3lqzxq7qgyk2z', cid: testCid });
    moved = true;
    return Response.json({ error: 'RecordNotFound' }, { status: 400 });
  });
  const reader = createCatalogReader({ provider: createPdsProvider({ fetch }) });
  assert.equal((await reader.getSubject(ref)).reason, 'stale');
  assert.equal((await reader.getSubject(ref)).status, 'not-found');
});

test('cross-catalog resolution rechecks the mapping authority after reading parents', async () => {
  const publisher = 'did:web:mapper.example';
  const parent = 'did:web:parent.example';
  const remoteSeries = seriesUri.replace(did, parent);
  const remoteSeason = seasonUri.replace(did, parent);
  const values = new Map([[remoteSeries, show], [remoteSeason, { ...group, seriesUri: remoteSeries }],
    [episodeUri, { ...item, seriesUri: remoteSeries, seasonUri: remoteSeason }]]);
  for (const change of ['move-during-scan', 'delete', 'move', 'episode', 'parent', 'edit', 'inactive', 'none']) {
    let changed = false;
    const fetch = offline(async url => {
      if (url.pathname === '/.well-known/did.json') {
        const owner = 'did:web:' + url.hostname;
        const serviceEndpoint = owner === did ? (changed && change === 'episode' ? 'https://moved.example' : 'https://catalog-pds.example')
          : owner === parent ? (changed && change === 'parent' ? 'https://moved.example' : 'https://parent-pds.example')
          : changed && change.startsWith('move') ? 'https://current.example' : 'https://previous.example';
        return Response.json({ id: owner, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint }] });
      }
      if (['catalog-pds.example', 'parent-pds.example'].includes(url.hostname)) {
        if (url.pathname.endsWith('getRepoStatus')) return Response.json({
          did: url.searchParams.get('did'), active: !(changed && change === 'inactive'),
          rev: changed && change === 'edit' ? '3lqzxq7qgym2z' : '3lqzxq7qgyk2z',
        });
        if (url.pathname.endsWith('getLatestCommit')) return Response.json({
          rev: changed && change === 'edit' ? '3lqzxq7qgym2z' : '3lqzxq7qgyk2z', cid: testCid,
        });
        const address = 'at://' + url.searchParams.get('repo') + '/' + url.searchParams.get('collection') + '/' + url.searchParams.get('rkey');
        const value = values.get(address);
        if (address === remoteSeason && change !== 'none') changed = true;
        return Response.json({ uri: address, cid: await cid(value), value });
      }
      const rev = changed && change === 'delete' ? '3lqzxq7qgym2z' : '3lqzxq7qgyk2z';
      if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did: publisher, active: true, rev });
      if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev, cid: testCid });
      assert.ok(url.pathname.endsWith('listRecords'));
      if (change === 'move-during-scan') changed = true;
      return Response.json({ records: [{ uri: uri(mapping, 'm').replace(did, publisher), cid: await cid(claim), value: claim }] });
    });
    const reader = createCatalogReader({ provider: createPdsProvider({ publishers: [publisher], fetch }),
      mappingPolicy: { trust: owner => owner === publisher, maxAgeMs: 60000 } });
    const result = await reader.resolveUrl(input);
    assert.equal(result.status, change === 'none' ? 'matched' : 'unavailable', change);
  }
});

test('custom providers can report a moved parent during resolution', async t => {
  t.mock.method(Date, 'now', () => now);
  const other = 'did:web:parent.example';
  const remote = seriesUri.replace(did, other);
  const records = [envelope(uri(mapping, 'm'), claim)];
  const moved = new Set();
  const { reader } = memory({
    lookup: async () => ({ status: 'claims', records, complete: true, observedAt: now }),
    async read({ uri }) {
      const parent = uri === remote;
      const value = parent ? show : { ...item, seriesUri: remote, seasonUri: undefined };
      return { status: 'record', record: { ...envelope(uri, value), publisherDid: parent ? other : did } };
    },
    supersededAuthorities: async () => moved,
  });
  assert.equal((await reader.resolveUrl(input)).status, 'matched');
  moved.add(other);
  assert.equal((await reader.resolveUrl(input)).reason, 'stale');
});

test('an independently proven conflict survives another publisher losing trust', async t => {
  t.mock.method(Date, 'now', () => now);
  const other = 'did:web:second.example';
  const revoked = 'did:web:removed.example';
  const allowed = new Set([did, other, revoked]);
  const records = [...allowed].map((publisherDid, i) => ({
    ...envelope(uri(mapping, 'm').replace(did, publisherDid), { ...claim, episodeUri: uri(episode, ['A', 'a', 'A'][i]) }),
    publisherDid,
  }));
  const { provider } = memory({ lookup: async () => ({ status: 'claims', records, complete: true, observedAt: now }) });
  const read = provider.read;
  provider.read = async ref => { allowed.delete(revoked); return read(ref); };
  const reader = createCatalogReader({ provider, mappingPolicy: { ...policy, trust: actor => allowed.has(actor) } });
  const result = await reader.resolveUrl(input);
  assert.equal(result.status, 'ambiguous');
  assert.deepEqual(result.claims.map(c => c.publisherDid), [did, other]);
});

test('only first-party legacy links bind the route slug to the episode ID', async () => {
  const reader = createCatalogReader({
    episodeOrigins: [origin, 'https://outside.example'],
    provider: createAppViewProvider({ origin, fetch: offline(url => Response.json({
      mapping: { url: url.searchParams.get('url'), source: 'episode-page', externalId: 'slug', episodeId: 'different', episodeUri },
      episode: { id: 'different', uri: episodeUri },
    })) }),
  });
  assert.equal((await reader.resolveUrl(origin + '/episodes/slug')).reason, 'unverified');
  assert.equal((await reader.resolveUrl('https://outside.example/episodes/slug')).status, 'candidate');
});

test('competing episodes share one observation of each common parent', async t => {
  t.mock.method(Date, 'now', () => now);
  const { provider, reader } = memory({
    lookup: async () => ({ status: 'claims', observedAt: now, complete: true, records: [
      envelope(uri(mapping, 'a'), claim),
      envelope(uri(mapping, 'b'), { ...claim, episodeUri: uri(episode, 'a') }),
    ] }),
  });
  const read = provider.read;
  const parents = [];
  provider.read = async target => {
    if (target.collection !== episode.$nsid) parents.push(target.uri);
    return read(target);
  };
  assert.equal((await reader.resolveUrl(input)).status, 'ambiguous');
  assert.deepEqual(parents, [seriesUri, seasonUri]);
});

test('a subject publisher retains deletion evidence even outside the mapping set', async () => {
  let rev = '3lqzxq7qgyk2z';
  let present = true;
  const fetch = offline(async url => {
    if (url.pathname === '/.well-known/did.json') return Response.json({ id: did, service: [
      { id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' },
    ] });
    if (url.pathname.endsWith('getRepoStatus')) return Response.json({ did, active: true, rev });
    if (url.pathname.endsWith('getLatestCommit')) return Response.json({ rev, cid: testCid });
    return present ? Response.json({ uri: seriesUri, cid: await cid(show), value: show })
      : Response.json({ error: 'RecordNotFound' }, { status: 400 });
  });
  const reader = createCatalogReader({ provider: createPdsProvider({ fetch }) });
  const read = () => reader.getSubject(parseSubjectUri(seriesUri).ref);
  assert.equal((await read()).status, 'found');
  present = false;
  rev = '3lqzxq7qgym2z';
  assert.equal((await read()).status, 'not-found');
  present = true;
  rev = '3lqzxq7qgyk2z';
  assert.equal((await read()).status, 'unavailable');
  rev = '3lqzxq7qgym2z';
  assert.equal((await read()).status, 'unavailable');
  rev = '3lqzxq7qgyn2z';
  assert.equal((await read()).status, 'found');
});
