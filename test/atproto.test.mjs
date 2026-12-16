import assert from 'node:assert/strict';
import test from 'node:test';
import { JoseKey, NodeOAuthClient } from '@atproto/oauth-client-node';
import { XrpcResponseError } from '@atproto/lex';
import { memberspace } from '@atproto/lex-space';
import { buildAtproto, WATCH_COLLECTION, WATCH_SPACE } from '../src/atproto.mjs';
import { createPilotMedia } from '../src/media.mjs';
import { openStore } from '../src/store.mjs';
import { personalWatch } from '../src/watch.mjs';
import { clubPostCollection, clubSpaceType, createClubSpace } from '../src/club-space.mjs';

const TEST_DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const media = createPilotMedia({ catalogDid: TEST_DID, publicOrigin: 'https://pilot.example.com' });

test('OAuth publishes only the public ES256 key and requests a personal watch Space', async t => {
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const store = openStore(':memory:');
  t.after(() => store.close());
  const at = await buildAtproto({ origin: 'https://pilot.example.com', privateJwk: JSON.stringify(key.privateJwk), store, watchSupport: personalWatch });
  assert.equal(at.clientMetadata.client_id, 'https://pilot.example.com/oauth-client-metadata.json');
  assert.deepEqual(at.clientMetadata.redirect_uris, ['https://pilot.example.com/oauth/callback']);
  const watchScope = at.scope.split(' ').find(scope => scope.startsWith(`space:${WATCH_SPACE}?`));
  const grant = new URLSearchParams(watchScope?.split('?')[1]);
  assert.deepEqual([...grant], [
    ['authority', 'self'], ['skey', 'self'], ['collection', WATCH_COLLECTION],
    ['action', 'read_self'], ['action', 'create'], ['action', 'delete'], ['manage', 'create'],
  ]);
  assert.equal(at.jwks.keys[0].kid, 'test-key');
  assert.ok(!Object.hasOwn(at.jwks.keys[0], 'd'));
});

test('the watch check uses a different OAuth client and only read and clear permissions', async t => {
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const store = openStore(':memory:');
  t.after(() => store.close());
  const watchCheck = await buildAtproto({ origin: 'https://pilot.example.com', privateJwk: JSON.stringify(key.privateJwk), store, watchCheck: true });
  assert.equal(watchCheck.clientMetadata.client_id, 'https://pilot.example.com/watch-check/oauth-client-metadata.json');
  assert.deepEqual(watchCheck.clientMetadata.redirect_uris, ['https://pilot.example.com/watch-check/oauth/callback']);
  assert.equal(watchCheck.clientMetadata.jwks_uri, 'https://pilot.example.com/.well-known/jwks.json');
  assert.equal(watchCheck.scope, `atproto space:${WATCH_SPACE}?authority=self&skey=self&collection=${WATCH_COLLECTION}&action=read_self&action=delete`);
});

test('the club OAuth client scopes member and host access to the one Space', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const { clientMetadata, memberScope, hostScope, matchesBrowserState } = await buildAtproto({
    origin: 'https://pilot.example.com', privateJwk: JSON.stringify(key.privateJwk), store, clubAuthority: TEST_DID,
  });
  assert.equal(clientMetadata.client_id, 'https://pilot.example.com/clubs/neuromancer/oauth-client-metadata.json');
  assert.deepEqual(clientMetadata.redirect_uris, ['https://pilot.example.com/clubs/neuromancer/oauth/callback']);
  for (const [scope, authority, manage] of [[memberScope, TEST_DID, []], [hostScope, 'self', ['create', 'update']]]) {
    assert.ok(scope.startsWith(`atproto space:${clubSpaceType}?`));
    const permission = new URLSearchParams(scope.split('?')[1]);
    assert.equal(permission.get('skey'), 'neuromancer');
    assert.equal(permission.get('authority'), authority);
    assert.equal(permission.get('collection'), clubPostCollection);
    assert.deepEqual(permission.getAll('action'), ['read', 'create']);
    assert.deepEqual(permission.getAll('manage'), manage);
  }
  store.set('club-oauth-state', 'sdk-nonce', { appState: 'browser-id' });
  store.set('club-oauth-state', 'expired-sdk-nonce', { appState: 'browser-id' }, Date.now() - 1000);
  store.set('watch-check-oauth-state', 'other-client-nonce', { appState: 'browser-id' });
  assert.equal(await matchesBrowserState('sdk-nonce', 'browser-id'), true);
  assert.equal(await matchesBrowserState('sdk-nonce', 'other-browser'), false);
  assert.equal(await matchesBrowserState('expired-sdk-nonce', 'browser-id'), false);
  assert.equal(await matchesBrowserState('other-client-nonce', 'browser-id'), false);
});

