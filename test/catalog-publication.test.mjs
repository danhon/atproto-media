import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogLexicons } from '../src/catalog-contract.mjs';
import { lexiconCollection, publishCatalog } from '../src/catalog-publication.mjs';
import { buildCatalogRecords } from '../src/media.mjs';
import { mediaCollections } from '../src/record-contract.mjs';

const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const anotherDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const handle = 'catalog.example.com';
const expectedPds = 'https://pds.example.com';
const publicOrigin = 'https://media.example.com';
const appPassword = 'fixture-app-password';
const accessJwt = 'fixture-access-token';
const firstCid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const secondCid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaai';
const thirdCid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaq';
const initialHead = { cid: firstCid, rev: '3jzfcijpj2z2a' };
const appliedHead = { cid: secondCid, rev: '3jzfcijpj2z2b' };
const concurrentHead = { cid: thirdCid, rev: '3jzfcijpj2z2c' };
const catalog = buildCatalogRecords({ catalogDid: did, publicOrigin });
const manifest = [
  ...catalogLexicons.map(schema => ({ collection: lexiconCollection, rkey: schema.id, record: { $type: lexiconCollection, ...schema } })),
  ...catalog,
];
const pathOf = ({ collection, rkey }) => `${collection}/${rkey}`;
const responseRecord = entry => ({ uri: `at://${did}/${pathOf(entry)}`, cid: firstCid, value: entry.record });
const missingRecord = () => Response.json({ error: 'RecordNotFound' }, { status: 400 });

function publicationFixture() {
  const calls = [];
  const records = new Map();
  const state = {
    head: initialHead,
    document: {
      id: did,
      alsoKnownAs: [`at://${handle}`],
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: expectedPds }],
    },
    handleDid: did,
    sessionDid: did,
    active: true,
  };
  const fetcher = async (raw, options) => {
    const url = new URL(raw);
    const method = url.pathname.split('/').at(-1);
    assert.equal(options.redirect, 'error');
    calls.push(method);

    if (url.origin === 'https://plc.directory') {
      assert.equal(method, did);
      assert.equal(options.body, undefined);
      return Response.json(state.document);
    }
    if (url.origin === 'https://public.api.bsky.app') {
      assert.equal(method, 'com.atproto.identity.resolveHandle');
      assert.equal(url.searchParams.get('handle'), handle);
      assert.equal(options.method, 'GET');
      assert.equal(options.headers.Authorization, undefined);
      return Response.json({ did: state.handleDid });
    }
    assert.equal(url.origin, expectedPds);
    if (method === 'com.atproto.server.createSession') {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, undefined);
      assert.deepEqual(JSON.parse(options.body), { identifier: did, password: appPassword });
      return Response.json({ did: state.sessionDid, accessJwt });
    }
    if (method === 'com.atproto.repo.applyWrites') {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, `Bearer ${accessJwt}`);
      const transaction = JSON.parse(options.body);
      assert.equal(transaction.repo, did);
      state.transaction = transaction;
      state.beforeApply?.();
      if (transaction.swapCommit !== state.head.cid) return Response.json({ error: 'InvalidSwap' }, { status: 400 });
      for (const write of transaction.writes) {
        assert.equal(write.$type, 'com.atproto.repo.applyWrites#create');
        assert.equal(records.has(pathOf(write)), false);
      }
      for (const write of transaction.writes) {
        records.set(pathOf(write), responseRecord({ ...write, record: write.value }));
      }
      state.head = appliedHead;
      if (state.afterApply) return state.afterApply();
      return Response.json({ commit: appliedHead });
    }

    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, undefined);
    if (method === 'com.atproto.repo.getRecord') {
      assert.equal(url.searchParams.get('repo'), did);
      const path = `${url.searchParams.get('collection')}/${url.searchParams.get('rkey')}`;
      assert.ok(manifest.some(entry => pathOf(entry) === path));
      state.beforeRead?.(path);
      return records.has(path) ? Response.json(records.get(path)) : missingRecord();
    }
    assert.equal(url.searchParams.get('did'), did);
    if (method === 'com.atproto.sync.getRepoStatus') return Response.json({ did, active: state.active, rev: state.head.rev });
    assert.equal(method, 'com.atproto.sync.getLatestCommit');
    return Response.json(state.head);
  };
  return {
    calls, records, state,
    dryRun: (changes = {}) => publishCatalog({ did, handle, expectedPds, publicOrigin, authorityDid: did, fetcher, ...changes }),
    apply: () => publishCatalog({ did, handle, expectedPds, publicOrigin, authorityDid: did, appPassword, fetcher }),
  };
}

test('catalog publication dry run reports the intended public records without credentials or mutations', async () => {
  const { calls, records, dryRun } = publicationFixture();
  const result = await dryRun();
  assert.deepEqual(result, {
    did, pds: expectedPds, schemas: 4, records: 38, manifestHash: result.manifestHash, missing: 42, status: 'dry-run',
  });
  assert.match(result.manifestHash, /^[a-f0-9]{64}$/);
  assert.equal(calls.filter(method => method === 'com.atproto.repo.getRecord').length, 42);
  assert.ok(!calls.some(method => /createSession|applyWrites/.test(method)));
  assert.equal(records.size, 0);
});

