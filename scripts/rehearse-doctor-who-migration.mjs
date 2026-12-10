import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { cidForLex, isStringFormat } from '@atproto/lex';
import { LexiconIterableIndexer, LexiconSchemaBuilder } from '@atproto/lex-document';
import { createCatalogBrowser } from '../src/catalog-browser.mjs';
import { catalogLexicons, validateCatalogGraph, validateCatalogRecord } from '../src/catalog-contract.mjs';
import { createMappingDirectory } from '../src/mapping-directory.mjs';
import { readRepositoryHead, repoRequest, resolveHandleDid, resolvePublisher } from '../src/publisher-repo.mjs';
import { isCalendarDate, lexiconCollection, mediaCollections, parsePublicRecordUri } from '../src/record-contract.mjs';
import { createEpisodeServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';

const publisher = 'did:plc:3hadxdhrffrhzzbgki2tqty5';
const publicOrigin = 'https://media.experiments.verylittlegravitas.com';
const productionKey = 'doctor-who-2024';
const specialKey = 'doctor-who-2024-tvmaze-2956383';
const episodePath = `/episodes/${specialKey}`;
const episodeUrl = publicOrigin + episodePath;
const bbcUrl = 'https://www.bbc.co.uk/programmes/m0026d24';
const playerUrl = 'https://www.bbc.co.uk/iplayer/episode/m0026d24';
const storyUrl = 'https://www.doctorwho.tv/stories/joy-to-the-world';
const tvmazeUrl = 'https://www.tvmaze.com/episodes/2956383/doctor-who-s01-special-joy-to-the-world';
const productionSource = 'https://www.tvmaze.com/shows/72724/doctor-who';
const productionContext = 'https://bad-wolf.com/productions/doctor-who-14/';
const draft = 'com.verylittlegravitas.media.rehearsal.subject';
const atUri = (collection, key) => `at://${publisher}/${collection}/${key}`;
const showUri = atUri(mediaCollections.series, productionKey);
const specialUri = atUri(mediaCollections.episode, specialKey);
const targetShowUri = atUri(draft, productionKey);
const targetSpecialUri = atUri(draft, specialKey);
const bbcUri = atUri(mediaCollections.mapping, 'bbc-ec44e81ffcdfce5b23ce71d6');
const schemaUris = [mediaCollections.series, mediaCollections.episode].map(id => atUri(lexiconCollection, id));
const legacyUris = [showUri, specialUri, bbcUri, ...schemaUris];
const targetUris = [targetShowUri, targetSpecialUri];

// This draft is an offline research input and has no published schema record.
const targetSchema = {
  lexicon: 1,
  id: draft,
  defs: {
    main: {
      type: 'record',
      key: 'any',
      record: {
        type: 'object',
        required: ['kind', 'label', 'legacy', 'evidence'],
        properties: {
          kind: { type: 'string', enum: ['production', 'special'] },
          label: { type: 'string', minLength: 1, maxLength: 512 },
          description: { type: 'string', maxLength: 3000 },
          production: { type: 'string', format: 'at-uri' },
          firstAiredOn: { type: 'string', minLength: 10, maxLength: 10 },
          legacy: { type: 'ref', ref: '#legacyRef' },
          evidence: { type: 'array', minLength: 1, items: { type: 'string', format: 'uri' } },
        },
      },
    },
    legacyRef: {
      type: 'object',
      required: ['uri', 'cid', 'relation'],
      properties: {
        uri: { type: 'string', format: 'at-uri' },
        cid: { type: 'string', format: 'cid' },
        relation: { type: 'string', const: 'same-subject' },
      },
    },
  },
};
const validators = await LexiconSchemaBuilder.buildAll(new LexiconIterableIndexer([targetSchema]));
const targetValidator = validators.get(`${draft}#main`);
const targetSchemaCid = String(await cidForLex(targetSchema));

function publicGet(url, options) {
  assert.equal(options?.method ?? 'GET', 'GET');
  assert.equal(new URL(url).protocol, 'https:');
  const headers = new Headers(options?.headers);
  assert.equal(headers.has('Authorization') || headers.has('Cookie'), false);
  return fetch(url, { ...options, headers, redirect: options?.redirect ?? 'error', method: 'GET', credentials: 'omit',
    cache: 'no-store', signal: options?.signal ?? AbortSignal.timeout(15000) });
}

async function getRecord(fetcher, origin, uri, allowMissing = false) {
  const { did, collection, rkey } = parsePublicRecordUri(uri);
  const record = await repoRequest(fetcher, origin, 'com.atproto.repo.getRecord', {
    query: { repo: did, collection, rkey }, allowMissing,
  });
  if (record === undefined && allowMissing) return undefined;
  assert.equal(record.uri, uri);
  assert.equal(String(await cidForLex(record.value)), record.cid, `Record content CID must match ${uri}`);
  return record;
}

async function readLive() {
  const { origin, claimedHandle } = await resolvePublisher(publisher, publicGet);
  assert.equal(claimedHandle, 'media.verylittlegravitas.com');
  assert.equal(await resolveHandleDid(claimedHandle, publicGet), publisher);
  const head = await readRepositoryHead(publisher, origin, publicGet);
  const [legacy, targets, draftSchema] = await Promise.all([
    Promise.all(legacyUris.map(uri => getRecord(publicGet, origin, uri))),
    Promise.all(targetUris.map(uri => getRecord(publicGet, origin, uri, true))),
    getRecord(publicGet, origin, atUri(lexiconCollection, draft), true),
  ]);
  assert.deepEqual(await readRepositoryHead(publisher, origin, publicGet), head);
  assert.deepEqual(targets, [undefined, undefined]);
  assert.equal(draftSchema, undefined);
  for (const { value: { $type, ...schema } } of legacy.slice(3)) {
    assert.equal($type, lexiconCollection);
    assert.deepEqual(schema, catalogLexicons.find(candidate => candidate.id === schema.id));
  }
  validateCatalogGraph(new Map(legacy.slice(0, 3).map(({ uri, value }) => [uri, value])));
  const records = Object.fromEntries(legacy.map(record => [record.uri, record]));
  assert.equal(records[showUri].value.title, 'Doctor Who');
  assert.equal(records[specialUri].value.title, 'Joy to the World');
  assert.equal(records[specialUri].value.airDate, '2024-12-25');
  const mapping = records[bbcUri].value;
  assert.equal(mapping.url, bbcUrl);
  assert.equal(mapping.episodeUri, specialUri);
  return { origin, head, records };
}

async function checkWeb(get) {
  const { episode } = await (await get('/api' + episodePath)).json();
  const canonicalPath = episode.canonicalPath ?? episodePath;
  if (canonicalPath !== episodePath) {
    const alias = await get(episodePath, { redirect: 'manual' });
    assert.equal(alias.status, 308);
    assert.equal(alias.headers.get('location'), canonicalPath);
  }
  const links = [[episodeUrl, 'episode-page'], [bbcUrl, 'bbc'], [playerUrl, 'bbc']];
  const requests = [
    ['/catalog/show/' + productionKey, showUri],
    ['/catalog/episode/' + specialKey, specialUri],
    [canonicalPath, `<link rel="canonical" href="${publicOrigin}${canonicalPath}">`],
    ['/api' + episodePath, null],
    ...links.map(([url, source]) => [`/api/resolve?${new URLSearchParams({ url })}`, source]),
    ...[storyUrl, tvmazeUrl].map(url => [`/api/resolve?${new URLSearchParams({ url })}`, 'unresolved']),
  ];
  return Promise.all(requests.map(async ([path, expected], index) => {
    const response = await get(path);
    assert.equal(response.status, expected === 'unresolved' ? 404 : 200, path);
    if (index < 3) assert.ok((await response.text()).includes(expected), path);
    else if (expected === 'unresolved') assert.deepEqual(await response.json(), { status: 'unresolved' });
    else {
      const data = await response.json();
      assert.equal(data.episode.uri, specialUri, path);
      assert.equal(data.episode.seriesUri, showUri, path);
      assert.equal(data.episode.kind, 'special', path);
      if (expected === null) assert.equal(data.season, null);
      else {
        assert.equal(data.mapping.episodeUri, specialUri, path);
        assert.equal(data.mapping.source, expected, path);
        if (expected === 'bbc') assert.equal(data.mapping.uri, bbcUri, path);
      }
    }
    return { path, status: response.status };
  }));
}

async function verifyProviderLink() {
  const response = await publicGet('https://api.tvmaze.com/episodes/2956383?embed=show');
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.url, tvmazeUrl);
  assert.equal(data.type, 'significant_special');
  assert.equal(data.airdate, '2024-12-25');
  assert.equal(data._embedded.show.url, productionSource);
}