test('a hosted club OAuth client is restricted to its Space and uses separate callback state', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const origin = 'https://pilot.example.com';
  const path = '/clubs/c-12345678901234567890123456789012';
  const at = await buildAtproto({ origin, privateJwk: JSON.stringify(key.privateJwk), store, clubAuthority: TEST_DID,
    hostedClub: { path, key: 'club-12345678901234567890123456789012' } });
  assert.equal(at.clientMetadata.client_id, origin + path + '/oauth-client-metadata.json');
  assert.deepEqual(at.clientMetadata.redirect_uris, [origin + path + '/oauth/callback']);
  for (const [scope, authority, manage] of [[at.hostScope, 'self', ['create', 'update']], [at.memberScope, TEST_DID, []]]) {
    const grant = new URLSearchParams(scope.split('?')[1]);
    assert.equal(grant.get('skey'), 'club-12345678901234567890123456789012');
    assert.equal(grant.get('authority'), authority);
    assert.deepEqual(grant.getAll('manage'), manage);
  }
  store.set('club-oauth-state', 'other-club-nonce', { appState: 'browser-id' });
  assert.equal(await at.matchesBrowserState('other-club-nonce', 'browser-id'), false);
});

test('TV Club account sign-in has its own identity-only OAuth client and callback state', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const origin = 'https://tvclub.example.com';
  const settings = { origin, privateJwk: JSON.stringify(key.privateJwk), store };
  const account = await buildAtproto({ ...settings, clubAccount: true });
  const club = await buildAtproto({ ...settings, clubAuthority: TEST_DID, separateClubOrigin: true });
  assert.equal(account.clientMetadata.client_id, `${origin}/account/oauth-client-metadata.json`);
  assert.equal(account.clientMetadata.client_name, 'TV Club');
  assert.deepEqual(account.clientMetadata.redirect_uris, [`${origin}/account/oauth/callback`]);
  assert.equal(account.clientMetadata.scope, 'atproto');
  assert.equal(account.scope, 'atproto');
  assert.equal(account.memberScope, null);
  assert.equal(account.hostScope, null);
  store.set('tvclub-account-oauth-state', 'account-nonce', { appState: 'browser-id' });
  store.set('tvclub-oauth-state', 'club-nonce', { appState: 'browser-id' });
  assert.equal(await account.matchesBrowserState('account-nonce', 'browser-id'), true);
  assert.equal(await account.matchesBrowserState('club-nonce', 'browser-id'), false);
  assert.equal(await club.matchesBrowserState('account-nonce', 'browser-id'), false);

  store.set('tvclub-account-oauth-session', TEST_DID, { tokenSet: { sub: TEST_DID, scope: 'atproto' } });
  assert.equal(await club.clubGrant(TEST_DID), undefined);
});