test('catalog publication creates only missing records in one swapped transaction, verifies them and is idempotent', async () => {
  const { calls, records, state, apply } = publicationFixture();
  const existing = responseRecord(manifest[0]);
  records.set(pathOf(manifest[0]), existing);
  const result = await apply();

  assert.equal(result.status, 'verified');
  assert.equal(result.created, manifest.length - 1);
  assert.equal(state.transaction.swapCommit, initialHead.cid);
  assert.deepEqual(state.transaction.writes.map(write => ({
    collection: write.collection, rkey: write.rkey, record: write.value,
  })), manifest.slice(1));
  assert.deepEqual(manifest.slice(0, 4).map(entry => entry.rkey), [
    mediaCollections.series, mediaCollections.season, mediaCollections.episode, mediaCollections.mapping,
  ]);
  assert.strictEqual(records.get(pathOf(manifest[0])), existing);
  assert.equal(calls.filter(method => method === 'com.atproto.repo.getRecord').length, manifest.length * 2);
  assert.equal(records.size, manifest.length);

  calls.length = 0;
  const repeated = await apply();
  assert.equal(repeated.status, 'verified');
  assert.equal(repeated.created, 0);
  assert.equal(repeated.manifestHash, result.manifestHash);
  assert.ok(!calls.some(method => /createSession|applyWrites/.test(method)));
});

test('catalog publication rejects conflicting values, provenance or commit changes before authenticating', async () => {
  const entry = catalog[0];
  const expected = responseRecord(entry);
  for (const conflicting of [
    { ...expected, value: { ...entry.record, title: 'A different title' } },
    { ...expected, uri: expected.uri.replace(did, anotherDid) },
    { ...expected, cid: 'invalid-cid' },
    null,
    false,
  ]) {
    const { calls, records, apply } = publicationFixture();
    records.set(pathOf(entry), conflicting);
    await assert.rejects(apply(), /(?:disagrees with the manifest|invalid record response)/i);
    assert.strictEqual(records.get(pathOf(entry)), conflicting);
    assert.ok(!calls.some(method => /createSession|applyWrites/.test(method)));
  }

  const { calls, state, apply } = publicationFixture();
  state.beforeRead = () => { state.head = concurrentHead; };
  await assert.rejects(apply(), /changed during the preflight/);
  assert.ok(!calls.some(method => /createSession|applyWrites/.test(method)));
});

test('catalog publication checks DNS authority, publisher DID, both handle claims, PDS and session identity', async () => {
  const authority = publicationFixture();
  await assert.rejects(authority.dryRun({ authorityDid: anotherDid }), /authority did not match/);
  assert.deepEqual(authority.calls, []);

  for (const arrange of [
    state => { state.document.id = anotherDid; },
    state => { state.document.alsoKnownAs = ['at://somebody-else.example.com']; },
    state => { state.document.alsoKnownAs = `https://other.example/?alias=at://${handle}`; },
    state => { state.document.service[0].serviceEndpoint = 'https://other-pds.example.com'; },
    state => { state.handleDid = anotherDid; },
    state => { state.active = false; },
  ]) {
    const { calls, state, apply } = publicationFixture();
    arrange(state);
    await assert.rejects(apply());
    assert.ok(!calls.some(method => /createSession|applyWrites/.test(method)));
  }

  const { calls, state, records, apply } = publicationFixture();
  state.sessionDid = anotherDid;
  await assert.rejects(apply(), /session for an unexpected account/);
  assert.equal(calls.at(-1), 'com.atproto.server.createSession');
  assert.equal(records.size, 0);
});

test('catalog publication never retries an invalid swap or overwrites a concurrent record', async () => {
  const { calls, records, state, apply } = publicationFixture();
  const entry = responseRecord(manifest[0]);
  state.beforeApply = () => {
    state.head = concurrentHead;
    records.set(pathOf(manifest[0]), entry);
  };
  await assert.rejects(apply(), /applyWrites failed with HTTP 400/);
  assert.equal(calls.filter(method => method === 'com.atproto.repo.applyWrites').length, 1);
  assert.equal(records.size, 1);
  assert.strictEqual(records.get(pathOf(manifest[0])), entry);
});

test('catalog publication reports uncertainty when the PDS commit response is lost and never blindly retries', async () => {
  const { calls, records, state, apply, dryRun } = publicationFixture();
  state.afterApply = () => { throw new Error('Fixture connection closed after the commit'); };
  await assert.rejects(apply(), /connection closed/);
  assert.equal(calls.filter(method => method === 'com.atproto.repo.applyWrites').length, 1);
  assert.equal(records.size, manifest.length);
  assert.equal((await dryRun()).missing, 0);
});

test('catalog publication verifies exact stored values before reporting success', async () => {
  const { calls, records, state, apply } = publicationFixture();
  const entry = manifest.at(-1);
  state.afterApply = () => {
    const stored = records.get(pathOf(entry));
    records.set(pathOf(entry), { ...stored, value: { ...stored.value, externalId: 'unexpected' } });
    return Response.json({ commit: appliedHead });
  };

  await assert.rejects(apply(), /disagrees with the manifest/);
  assert.equal(calls.filter(method => method === 'com.atproto.repo.applyWrites').length, 1);
});

test('catalog publication detects a commit change during exact manifest verification', async () => {
  const { calls, records, state, apply } = publicationFixture();
  let firstPostflightRead;
  state.beforeRead = path => {
    if (state.head !== appliedHead) return;
    if (!firstPostflightRead) {
      firstPostflightRead = path;
      return;
    }
    records.delete(firstPostflightRead);
    state.head = concurrentHead;
  };
  await assert.rejects(apply(), /(?:changed|could not be confirmed).*(?:verif|preflight|dry run)/i);
  assert.equal(records.size, manifest.length - 1);
  assert.equal(calls.filter(method => method === 'com.atproto.repo.applyWrites').length, 1);
});