async function plan(records, source) {
  const operations = [];
  const conflicts = [];
  const retained = [];
  for (const [index, sourceUri] of [showUri, specialUri].entries()) {
    const current = records[sourceUri];
    const pinned = source[sourceUri];
    const uri = targetUris[index];
    if (current?.cid !== pinned.cid) {
      conflicts.push({ reason: 'stale-source', source: sourceUri, expected: pinned.cid, actual: current?.cid ?? null });
      continue;
    }
    const special = index === 1;
    const { $type, title, description, seriesUri, airDate, ...additional } = current.value;
    if (!isDeepStrictEqual(current, pinned) || Object.keys(additional).length
      || (special ? seriesUri !== showUri || !isCalendarDate(airDate) : seriesUri !== undefined || airDate !== undefined)) {
      conflicts.push({ reason: 'unsupported-source', source: sourceUri });
      continue;
    }
    const value = {
      $type: draft,
      kind: special ? 'special' : 'production',
      label: title,
      ...(description === undefined ? {} : { description }),
      ...(special ? { production: targetShowUri, firstAiredOn: airDate } : {}),
      legacy: { uri: sourceUri, cid: current.cid, relation: 'same-subject' },
      evidence: special ? [bbcUrl, storyUrl, tvmazeUrl] : [productionSource, productionContext],
    };
    assert.ok(targetValidator.safeParse(value).success, `Draft validation failed for ${uri}`);
    assert.equal(targetValidator.safeParse(current.value).success, false);
    assert.throws(() => validateCatalogRecord(sourceUri, value), TypeError);
    const target = { uri, cid: String(await cidForLex(value)), value };
    const existing = records[uri];
    const entry = { sourceSchema: source[atUri(lexiconCollection, $type)].cid, targetSchema: targetSchemaCid, target, losses: [] };
    if (!existing) operations.push({ operation: 'create', ...entry });
    else if (isDeepStrictEqual(existing, target)) retained.push(uri);
    else conflicts.push({ reason: 'target-conflict', target: uri, expected: target.cid, actual: existing.cid });
  }
  return { operations, conflicts, retained };
}