test('TV Club identity exchanges revoke their temporary credentials without writing them to SQLite', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const account = await buildAtproto({ origin: 'https://tvclub.example.com', privateJwk: JSON.stringify(key.privateJwk),
    store, clubAccount: true });
  const otherDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const revoked = [];
  const credential = did => ({ dpopKey: key, tokenSet: { sub: did, scope: 'atproto', access_token: `access-${did}` } });
  t.mock.method(NodeOAuthClient.prototype, 'callback', async function(params) {
    const did = params.get('did');
    assert.equal(await this.sessionGetter.getStored(did), undefined);
    await this.sessionGetter.setStored(did, credential(did));
    return { state: 'browser', session: { did, signOut: async () => {
      const stored = await this.sessionGetter.getStored(did);
      if (stored?.tokenSet.access_token === `access-${did}`) revoked.push(did);
      await this.sessionGetter.delStored(did);
    } } };
  });

  // Direct base-client storage is also memory-only. Its session is invisible to callbacks.
  await account.client.sessionGetter.setStored(TEST_DID, credential(TEST_DID));
  for (const did of [TEST_DID, otherDid, TEST_DID]) {
    assert.deepEqual(await account.completeAccountCallback(new URLSearchParams({ did })), { state: 'browser', did });
    assert.equal(store.get('tvclub-account-oauth-session', did), undefined);
  }
  assert.deepEqual(revoked, [TEST_DID, otherDid, TEST_DID]);
});

test('PDS covers add read access for members and reserve private and public publication for the host', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const options = { origin: 'https://tvclub.example.com', privateJwk: JSON.stringify(key.privateJwk), store, clubAuthority: TEST_DID };
  const previous = await buildAtproto(options);
  const client = await buildAtproto({ ...options, pdsCovers: true });
  const space = `space:${clubSpaceType}?skey=neuromancer&collection=com.verylittlegravitas.media.clubcover&authority=`;
  const member = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  assert.equal(client.memberScope, `${previous.memberScope} ${space}${encodeURIComponent(TEST_DID)}&action=read`);
  assert.equal(client.hostScope, `${previous.hostScope} ${space}self&action=read_self&action=create blob:image/jpeg repo:com.verylittlegravitas.media.clubpubliccover?action=create&action=delete`);
  assert.equal((await buildAtproto({ ...options, pdsCovers: true, clubAccount: true })).scope, 'atproto');
  for (const [did, role] of [[member, 'member'], [TEST_DID, 'host']]) {
    const save = scope => store.set('club-oauth-session', did, { tokenSet: { sub: did, scope } });
    save(previous[role + 'Scope']);
    assert.equal(await client.clubGrant(did), undefined);
    assert.equal(await previous.clubGrant(did), role);
    save(client[role + 'Scope'].replace('skey=neuromancer&collection=com.verylittlegravitas.media.clubcover', 'skey=another&collection=com.verylittlegravitas.media.clubcover'));
    assert.equal(await client.clubGrant(did), undefined);
    save(client[role + 'Scope'].replace('action=create&action=delete', 'action=delete&action=create'));
    assert.equal(await client.clubGrant(did), role);
  }
});

test('TV Club classifies the stored grant for the exact club and actor', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const member = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const clubKey = 'club-12345678901234567890123456789012';
  const namespace = `hosted-club-oauth:${clubKey}-session`;
  const club = await buildAtproto({ origin: 'https://tvclub.example.com', privateJwk: JSON.stringify(key.privateJwk),
    store, clubAuthority: TEST_DID, hostedClub: { path: '/clubs/c-12345678901234567890123456789012', key: clubKey } });
  const save = (did, scope, sub = did) => store.set(namespace, did, { tokenSet: { sub, scope } });
  const hostScope = `space:${clubSpaceType}?manage=update&action=create&authority=self&skey=${clubKey}&manage=create&collection=${clubPostCollection}&action=read atproto`;

  assert.equal(typeof club.clubGrant, 'function');
  assert.equal(await club.clubGrant(member), undefined);
  save(TEST_DID, hostScope);
  save(member, club.memberScope);
  assert.equal(await club.clubGrant(TEST_DID), 'host');
  assert.equal(await club.clubGrant(member), 'member');

  for (const wrongScope of ['atproto', club.memberScope.replace(clubKey, 'another-club'),
    club.memberScope.replace(clubPostCollection, WATCH_COLLECTION), club.memberScope.replace(TEST_DID.replaceAll(':', '%3A'), 'self'),
    club.memberScope.replace('&action=create', ''), `${club.memberScope}&skey=other`]) {
    save(member, wrongScope);
    assert.equal(await club.clubGrant(member), undefined, wrongScope);
  }
  save(member, club.memberScope, TEST_DID);
  assert.equal(await club.clubGrant(member), undefined);
  save(member, hostScope);
  assert.equal(await club.clubGrant(member), undefined);
  save(TEST_DID, hostScope.replace('&manage=create', ''));
  assert.equal(await club.clubGrant(TEST_DID), 'member');

  store.delete(namespace, TEST_DID);
  assert.equal(await club.clubGrant(TEST_DID), undefined);
});

