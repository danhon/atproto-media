import assert from 'node:assert/strict';
import test from 'node:test';
import { createMappingDirectory } from '../src/mapping-directory.mjs';
import { mediaCollections } from '../src/record-contract.mjs';

const first = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const second = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const other = 'did:plc:cccccccccccccccccccccccc';
const firstRevision = '3jzfcijpj2z2a';
const nextRevision = '3jzfcijpj2z2b';
const newerRevision = '3jzfcijpj2z2c';
const firstCid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const nextCid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaai';
const originalUrl = 'https://www.imdb.com/title/tt28704625/?ref_=pilot';
const subject = `at://${first}/${mediaCollections.episode}/73-yards`;
const otherSubject = `at://${second}/${mediaCollections.episode}/a-different-episode`;
const unavailable = { available: false, claims: [] };

function mapping(publisherDid, { key = 'imdb', cid = firstCid, ...changes } = {}) {
  return {
    uri: `at://${publisherDid}/${mediaCollections.mapping}/${key}`,
    cid,
    value: {
      $type: mediaCollections.mapping,
      source: 'imdb',
      externalId: 'tt28704625',
      url: originalUrl,
      episodeUri: subject,
      ...changes,
    },
  };
}

function provider(did, records = [mapping(did)]) {
  return { did, records, rev: firstRevision, cid: firstCid, active: true };
}

function fixture(...providers) {
  let timestamp = 100;
  const calls = [];
  const fetcher = async (raw, options) => {
    const url = new URL(raw);
    assert.equal(options.redirect, 'error');
    const method = url.pathname.split('/').at(-1);
    if (url.hostname === 'plc.directory') {
      const state = providers.find(({ did }) => did === method);
      if (!state) return Response.json({}, { status: 404 });
      calls.push({ did: state.did, method: 'resolve' });
      return Response.json({
        id: state.did,
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: `https://${state.did.slice(8)}.example` }],
      });
    }

    const did = url.searchParams.get('did') ?? url.searchParams.get('repo');
    const state = providers.find(provider => provider.did === did);
    assert.equal(url.origin, `https://${state.did.slice(8)}.example`);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, undefined);
    const cursor = url.searchParams.get('cursor');
    calls.push({ did, method, cursor });
    if (method === 'com.atproto.sync.getRepoStatus') return Response.json({ did, active: state.active, rev: state.rev });
    if (method === 'com.atproto.sync.getLatestCommit') return Response.json({ rev: state.rev, cid: state.cid });

    assert.equal(method, 'com.atproto.repo.listRecords');
    assert.equal(url.searchParams.get('collection'), mediaCollections.mapping);
    if (state.failList) return Response.json({}, { status: 503 });
    const limit = Number(url.searchParams.get('limit'));
    assert.ok(limit > 0 && limit <= 100);
    const start = cursor ? Number(cursor) : 0;
    const records = state.records.slice(start, start + limit);
    state.afterList?.();
    return Response.json({ records, cursor: records.length ? String(start + records.length) : undefined });
  };

  return {
    calls,
    advance(ms) { timestamp += ms; },
    directory(publisherDids = providers.map(({ did }) => did), ttl = 60_000) {
      return createMappingDirectory(publisherDids, { fetcher, now: () => timestamp, ttl });
    },
  };
}

test('trusted mapping snapshots share a refresh and observe edits and deletions within sixty seconds', async () => {
  const state = provider(first);
  const { advance, calls, directory } = fixture(state);
  const { current } = directory([first, first], 90_000);
  const [initial, concurrent] = await Promise.all([current(), current()]);
  assert.deepEqual(initial, concurrent);
  assert.deepEqual(initial, { available: true, claims: [{
    uri: state.records[0].uri,
    cid: firstCid,
    rev: firstRevision,
    publisherDid: first,
    source: 'imdb',
    externalId: 'tt28704625',
    url: originalUrl,
    episodeUri: subject,
  }] });
  assert.equal(calls.filter(({ method }) => method === 'resolve').length, 1);

  state.records = [mapping(first, { episodeUri: otherSubject, cid: nextCid })];
  state.rev = nextRevision;
  state.cid = nextCid;
  advance(59_999);
  assert.deepEqual(await current(), initial);
  advance(1);
  const edited = await current();
  assert.equal(edited.claims[0].uri, initial.claims[0].uri);
  assert.equal(edited.claims[0].episodeUri, otherSubject);
  assert.equal(edited.claims[0].cid, nextCid);
  assert.equal(edited.claims[0].rev, nextRevision);

  state.records = [];
  state.rev = newerRevision;
  advance(60_000);
  assert.deepEqual(await current(), { available: true, claims: [] });
});

test('trusted snapshots omit invalid claims and stay unavailable while any configured publisher cannot be verified', async () => {
  const a = provider(first, [
    mapping(first),
    mapping(first, { key: 'bad-url', url: 'https://www.imdb.com/title/tt1111111/' }),
    mapping(first, { key: 'claimant', $type: mediaCollections.episode }),
  ]);
  const b = provider(second, [mapping(second, { episodeUri: otherSubject })]);
  const { advance, calls, directory } = fixture(a, b, provider(other));
  const { current } = directory([first, second], 20);
  const firstSnapshot = await current();
  assert.equal(firstSnapshot.available, true);
  assert.deepEqual(firstSnapshot.claims.map(({ publisherDid, episodeUri }) => [publisherDid, episodeUri]), [
    [first, subject],
    [second, otherSubject],
  ]);
  assert.ok(calls.every(({ did }) => did !== other));

  b.active = false;
  advance(20);
  assert.deepEqual(await current(), unavailable);
  b.active = true;
  b.failList = true;
  advance(20);
  assert.deepEqual(await current(), unavailable);
  b.failList = false;
  advance(20);
  assert.deepEqual(await current(), firstSnapshot);
});

test('older and inconsistent publisher heads leave the snapshot unavailable until the current revision stabilizes', async () => {
  const state = provider(first);
  const { advance, directory } = fixture(state);
  const { current } = directory([first], 20);
  assert.equal((await current()).available, true);

  state.rev = nextRevision;
  state.afterList = () => {
    state.rev = newerRevision;
    state.cid = nextCid;
  };
  advance(20);
  assert.deepEqual(await current(), unavailable);
  delete state.afterList;

  state.rev = nextRevision;
  advance(20);
  assert.deepEqual(await current(), unavailable);

  state.rev = newerRevision;
  state.cid = firstCid;
  advance(20);
  assert.deepEqual(await current(), unavailable);

  state.cid = nextCid;
  advance(20);
  const restored = await current();
  assert.equal(restored.available, true);
  assert.equal(restored.claims[0].rev, newerRevision);
});

test('mapping snapshots bound pagination and require record envelopes from the configured repository', async () => {
  const records = Array.from({ length: 1500 }, (_, index) => mapping(first, { key: `mapping-${index}` }));
  const state = provider(first, records);
  const { directory } = fixture(state);
  const { current } = directory([first], 0);
  assert.equal((await current()).claims.length, 1500);

  state.records = [...records, mapping(first)];
  assert.deepEqual(await current(), unavailable);
  state.records = [mapping(second)];
  assert.deepEqual(await current(), unavailable);
  state.records = [mapping(first, { cid: 'invalid' })];
  assert.deepEqual(await current(), unavailable);
});