const readFixture = async path => JSON.parse(await readFile(path, 'utf8'));
const writeFixture = (path, records) => writeFile(path, `${JSON.stringify(records, null, 2)}\n`, { mode: 0o600 });

async function applyFixture(path, initial, source) {
  const records = await readFixture(path);
  const current = await plan(records, source);
  assert.deepEqual(current.conflicts, [], 'Local fixture has conflicting records');
  assert.deepEqual(current, initial, 'Local fixture has changed since planning');
  if (current.operations.length === 0) return 0;
  const next = { ...records, ...Object.fromEntries(current.operations.map(({ target }) => [target.uri, target])) };
  assert.equal((await plan(next, source)).operations.length, 0);
  await writeFixture(`${path}.next`, next);
  await rename(`${path}.next`, path);
  return current.operations.length;
}

function fixtureFetch(path, { origin, head }) {
  return async (input, options) => {
    assert.equal(options?.method ?? 'GET', 'GET');
    const url = new URL(input);
    if (url.href === `https://plc.directory/${publisher}`) {
      return Response.json({ id: publisher, alsoKnownAs: ['at://media.verylittlegravitas.com'],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: origin }] });
    }
    assert.equal(url.origin, origin);
    if (url.pathname === '/xrpc/com.atproto.sync.getLatestCommit') return Response.json(head);
    if (url.pathname === '/xrpc/com.atproto.sync.getRepoStatus') {
      return Response.json({ did: publisher, active: true, rev: head.rev });
    }
    const records = await readFixture(path);
    const collection = url.searchParams.get('collection');
    assert.equal(url.searchParams.get('repo'), publisher);
    if (url.pathname === '/xrpc/com.atproto.repo.listRecords') {
      return Response.json({ records: Object.values(records).filter(({ value }) => value.$type === collection) });
    }
    assert.equal(url.pathname, '/xrpc/com.atproto.repo.getRecord');
    const record = records[atUri(collection, url.searchParams.get('rkey'))];
    return record ? Response.json(record) : Response.json({ error: 'RecordNotFound' }, { status: 400 });
  };
}