test('a club OAuth callback stages its token until the browser commit accepts it', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const club = await buildAtproto({ origin: 'https://tvclub.example.com', privateJwk: JSON.stringify(key.privateJwk),
    store, clubAuthority: TEST_DID, separateClubOrigin: true });
  const namespace = 'tvclub-oauth-session';
  const previous = { dpopJwk: key.privateJwk, tokenSet: { sub: TEST_DID, scope: club.hostScope, access_token: 'prior' } };
  store.set(namespace, TEST_DID, previous);

  const revoked = [];
  const oldTokenCleanedUp = Promise.withResolvers();
  t.mock.method(NodeOAuthClient.prototype, 'revoke', async function(did) {
    const stored = await this.sessionGetter.getStored(did);
    if (!stored) return;
    revoked.push(stored.tokenSet.access_token);
    await this.sessionGetter.delStored(did);
    if (stored.tokenSet.access_token === 'prior') oldTokenCleanedUp.resolve();
  });
  t.mock.method(NodeOAuthClient.prototype, 'callback', async function(params) {
    const token = params.get('token');
    // Model the SDK callback's unconditional pre-install revocation.
    await this.revoke(TEST_DID);
    assert.deepEqual(store.get(namespace, TEST_DID), previous);
    await this.sessionGetter.setStored(TEST_DID, { dpopKey: key, tokenSet: {
      sub: TEST_DID, scope: token === 'under-scoped' ? club.memberScope : club.hostScope, access_token: token,
    } });
    return { state: 'browser', session: { did: TEST_DID, signOut: () => this.revoke(TEST_DID) } };
  });
  const complete = (token, commit) => club.completeClubCallback(new URLSearchParams({ token }), {
    expectedDid: TEST_DID, intent: 'host', commit,
  });

  assert.equal(await complete('refused', () => undefined), undefined);
  assert.deepEqual(store.get(namespace, TEST_DID), previous);
  assert.equal(await club.completeClubCallback(new URLSearchParams({ token: 'legacy-refused' }), {
    intent: 'member', commit: () => undefined,
  }), undefined);
  assert.deepEqual(store.get(namespace, TEST_DID), previous);
  await assert.rejects(complete('under-scoped', () => assert.fail('under-scoped grants must never be committed')), /permissions/i);
  assert.deepEqual(store.get(namespace, TEST_DID), previous);
  const result = await complete('accepted', (candidate, install) => {
    assert.equal(candidate.state, 'browser');
    assert.deepEqual(store.get(namespace, TEST_DID), previous);
    return { previous: install() };
  });
  assert.equal(result.session.did, TEST_DID);
  assert.equal(store.get(namespace, TEST_DID).tokenSet.access_token, 'accepted');
  await oldTokenCleanedUp.promise;
  assert.deepEqual(revoked, ['refused', 'legacy-refused', 'under-scoped', 'prior']);
});

