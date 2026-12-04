import assert from 'node:assert/strict';
import test from 'node:test';
import { JoseKey } from '@atproto/oauth-client-node';
import { buildAtproto, WATCH_COLLECTION, WATCH_SPACE } from '../src/atproto.mjs';
import { createPilotMedia } from '../src/media.mjs';
import { openStore } from '../src/store.mjs';
import { personalWatch } from '../src/watch.mjs';

const TEST_DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const media = createPilotMedia({ catalogDid: TEST_DID, publicOrigin: 'https://pilot.example.com' });

test('OAuth publishes only the public ES256 key and requests a personal watch Space', async t => {
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const store = openStore(':memory:');
  t.after(() => store.close());
  const at = await buildAtproto({ origin: 'https://pilot.example.com', privateJwk: JSON.stringify(key.privateJwk), store, watchSupport: personalWatch });
  assert.equal(at.clientMetadata.client_id, 'https://pilot.example.com/oauth-client-metadata.json');
  assert.deepEqual(at.clientMetadata.redirect_uris, ['https://pilot.example.com/oauth/callback']);
  assert.match(at.scope, /space:com\.danhon\.atprotomedia\.watchspace\?authority=self/);
  assert.equal(at.jwks.keys[0].kid, 'test-key');
  assert.ok(!Object.hasOwn(at.jwks.keys[0], 'd'));
});

test('portable watch writes target the personal Space on the signed-in account’s PDS', async () => {
  const methods = [];
  let hasSpace = false;
  const viewer = { did: TEST_DID };
  const client = {
    async restore(did) {
      assert.equal(did, TEST_DID);
      return {
        did,
        async fetchHandler(raw, init) {
          const url = new URL(raw, 'https://pds.example.com');
          const method = url.pathname.split('/').at(-1);
          methods.push(method);
          const body = init.body ? JSON.parse(init.body) : null;
          if (method === 'com.atproto.space.createSpace') {
            hasSpace = true;
            assert.equal(body.spaceType, WATCH_SPACE);
            assert.equal(body.policy.$type, 'com.atproto.personalspace.policy');
            return Response.json({ space: `at:space/${did}/${WATCH_SPACE}/self` });
          }
          if (method === 'com.atproto.space.putRecord' && !hasSpace) {
            return Response.json({ error: 'SpaceNotFound' }, { status: 400 });
          }
          if (method === 'com.atproto.space.putRecord') {
            assert.equal(body.repo, did);
            assert.equal(body.collection, WATCH_COLLECTION);
            assert.equal(body.record.episode, media.episode.uri);
            return Response.json({
              uri: `at:space/${did}/${WATCH_SPACE}/self/${did}/${WATCH_COLLECTION}/${body.rkey}`,
              cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            });
          }
          assert.fail(`Unexpected request ${method}`);
        },
      };
    },
  };
  await personalWatch.set(viewer, media, true, client);
  assert.deepEqual(methods, ['com.atproto.space.putRecord', 'com.atproto.space.createSpace', 'com.atproto.space.putRecord']);
});

test('native reactions use the publishing PDS and follow the current author visibility label', async () => {
  const { readPublicReaction } = await import('../src/public-reaction.mjs');
  const { REPLY_COLLECTION } = await import('../src/atproto.mjs');
  const reactionUri = `at://${TEST_DID}/${REPLY_COLLECTION}/native-one`;
  const entry = { key: 'native-one', uri: reactionUri, did: TEST_DID };
  const identity = async () => Response.json({ did: TEST_DID, pds: 'https://pds.example.com', handle: 'viewer.example.com' });
  let visibility = [];
  let present = true;
  const publishingPds = async (raw, init) => {
    assert.equal(init.redirect, 'error');
    const url = new URL(raw);
    assert.equal(url.origin, 'https://pds.example.com');
    if (url.searchParams.get('collection') === 'app.bsky.actor.profile') {
      return Response.json({ uri: `at://${TEST_DID}/app.bsky.actor.profile/self`, value: { labels: { values: visibility } } });
    }
    if (!present) return Response.json({ error: 'RecordNotFound' }, { status: 400 });
    return Response.json({ uri: reactionUri, value: { $type: REPLY_COLLECTION, episode: media.episode.uri, text: 'Public reaction' } });
  };
  assert.equal((await readPublicReaction(entry, media.episode, identity, publishingPds)).text, 'Public reaction');
  visibility = [{ val: '!no-unauthenticated' }];
  assert.equal(await readPublicReaction(entry, media.episode, identity, publishingPds), null);
  visibility = [];
  present = false;
  assert.equal(await readPublicReaction(entry, media.episode, identity, publishingPds), null);
});