async function checkLocal(path, live) {
  const fetcher = fixtureFetch(path, live);
  for (const uri of legacyUris) assert.deepEqual(await getRecord(fetcher, live.origin, uri), live.records[uri]);
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const postUri = `at://${did}/app.bsky.feed.post/rehearsal`;
  const url = `https://bsky.app/profile/${did}/post/rehearsal`;
  const author = { did, handle: 'rehearsal.example', labels: [] };
  const text = `Joy to the World ${episodeUrl}`;
  const record = { $type: 'app.bsky.feed.post', text, createdAt: '2024-12-25T18:00:00Z', facets: [{
    index: { byteStart: Buffer.byteLength('Joy to the World '), byteEnd: Buffer.byteLength(text) },
    features: [{ $type: 'app.bsky.richtext.facet#link', uri: episodeUrl }],
  }] };
  async function fetchPost(input) {
    const request = new URL(input);
    assert.equal(request.origin, 'https://public.api.bsky.app');
    if (request.pathname === '/xrpc/app.bsky.actor.getProfile') {
      assert.equal(request.searchParams.get('actor'), did);
      return Response.json(author);
    }
    assert.equal(request.pathname, '/xrpc/app.bsky.feed.getPosts');
    assert.equal(request.searchParams.get('uris'), postUri);
    return Response.json({ posts: [{ uri: postUri, author, record, labels: [] }] });
  }

  const store = openStore(':memory:');
  store.set(`mentions:${specialKey}`, postUri, { key: postUri, url, status: 'listed' });
  const server = createEpisodeServer({ store, origin: publicOrigin, catalogDid: publisher,
    catalogBrowser: createCatalogBrowser(publisher, { fetcher }),
    mappingDirectory: createMappingDirectory([publisher], { fetcher }), mappingPublisherDids: [publisher],
    fetchImpl: fetchPost, staticInspector: async () => false });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const get = (route, options) => fetch(`http://127.0.0.1:${server.address().port}${route}`, options);
  try {
    const routes = await checkWeb(get);
    assert.ok((await (await get(episodePath)).text()).includes(`href="${url}"`), 'Existing post link remains attached');
    return routes;
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
  }
}

async function checkConflicts(path, before, source, initial) {
  const edited = { ...before[specialUri], value: { ...before[specialUri].value, description: 'Concurrent fixture edit' } };
  edited.cid = String(await cidForLex(edited.value));
  const divergent = structuredClone(initial.operations[1].target);
  divergent.value.label = 'Unrelated fixture value';
  divergent.cid = String(await cidForLex(divergent.value));
  for (const [reason, subject] of [['stale-source', edited], ['target-conflict', divergent]]) {
    const state = { ...before, [subject.uri]: subject };
    await writeFixture(path, state);
    const current = await plan(state, source);
    assert.deepEqual(current.conflicts.map(conflict => conflict.reason), [reason]);
    await assert.rejects(applyFixture(path, initial, source), /conflicting records/);
    assert.deepEqual(await readFixture(path), state);
    console.log(JSON.stringify({ phase: 'conflict', conflicts: current.conflicts, writes: 0 }));
  }
}

const [liveBefore, publicRoutes] = await Promise.all([
  readLive(), checkWeb((path, options) => publicGet(publicOrigin + path, options)), verifyProviderLink(),
]);
console.log(JSON.stringify({ phase: 'live-before', head: liveBefore.head,
  records: Object.values(liveBefore.records).map(({ uri, cid }) => ({ uri, cid })), routes: publicRoutes }));

const temp = await mkdtemp(join(tmpdir(), 'doctor-who-migration-'));
const fixture = join(temp, 'catalog.json');
try {
  const { records } = liveBefore;
  await writeFixture(fixture, records);
  const before = await checkLocal(fixture, liveBefore);
  const first = await plan(await readFixture(fixture), records);
  assert.equal(first.operations.length, 2);
  assert.deepEqual(first.conflicts, []);
  console.log(JSON.stringify({ phase: 'first-plan', ...first }));
  assert.equal(await applyFixture(fixture, first, records), 2);
  const reread = await readFixture(fixture);
  for (const { target } of first.operations) {
    assert.deepEqual(await getRecord(fixtureFetch(fixture, liveBefore), liveBefore.origin, target.uri), target);
  }
  assert.equal(reread[targetSpecialUri].value.production, reread[targetShowUri].uri);
  const after = await checkLocal(fixture, liveBefore);
  assert.deepEqual(after, before);
  console.log(JSON.stringify({ phase: 'local-verified', created: 2, changedLegacy: 0, routes: after, fixturePost: 'attached before and after' }));
  const second = await plan(reread, records);
  assert.equal(second.retained.length, 2);
  assert.deepEqual(second.operations, []);
  assert.deepEqual(second.conflicts, []);
  assert.equal(await applyFixture(fixture, second, records), 0);
  assert.deepEqual(await readFixture(fixture), reread);
  console.log(JSON.stringify({ phase: 'second-plan', ...second }));
  await checkConflicts(join(temp, 'conflict.json'), records, records, first);
} finally {
  await rm(temp, { recursive: true });
}

const [liveAfter, afterRoutes] = await Promise.all([readLive(), checkWeb((path, options) => publicGet(publicOrigin + path, options))]);
assert.deepEqual(liveAfter.records, liveBefore.records);
assert.deepEqual(afterRoutes, publicRoutes);
console.log(JSON.stringify({ phase: 'live-after', head: liveAfter.head, targets: 'absent', legacyChanged: 0, routesChanged: 0 }));