test('club Space requires current access before displaying topic records or writing', async () => {
  const author = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  let denial;
  let hostDenial = false;
  let exists = false;
  let onRoster = true;
  let cursor;
  let writes = 0;
  const candidate = { valid: true, collection: clubPostCollection, rkey: '3jzfcijpj2z2a',
    value: { topic: 'episode-1', text: 'In the first episode only', createdAt: '2027-01-22T18:00:00Z' } };
  const club = createClubSpace({ authority: TEST_DID, oauth: { client: {
    restore: async did => ({ did, async fetchHandler(path) {
      if (hostDenial) return Response.json({ error: 'NotAuthorized' }, { status: 403 });
      if (String(path).includes('/com.atproto.memberspace.listMembers')) {
        assert.equal(did, TEST_DID);
        return Response.json({ members: onRoster ? [memberspace.defs.member.$build({ did: author, read: true, write: true })] : [] });
      }
      return exists ? Response.json({ space: club.uri, policy: memberspace.policy.$build({
        publicRead: false, publicWrite: false, publishMembers: false,
      }) }) : Response.json({ error: 'SpaceNotFound' }, { status: 404 });
    } }),
  } },
    openSpace: (schema, ref, { agent }) => ({
      uri: ref.toString(),
      async listWriters() {
        if (denial) throw new XrpcResponseError('com.atproto.space.listWriters', new Response(null, { status: 403 }), {
          encoding: 'application/json', body: { error: denial, message: 'Reader denied' },
        });
        return { body: { repos: [{ $type: 'com.atproto.space.defs#repoWrite', repo: author },
          { $type: 'com.atproto.space.defs#repoRemoved', repo: TEST_DID }] } };
      },
      async list(collection, { repo }) {
        assert.equal(repo, author);
        assert.equal(collection, clubPostCollection);
        return { cursor, records: [candidate, { ...candidate, value: { ...candidate.value, topic: 'episode-2' } }] };
      },
      async create(record) {
        assert.equal(record.topic, 'kickoff-v2');
        writes++;
        return { uri: `${ref}/${agent.did}/${clubPostCollection}/3jzfcijpj2z2a` };
      },
    }),
  });
  assert.deepEqual(await club.read(TEST_DID), { state: 'setup' });
  exists = true;
  assert.deepEqual(await club.read(TEST_DID), { state: 'ready', canPost: true });
  assert.equal(await club.canReadClubProfiles(TEST_DID), true);
  assert.equal(await club.canReadClubProfiles(author), true);
  onRoster = false;
  assert.deepEqual(await club.read(author), { state: 'invitation' });
  assert.equal(await club.canReadClubProfiles(author), false);
  await assert.rejects(club.post(author, 'kickoff', 'A fixture message'), /invitation/i);
  hostDenial = true;
  assert.deepEqual(await club.read(TEST_DID), { state: 'reauthorize' });
  hostDenial = false;
  onRoster = true;
  const posts = [{ ...candidate.value, author, uri: `${club.uri}/${author}/${clubPostCollection}/${candidate.rkey}` }];
  assert.deepEqual(await club.read(author, 'episode-1'), { state: 'ready', canPost: true, posts, partial: false });
  cursor = 'more';
  assert.deepEqual(await club.read(author, 'episode-1'), { state: 'ready', canPost: true, posts, partial: true });
  await club.post(author, 'kickoff', 'Ready to watch');
  denial = 'AppNotAuthorized';
  assert.deepEqual(await club.read(author, 'episode-1'), { state: 'reauthorize' });
  denial = 'SpaceNotFound';
  assert.deepEqual(await club.read(author, 'episode-1'), { state: 'invitation' });
  await assert.rejects(club.post(author, 'kickoff', 'Can I still write?'), /Reader denied/);
  assert.equal(writes, 1);
});

