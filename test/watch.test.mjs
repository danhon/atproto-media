import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { WATCH_COLLECTION, WATCH_SPACE } from '../src/atproto.mjs';
import { mediaCollections } from '../src/record-contract.mjs';
import { personalWatch } from '../src/watch.mjs';

const viewer = { did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa' };
const otherDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const episode = `at://${otherDid}/${mediaCollections.episode}/Case-Sensitive`;
const media = { episode: { uri: episode } };
const space = `at:space/${viewer.did}/${WATCH_SPACE}/self`;
const rkey = createHash('sha256').update(episode, 'utf8').digest('hex');
const uri = `${space}/${viewer.did}/${WATCH_COLLECTION}/${rkey}`;
const cid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const policy = { $type: 'com.atproto.personalspace.policy' };
const value = { $type: WATCH_COLLECTION, episode, watchedAt: '2026-12-04T00:00:00Z' };
const failure = (error, status = 400) => Response.json({ error }, { status });

function fixture(respond, agentDid = viewer.did) {
  const methods = [];
  return {
    methods,
    client: {
      async restore(did) {
        assert.equal(did, viewer.did);
        return {
          did: agentDid,
          async fetchHandler(raw, init) {
            assert.equal(init.redirect, 'error');
            const url = new URL(raw, 'https://pds.example.com');
            assert.equal(url.origin, 'https://pds.example.com');
            assert.match(url.pathname, /^\/xrpc\/com\.atproto\.space\./);
            const method = url.pathname.split('.').at(-1);
            methods.push(method);
            const input = init.body ? JSON.parse(init.body) : Object.fromEntries(url.searchParams);
            if (method === 'getSpace') assert.equal(input.space, space);
            if (['createRecord', 'getRecord', 'deleteRecord'].includes(method)) {
              assert.equal(input.space, space);
              assert.equal(input.repo, viewer.did);
              assert.equal(input.collection, WATCH_COLLECTION);
              assert.equal(input.rkey, rkey);
            }
            return respond(method, input);
          },
        };
      },
    },
  };
}

test('private watch initializes on an explicit mark and preserves the first timestamp through another client’s mark', async () => {
  let hasSpace = false;
  let record;
  const pds = (method, input) => {
    if (method === 'getSpace') return hasSpace ? Response.json({ space, policy }) : failure('SpaceNotFound');
    if (method === 'createSpace') {
      assert.deepEqual(input, { spaceType: WATCH_SPACE, skey: 'self', policy });
      hasSpace = true;
      return Response.json({ space });
    }
    if (method === 'getRecord') return record ? Response.json({ uri, cid, value: record }) : failure('RecordNotFound');
    if (method === 'createRecord') {
      if (record) return failure('RecordAlreadyExists');
      assert.equal(input.record.episode, episode);
      assert.equal(input.record.$type, WATCH_COLLECTION);
      assert.ok(Number.isFinite(Date.parse(input.record.watchedAt)));
      record = input.record;
      return Response.json({ uri, cid });
    }
    if (method === 'deleteRecord') {
      record = undefined;
      return Response.json({});
    }
    assert.fail(`Unexpected request ${method}`);
  };
  const first = fixture(pds);
  await assert.rejects(personalWatch.get(viewer, media, first.client), { name: 'WatchSpaceUnconfirmedError' });
  await assert.rejects(personalWatch.set(viewer, media, false, first.client), { name: 'WatchSpaceUnconfirmedError' });
  assert.deepEqual(first.methods, ['getSpace', 'getSpace']);
  await personalWatch.set(viewer, media, true, first.client);
  assert.deepEqual(first.methods.slice(2), ['getSpace', 'createSpace', 'getSpace', 'createRecord']);

  const second = fixture(pds);
  const initialRecord = record;
  assert.equal(await personalWatch.get(viewer, media, second.client), true);
  await personalWatch.set(viewer, media, true, second.client);
  assert.strictEqual(record, initialRecord);
  await personalWatch.set(viewer, media, false, second.client);
  assert.equal(await personalWatch.get(viewer, media, first.client), false);
});

test('watch rejects noncanonical subjects before restoring a session and rejects a different session owner', async () => {
  const invalidSubjects = [
    `at://viewer.example.com/${mediaCollections.episode}/Case-Sensitive`,
    episode.replace('/Case-Sensitive', ''),
    `${episode}#/title`,
    episode.replace(mediaCollections.episode, mediaCollections.series),
    `at:space/${otherDid}/com.example.space/self/${otherDid}/${mediaCollections.episode}/Case-Sensitive`,
    undefined,
  ];
  const client = { restore() { assert.fail('Restored a session for an invalid subject'); } };
  for (const candidate of invalidSubjects) {
    await assert.rejects(personalWatch.get(viewer, { episode: { uri: candidate } }, client), /canonical episode AT URI/);
  }
  const wrongOwner = fixture(() => assert.fail('Requested private data for a different owner'), otherDid);
  await assert.rejects(personalWatch.set(viewer, media, true, wrongOwner.client), /session owner/);
});

test('watch refuses to read or modify an unverified Space', async () => {
  const cases = [
    () => Response.json({ space: space.replace(viewer.did, otherDid), policy }),
    () => Response.json({ space, policy: { $type: 'com.atproto.memberspace.policy', publicRead: true } }),
    () => failure('NotAuthorized', 403),
    () => failure('SpaceNotFound', 403),
    () => failure('SpaceNotFound', 500),
    () => failure('MethodNotImplemented', 501),
    () => { throw new DOMException('Fixture timed out', 'TimeoutError'); },
  ];
  for (const respond of cases) {
    const { client, methods } = fixture(respond);
    await assert.rejects(personalWatch.get(viewer, media, client));
    await assert.rejects(personalWatch.set(viewer, media, true, client));
    await assert.rejects(personalWatch.set(viewer, media, false, client));
    assert.deepEqual(methods, ['getSpace', 'getSpace', 'getSpace']);
  }
});

test('watch rechecks the policy after another client wins Space creation', async () => {
  let creationRaced = false;
  const { client, methods } = fixture(method => {
    if (method === 'getSpace') {
      return creationRaced
        ? Response.json({ space, policy: { $type: 'com.atproto.memberspace.policy', publicRead: true } })
        : failure('SpaceNotFound');
    }
    if (method === 'createSpace') {
      creationRaced = true;
      return failure('SpaceAlreadyExists');
    }
    assert.fail(`Unexpected request ${method}`);
  });
  const pending = [];
  await assert.rejects(personalWatch.set(viewer, media, true, client, value => pending.push(value)), /Personal Space policy/);
  assert.deepEqual(methods, ['getSpace', 'createSpace', 'getSpace']);
  assert.deepEqual(pending, [true, false]);
});

test('watch reads and clears reject a record with the wrong identity or payload', async () => {
  const cases = [
    { uri: uri.replace('/self/', '/another-key/'), cid, value },
    { uri: `${space}/${otherDid}/${WATCH_COLLECTION}/${rkey}`, cid, value },
    { uri: uri.replace(`/${WATCH_COLLECTION}/`, '/com.example.record/'), cid, value },
    { uri: uri.replace(rkey, 'different-key'), cid, value },
    { uri, cid, value: { ...value, episode: `${episode}-different` } },
    { uri, cid, value: { ...value, watchedAt: 'yesterday' } },
  ];
  for (const corruptRecord of cases) {
    const { client, methods } = fixture(method => {
      if (method === 'getSpace') return Response.json({ space, policy });
      if (method === 'getRecord') return Response.json(corruptRecord);
      assert.fail(`Unexpected request ${method}`);
    });
    await assert.rejects(personalWatch.get(viewer, media, client));
    await assert.rejects(personalWatch.set(viewer, media, false, client));
    assert.deepEqual(methods, ['getSpace', 'getRecord', 'getSpace', 'getRecord']);
  }
});

test('watch rejects a mark with mismatched write provenance and a mark that races against a clear', async () => {
  const mismatched = fixture(method => {
    if (method === 'getSpace') return Response.json({ space, policy });
    if (method === 'createRecord') return Response.json({ uri: uri.replace(viewer.did, otherDid), cid });
    assert.fail(`Unexpected request ${method}`);
  });
  await assert.rejects(personalWatch.set(viewer, media, true, mismatched.client), /record address/);
  assert.deepEqual(mismatched.methods, ['getSpace', 'createRecord']);

  const cleared = fixture(method => {
    if (method === 'getSpace') return Response.json({ space, policy });
    if (method === 'createRecord') return failure('RecordAlreadyExists');
    if (method === 'getRecord') return failure('RecordNotFound');
    assert.fail(`Unexpected request ${method}`);
  });
  await assert.rejects(personalWatch.set(viewer, media, true, cleared.client), /changed while marking/);
  assert.deepEqual(cleared.methods, ['getSpace', 'createRecord', 'getSpace', 'getRecord']);
});

test('watch clear requires delete authorization even for an absent row and propagates uncertain writes', async () => {
  for (const error of ['SpaceNotFound', 'NotAuthorized', 'RecordNotFound']) {
    const { client, methods } = fixture(method => {
      if (method === 'getSpace') return Response.json({ space, policy });
      if (method === 'getRecord') return failure('RecordNotFound');
      if (method === 'deleteRecord') return failure(error);
      assert.fail(`Unexpected request ${method}`);
    });
    assert.equal(await personalWatch.get(viewer, media, client), false);
    await assert.rejects(personalWatch.set(viewer, media, false, client), { error });
    assert.deepEqual(methods, ['getSpace', 'getRecord', 'getSpace', 'getRecord', 'deleteRecord']);
  }

  const { client, methods } = fixture(method => {
    if (method === 'getSpace') return Response.json({ space, policy });
    if (method === 'getRecord') return failure('SpaceNotFound');
    assert.fail(`Unexpected request ${method}`);
  });
  await assert.rejects(personalWatch.get(viewer, media, client), { error: 'SpaceNotFound' });
  await assert.rejects(personalWatch.set(viewer, media, false, client), { error: 'SpaceNotFound' });
  assert.deepEqual(methods, ['getSpace', 'getRecord', 'getSpace', 'getRecord']);
});