function nativeReactionFixture() {
  const reactionUri = `at://${TEST_DID}/com.verylittlegravitas.media.reply/native-one`;
  const profileUri = `at://${TEST_DID}/app.bsky.actor.profile/self`;
  const initialReaction = {
    $type: 'com.verylittlegravitas.media.reply',
    episode: media.episode.uri,
    text: 'Public reaction',
    createdAt: '2026-12-04T18:00:00Z',
  };
  const initialProfile = {
    $type: 'app.bsky.actor.profile',
    labels: { $type: 'com.atproto.label.defs#selfLabels', values: [] },
  };
  const fixture = {
    entry: { key: 'native-one', uri: reactionUri, did: TEST_DID },
    repo: { did: TEST_DID, active: true },
    profile: { uri: profileUri, value: initialProfile },
    reaction: { uri: reactionUri, value: initialReaction },
    identity: async () => Response.json({ did: TEST_DID, pds: 'https://pds.example.com', handle: 'viewer.example.com' }),
    async pdsFetch(raw, init) {
      assert.equal(init.redirect, 'error');
      const url = new URL(raw);
      assert.equal(url.origin, 'https://pds.example.com');
      if (url.pathname === '/xrpc/com.atproto.sync.getRepoStatus') return Response.json(fixture.repo);
      const record = url.searchParams.get('collection') === 'app.bsky.actor.profile' ? fixture.profile : fixture.reaction;
      return record ? Response.json(record) : Response.json({ error: 'RecordNotFound' }, { status: 400 });
    },
  };
  return fixture;
}

test('native reactions use the publishing PDS and follow current author and record availability', async () => {
  const { readPublicReaction } = await import('../src/public-reaction.mjs');
  const fixture = nativeReactionFixture();
  const read = () => readPublicReaction(fixture.entry, media.episode, fixture.identity, fixture.pdsFetch);
  assert.equal((await read()).text, 'Public reaction');
  fixture.profile.value.labels.values = [{ val: '!no-unauthenticated' }];
  assert.equal(await read(), null);
  fixture.profile.value.labels.values = [];
  fixture.repo = { did: TEST_DID, active: false, status: 'deactivated' };
  assert.equal(await read(), null);
  fixture.repo = { did: TEST_DID, active: true };
  fixture.profile = null;
  assert.equal(await read(), null);

  const deleted = nativeReactionFixture();
  deleted.reaction = null;
  assert.equal(await readPublicReaction(deleted.entry, media.episode, deleted.identity, deleted.pdsFetch), null);
});

test('native reactions require canonical provenance from the current publishing PDS', async () => {
  const { readPublicReaction } = await import('../src/public-reaction.mjs');
  const foreignDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  for (const change of [
    ({ entry }) => { entry.uri = entry.uri.replace(TEST_DID, foreignDid); },
    ({ entry }) => { entry.uri = entry.uri.replace('at://', 'at://viewer.example/'); },
    ({ entry }) => { entry.uri = entry.uri.replace('.reply/', '.episode/'); },
    ({ reaction }) => { reaction.uri += '#text'; },
    ({ profile }) => { profile.uri = profile.uri.replace(TEST_DID, foreignDid); },
    ({ profile }) => { profile.value.$type = 'app.bsky.feed.post'; },
    ({ repo }) => { repo.did = foreignDid; },
  ]) {
    const fixture = nativeReactionFixture();
    change(fixture);
    assert.equal(await readPublicReaction(fixture.entry, media.episode, fixture.identity, fixture.pdsFetch), null);
  }
});

test('native reactions validate graphemes, bytes, timestamp, and exact canonical episode reference', async () => {
  const { readPublicReaction } = await import('../src/public-reaction.mjs');
  const fixture = nativeReactionFixture();
  const original = fixture.reaction.value;
  const read = (episode = media.episode) => readPublicReaction(fixture.entry, episode, fixture.identity, fixture.pdsFetch);
  for (const value of [
    { text: 'a'.repeat(1001) },
    { text: 'á\u0301'.repeat(999) + '🤍' + '\u0301' },
    { text: ' \n ' },
    { createdAt: 'yesterday' },
    { createdAt: '2026-12-04' },
    { createdAt: undefined },
    { episode: media.episode.uri.replace('/doctor-who-2024-73-yards', '/another-episode') },
  ]) {
    fixture.reaction.value = { ...original, ...value };
    assert.equal(await read(), null);
  }
  const handleSubject = media.episode.uri.replace(TEST_DID, 'catalog.example');
  fixture.reaction.value = { ...original, episode: handleSubject };
  assert.equal(await read({ uri: handleSubject }), null);
  const text = 'e\u0301'.repeat(1000);
  fixture.reaction.value = { ...original, text };
  assert.equal((await read()).text, text);
});
