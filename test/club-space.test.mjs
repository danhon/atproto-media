import assert from 'node:assert/strict';
import test from 'node:test';
import { XrpcResponseError } from '@atproto/lex';
import { clubPostCollection, createClubSpace, verifiedClubHandle, verifiedInviteAccount } from '../src/club-space.mjs';
import { clubPostKey, clubThreadPage, clubThreads, clubThreadView } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';
import { renderClub } from '../src/club.mjs';

const authority = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const member = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const earlierKey = '2222222222223';
const newerKey = '2222222222224';
const createdKey = '2222222222225';
const privatePolicy = { $type: 'com.atproto.memberspace.policy', publicRead: false, publicWrite: false, publishMembers: false };
const invitedMember = { $type: 'com.atproto.memberspace.defs#member', did: member, read: true, write: true };
const spaceUri = `at:space/${authority}/com.verylittlegravitas.media.clubspace/neuromancer`;

function clubOauth({ getSpace = () => Response.json({ space: spaceUri, policy: privatePolicy }),
  listMembers = () => Response.json({ members: [invitedMember] }),
  putMembers,
} = {}) {
  return { client: { restore: async did => ({ did, async fetchHandler(path, options) {
    assert.equal(did, authority);
    const { pathname, searchParams } = new URL(path, 'https://host.example');
    if (pathname === '/xrpc/com.atproto.memberspace.putMembers') {
      const body = JSON.parse(options.body);
      assert.equal(body.space, spaceUri);
      return putMembers(body.members);
    }
    assert.equal(searchParams.get('space'), spaceUri);
    if (pathname === '/xrpc/com.atproto.space.getSpace') return getSpace();
    if (pathname === '/xrpc/com.atproto.memberspace.listMembers') return listMembers(searchParams.get('cursor'));
    assert.fail(`Unexpected authority request ${pathname}`);
  } }) } };
}

test('host invites by handle require the first valid claim and the same DID in both directions', async () => {
  const handle = 'member.example.com';
  const claim = 'at://Member.Example.COM';
  const writes = [];
  let forwardDid = member;
  let aliases = ['https://profile.example/', 'at://invalid', 'at://other.example.com/path', claim];
  let docDid = member;
  const identityFetch = async raw => {
    const url = new URL(raw);
    if (url.origin === 'https://public.api.bsky.app') {
      assert.equal(url.pathname, '/xrpc/com.atproto.identity.resolveHandle');
      assert.equal(url.searchParams.get('handle'), handle);
      return Response.json({ did: forwardDid });
    }
    assert.equal(url.href, `https://plc.directory/${member}`);
    return Response.json({ id: docDid, alsoKnownAs: aliases,
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://member-pds.example.com' }] });
  };
  const service = createClubSpace({ authority, identityFetch, openSpace() { return {}; },
    oauth: clubOauth({ putMembers(members) { writes.push(members); return new Response(null); } }),
  });
  const signal = AbortSignal.timeout(5000);
  assert.equal(await verifiedInviteAccount(handle.toUpperCase(), signal, identityFetch), member);
  assert.equal(await verifiedClubHandle(member, signal, identityFetch), handle);
  await service.member(authority, handle.toUpperCase(), true);
  assert.deepEqual(writes, [[invitedMember]]);

  for (aliases of [
    ['at://previous.example.com', claim],
    [`at://${handle}/episode`],
    [null, claim],
    `at://${handle}`,
    undefined,
  ]) {
    await assert.rejects(verifiedInviteAccount(handle, signal, identityFetch), /does not match/);
    await assert.rejects(service.member(authority, handle, true), /does not match/);
  }
  assert.equal(await verifiedClubHandle(member, signal, identityFetch), undefined);
  assert.equal(await verifiedInviteAccount(member, signal, identityFetch), member);
  await service.member(authority, member, true);
  assert.deepEqual(writes, [[invitedMember], [invitedMember]]);

  aliases = [claim];
  forwardDid = authority;
  assert.equal(await verifiedClubHandle(member, signal, identityFetch), undefined);
  forwardDid = member;
  docDid = authority;
  await assert.rejects(service.member(authority, handle, true), /DID did not match/);
  assert.equal(writes.length, 2);
});

test('batch invites preserve existing rights, apply at most 100 per write, and confirm retries', async () => {
  const existing = { ...invitedMember, write: false };
  const state = new Map([[existing.did, existing]]);
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  const candidates = Array.from({ length: 102 }, (_, index) =>
    'did:plc:' + 'z'.repeat(22) + alphabet[Math.floor(index / 32)] + alphabet[index % 32]);
  const changes = [];
  let failing = true;
  let loseResponse;
  let authorized = true;
  const service = createClubSpace({ authority,
    oauth: clubOauth({
      listMembers: () => Response.json({ members: [...state.values()] }),
      putMembers(members) {
        changes.push(members);
        if (failing && changes.length === 2) return Response.json({ error: 'Unavailable' }, { status: 503 });
        for (const entry of members) state.set(entry.did, entry);
        if (loseResponse) throw new Error('Lost acknowledgement');
        return new Response(null);
      },
    }),
    openSpace() { return {}; },
  });
  const selected = [existing.did, authority, candidates[0], ...candidates];
  const first = await service.inviteMembers(authority, selected, () => authorized);
  assert.deepEqual(changes.map(change => change.length), [99, 3]);
  assert.deepEqual(first, { invited: candidates.slice(0, 99), existing: [existing.did], restricted: [], unconfirmed: candidates.slice(99) });
  assert.equal(state.get(existing.did).write, false);
  assert.equal(state.has(authority), false);

  failing = false;
  loseResponse = true;
  assert.deepEqual(await service.inviteMembers(authority, first.unconfirmed, () => authorized),
    { invited: candidates.slice(99), existing: [], restricted: [], unconfirmed: [] });
  assert.deepEqual(await service.inviteMembers(authority, selected, () => authorized),
    { invited: [], existing: [existing.did, ...candidates], restricted: [], unconfirmed: [] });
  assert.equal(changes.length, 3);
  state.set(existing.did, { ...existing, read: false });
  assert.deepEqual(await service.inviteMembers(authority, [existing.did], () => authorized),
    { invited: [], existing: [], restricted: [existing.did], unconfirmed: [] });
  assert.equal(state.get(existing.did).read, false);

  authorized = false;
  const outsider = 'did:plc:' + 'x'.repeat(24);
  assert.deepEqual(await service.inviteMembers(authority, [outsider], () => authorized),
    { invited: [], existing: [], restricted: [], unconfirmed: [outsider] });
  assert.equal(changes.length, 3);
  await assert.rejects(service.inviteMembers(member, [outsider], () => true), /Invalid Space invitation/);
});

test('the invite roster follows a large Space to the end and refuses a repeated cursor', async () => {
  let repeated = false;
  const service = createClubSpace({ authority, oauth: clubOauth({ listMembers(cursor) {
    const page = Number(cursor ?? 0);
    if (page === 7) return Response.json({ members: [], ...(repeated && { cursor }) });
    return Response.json({ members: page === 6 ? [invitedMember] : [], cursor: String(page + 1) });
  } }) });
  assert.deepEqual(await service.inviteRoster(authority), new Map([[member, invitedMember]]));
  assert.equal(await service.canReadClubProfiles(member), true);
  repeated = true;
  await assert.rejects(service.inviteRoster(authority), /member list could not be verified/);
});

test('club discussion and profile access require the verified invitation-only policy on each request', async () => {
  let current = { space: spaceUri, policy: privatePolicy };
  let writerReads = 0;
  let writes = 0;
  const service = createClubSpace({ authority, oauth: clubOauth({ getSpace: () => Response.json(current) }),
    openSpace(_schema, ref, { agent }) {
      return {
        uri: ref.toString(),
        async listWriters() { writerReads++; return { body: { repos: [] } }; },
        async create() { writes++; return { uri: `${ref}/${agent.did}/${clubPostCollection}/${createdKey}` }; },
      };
    },
  });
  assert.equal((await service.read(member, 'episode-1')).state, 'ready');
  assert.equal(await service.canReadClubProfiles(member), true);
  await service.post(member, 'episode-1', 'A fixture message');

  for (const replacement of [
    ...['publicRead', 'publicWrite', 'publishMembers'].map(key => ({ space: spaceUri, policy: { ...privatePolicy, [key]: true } })),
    { space: spaceUri, policy: { $type: 'com.atproto.personalspace.policy' } },
    { space: spaceUri.replace('/neuromancer', '/other'), policy: privatePolicy },
  ]) {
    current = replacement;
    for (const viewer of [authority, member]) {
      assert.deepEqual(await service.read(viewer), { state: 'unavailable' });
      assert.deepEqual(await service.read(viewer, 'kickoff'), { state: 'unavailable' });
      assert.deepEqual(await service.read(viewer, 'episode-1', { thread: 'example' }), { state: 'unavailable' });
      assert.equal(await service.canReadClubProfiles(viewer), false);
      await assert.rejects(service.post(viewer, 'episode-1', 'A fixture message'));
    }
  }
  assert.equal(writerReads, 2);
  assert.equal(writes, 1);
});

test('club discussion distinguishes an invitation from a failed authority check', async () => {
  let policyResponse = () => Response.json({ space: spaceUri, policy: privatePolicy });
  let rosterResponse = () => Response.json({ members: [] });
  let writerError;
  const service = createClubSpace({ authority,
    oauth: clubOauth({ getSpace: () => policyResponse(), listMembers: cursor => rosterResponse(cursor) }),
    openSpace(_schema, _ref, { agent }) {
      return { async listWriters({ limit }) {
        assert.equal(agent.did, member);
        assert.equal(limit, 1);
        if (writerError) throw writerError;
        return { body: { repos: [] } };
      } };
    },
  });
  assert.deepEqual(await service.read(member), { state: 'invitation' });
  assert.equal(await service.rosterState(member), 'invitation');
  rosterResponse = () => Response.json({ members: [], cursor: 'checking' });
  assert.deepEqual(await service.read(member), { state: 'unavailable' });
  assert.equal(await service.rosterState(member), 'unavailable');
  rosterResponse = cursor => {
    if (!cursor) return Response.json({ members: [], cursor: 'next' });
    return Response.json({ members: [{ ...invitedMember, write: false }] });
  };
  assert.deepEqual(await service.read(member), { state: 'ready', canPost: false });
  await assert.rejects(service.post(member, 'episode-1', 'A fixture message'), /invitation/i);

  writerError = new XrpcResponseError('listWriters', new Response(null, { status: 403 }), {
    encoding: 'application/json', body: { error: 'AppNotAuthorized', message: 'Fixture' },
  });
  assert.equal(await service.canReadClubProfiles(member), true);
  assert.deepEqual(await service.read(member), { state: 'reauthorize' });
  policyResponse = () => Response.json({ error: 'NotAuthorized' }, { status: 403 });
  assert.deepEqual(await service.read(member), { state: 'unavailable' });
  assert.deepEqual(await service.read(authority), { state: 'reauthorize' });
  policyResponse = () => Response.json({ error: 'SpaceNotFound' }, { status: 404 });
  assert.deepEqual(await service.read(authority), { state: 'setup' });
});

function clubPage(access, topic, threadQuery = {}, viewer = member) {
  return renderClub({ origin: 'https://club.example', appearance: { title: 'Friday Club' }, canSignIn: true,
    viewer, host: viewer === authority, accountMode: true, access, topic: clubTopic(topic), threadQuery });
}

test('verified discussion rights control composers and are checked again on submit', async () => {
  let members = [invitedMember];
  let writerReads = 0;
  let writes = 0;
  const service = createClubSpace({ authority, oauth: clubOauth({ listMembers: () => Response.json({ members }) }),
    openSpace: () => ({
      uri: spaceUri,
      async listWriters() {
        writerReads++;
        return { body: { repos: [{ repo: member, $type: 'com.atproto.space.defs#repoWrite' }] } };
      },
      async list() {
        return { records: ['episode-1', 'kickoff'].map((topic, index) => ({
          rkey: index ? newerKey : earlierKey, valid: true, collection: clubPostCollection,
          value: { topic, text: 'A club message', createdAt: '2026-12-04T12:00:00Z' },
        })) };
      },
      async create() { writes++; return { uri: `${spaceUri}/${member}/${clubPostCollection}/${createdKey}` }; },
    }),
  });
  const root = `${spaceUri}/${member}/${clubPostCollection}/${earlierKey}`;
  const thread = { thread: clubPostKey(root) };
  const pages = [
    ['episode-1', {}, /Start a thread/],
    ['episode-1', thread, /Post reply/],
    ['kickoff', {}, /Start a thread/],
  ];
  for (const [topic, query, composer] of pages) {
    const access = await service.read(member, topic, query);
    assert.equal(access.canPost, true);
    assert.match(clubPage(access, topic, query), composer);
  }
  await service.post(member, 'kickoff', 'Welcome');
  members = [{ ...invitedMember, write: false }];
  await assert.rejects(service.post(member, 'kickoff', 'A stale form'), /invitation/i);
  await assert.rejects(service.post(member, 'kickoff', 'A stale reply', { root, parent: root }), /invitation/i);
  await assert.rejects(service.post(member, 'episode-1', 'A stale reply', { root, parent: root }), /invitation/i);
  assert.match(clubPage(await service.read(member)), /Read-only access/);
  for (const [topic, query] of pages) {
    const access = await service.read(member, topic, query);
    assert.equal(access.canPost, false);
    const html = clubPage(access, topic, query);
    assert.match(html, /A club message/);
    assert.match(html, /Read-only access/);
    assert.doesNotMatch(html, /Start a thread|<summary>Reply|name="text"|read and post/);
  }
  members = [];
  const before = writerReads;
  for (const [topic, query] of pages) {
    const access = await service.read(member, topic, query);
    assert.deepEqual(access, { state: 'invitation' });
    assert.doesNotMatch(clubPage(access, topic, query), /A club message|Read-only access|name="text"/);
    await assert.rejects(service.post(member, topic, 'A revoked form'), /invitation/i);
  }
  assert.equal(writerReads, before);
  assert.equal(writes, 1);
  assert.equal((await service.read(authority, 'episode-1')).canPost, true);
});

test('a member welcomes an introduction and receives a reply without rewriting earlier messages', async () => {
  const keys = ['kickoff', 'teaser', 'expectations'];
  const records = new Map();
  const uri = (repo, rkey) => `${spaceUri}/${repo}/${clubPostCollection}/${rkey}`;
  const recordUri = (repo, value) => {
    const rkey = '222222222222' + '234567abcdefghijklmnopqrstuvwxyz'[records.size];
    records.set(uri(repo, rkey), { repo, rkey, value, valid: true, collection: clubPostCollection });
    return uri(repo, rkey);
  };
  const earlier = keys.map(topic => recordUri(authority, { topic, text: 'Earlier message', createdAt: '2026-12-04T12:00:00Z' }));
  let pages = 0;
  const service = createClubSpace({ authority, oauth: clubOauth(), openSpace(_schema, ref, { agent }) {
    return {
      uri: ref.toString(),
      async listWriters() { return { body: { repos: [authority, member].map(repo => ({ repo, $type: 'com.atproto.space.defs#repoWrite' })) } }; },
      async list(_collection, { repo }) {
        pages++;
        return { records: [...records.values()].filter(row => row.repo === repo) };
      },
      async create(value) { return { uri: recordUri(agent.did, value) }; },
      async get(_collection, { repo, rkey }) { return records.get(uri(repo, rkey)); },
    };
  } });

  for (const [index, key] of keys.entries()) {
    const root = await service.post(member, key, 'Hello!', { subject: 'An introduction' });
    const reply = await service.post(authority, key, 'Welcome!', { root, parent: root });
    const nested = await service.post(member, key, 'Thanks!', { root, parent: reply });
    assert.equal(records.get(root).value.subject, 'An introduction');
    for (const address of [root, reply, nested]) assert.equal(records.get(address).value.topic, key + '-v2');
    assert.equal(records.get(earlier[index]).value.topic, key);

    pages = 0;
    const list = await service.read(member, key);
    assert.equal(pages, 2, 'one scan per writer covers both old and new messages');
    assert.equal(list.partial, false);
    assert.deepEqual(list.legacyPosts.map(post => post.uri), [earlier[index]]);
    assert.deepEqual(new Set(list.posts.map(post => post.uri)), new Set([root, reply, nested]));
    const query = { thread: clubPostKey(root), rootHint: root };
    const thread = await service.read(member, key, query);
    assert.equal(thread.legacyPosts, undefined);
    const answer = thread.posts.find(post => post.uri === nested);
    assert.equal(answer.author, member);
    assert.equal(answer.parent, reply);
    assert.equal(answer.root, root);
    assert.equal(clubThreadView(thread.posts, query).selected.root.uri, root);

    const before = records.size;
    const otherKey = keys[(index + 1) % keys.length];
    const otherSpace = root.replace('/neuromancer/', '/other/');
    const old = earlier[index];
    await assert.rejects(service.post(member, key, 'Legacy', { root: old, parent: old }), /root does not belong/);
    await assert.rejects(service.post(member, otherKey, 'Wrong topic', { root, parent: reply }), /root does not belong/);
    await assert.rejects(service.post(member, key, 'Wrong Space', { root, parent: otherSpace }), /Invalid reply target/);
    await assert.rejects(service.post(member, key, 'Wrong parent', { root, parent: old }), /target does not belong/);
    await assert.rejects(service.post(member, key, 'Reply as root', { root: reply, parent: reply }), /root does not belong/);
    records.get(reply).value.parent = reply;
    await assert.rejects(service.post(member, key, 'Self-referencing parent', { root, parent: reply }), /target does not belong/);
    assert.ok(!(await service.read(member, key, query)).posts.some(post => post.uri === reply));
    assert.equal(records.size, before);
    assert.deepEqual((await service.read(member, otherKey, query)).posts, []);
  }
});

test('the pre-premiere archive keeps the latest 50 flat messages without truncating new threads', async () => {
  const alphabet = '234567abcdefghijklmnopqrstuvwxyz';
  const records = Array.from({ length: 104 }, (_, index) => ({
    valid: true, collection: clubPostCollection,
    rkey: '22222222222' + alphabet[Math.floor(index / 32)] + alphabet[index % 32],
    value: { topic: index % 2 ? 'kickoff' : 'kickoff-v2', text: String(index), createdAt: '2026-12-04T12:00:00Z' },
  }));
  const service = createClubSpace({ authority, oauth: clubOauth(), openSpace: () => ({
    uri: spaceUri,
    async listWriters() { return { body: { repos: [{ repo: member, $type: 'com.atproto.space.defs#repoWrite' }] } }; },
    async list(_collection, { cursor, limit }) {
      const offset = Number(cursor ?? 0);
      return { records: records.slice(offset, offset + limit), cursor: offset + limit < records.length ? String(offset + limit) : undefined };
    },
  }) });
  const list = await service.read(member, 'kickoff', { sort: 'oldest' });
  assert.equal(list.partial, true);
  assert.deepEqual(list.legacyPosts.map(post => post.text), records.filter(row => row.value.topic === 'kickoff').slice(-50).map(row => row.value.text));
  assert.equal(list.posts.length, 52);
  assert.equal(clubThreadView(list.posts, { page: '4' }).current.items.length, 7);
});

test('undated episode history and replies follow topic identity and repository cursors', async t => {
  const topic = clubTopic('episode-1');
  const scheduled = topic.date;
  delete topic.date;
  t.after(() => { topic.date = scheduled; });
  const values = {
    [earlierKey]: { topic: 'episode-1', text: 'An older message', createdAt: '2026-12-04T12:00:00Z' },
    [newerKey]: { topic: 'episode-2', text: 'A message in the next episode', createdAt: '2026-12-05T12:00:00Z' },
  };
  const writes = [];
  const writer = repo => ({ repo, $type: 'com.atproto.space.defs#repoWrite' });
  const row = rkey => ({ rkey, valid: true, collection: clubPostCollection, value: values[rkey] });
  const service = createClubSpace({ authority, oauth: clubOauth(), openSpace(_schema, ref) {
    return {
      uri: ref.toString(),
      async listWriters({ cursor, limit }) {
        if (limit === 1) return { body: { repos: [writer(member)] } };
        return cursor ? { body: { repos: [writer(authority)] } } : { body: { repos: [writer(member)], cursor: 'older-writer' } };
      },
      async list(_collection, { repo, cursor }) {
        if (repo === member) return { records: [] };
        return cursor ? { records: [row(earlierKey)] } : { records: [row(newerKey)], cursor: 'older-record' };
      },
      async get(_collection, { repo, rkey }) {
        assert.equal(repo, authority);
        return { value: values[rkey] };
      },
      async create(value) {
        writes.push(value);
        return { uri: `${ref}/${member}/${clubPostCollection}/${createdKey}` };
      },
    };
  } });
  const earlier = `${service.uri}/${authority}/${clubPostCollection}/${earlierKey}`;
  const differentTopic = `${service.uri}/${authority}/${clubPostCollection}/${newerKey}`;
  const result = await service.read(member, 'episode-1');
  assert.equal(result.state, 'ready');
  assert.equal(result.partial, false);
  assert.deepEqual(result.posts.map(post => post.uri), [earlier]);
  await assert.rejects(service.post(member, 'episode-1', 'Wrong topic', { root: earlier, parent: differentTopic }));
  await assert.rejects(service.post(member, 'episode-1', 'Wrong Space', { root: earlier.replace('/neuromancer/', '/other/'), parent: earlier }));
  assert.equal(writes.length, 0);
  await service.post(member, 'episode-1', 'A reply', { root: earlier, parent: earlier });
  assert.deepEqual({ root: writes[0].root, parent: writes[0].parent }, { root: earlier, parent: earlier });
  await assert.rejects(service.post(member, 'kickoff-v2', 'A storage key is not a routable topic'), /Invalid club post/);
  const subject = '界'.repeat(120);
  await service.post(member, 'episode-1', 'Root with subject', { subject });
  assert.equal(writes[1].subject, subject);
  await service.post(member, 'episode-1', 'An emoji title', { subject: '🌊'.repeat(70) });
});

function xrpcFailure(status, error, method = 'com.atproto.space.listRecords') {
  return new XrpcResponseError(method, new Response(null, { status }),
    { encoding: 'application/json', body: { error, message: 'Fixture' } });
}

test('club access distinguishes an unsupported Space operation from failed checks and expired consent', async () => {
  const method = 'com.atproto.space.getDelegationToken';
  let failure;
  const service = createClubSpace({ authority, oauth: clubOauth(),
    openSpace: () => ({ async listWriters() { throw failure; } }),
  });
  for (failure of [xrpcFailure(501, 'MethodNotImplemented', method), xrpcFailure(404, 'XRPCNotSupported', method)]) {
    const access = await service.read(member, 'episode-1');
    assert.deepEqual(access, { state: 'unsupported' });
    const html = clubPage(access, 'episode-1');
    assert.match(html, /Spaces support/);
    assert.match(html, /Ask your account provider/);
    assert.doesNotMatch(html, /Try again|Renew club access|name="text"/);
  }
  for (failure of [
    new TypeError('Network unavailable'), new DOMException('Timed out', 'TimeoutError'),
    new XrpcResponseError(method, new Response(null, { status: 404 })),
    new XrpcResponseError(method, new Response(null, { status: 501 })),
    xrpcFailure(503, 'MethodNotImplemented', method), xrpcFailure(404, 'NotFound', method),
    xrpcFailure(501, 'MethodNotImplemented', 'com.atproto.server.getSession'),
  ]) {
    const access = await service.read(member);
    assert.deepEqual(access, { state: 'unavailable' });
    assert.match(clubPage(access), /Try again in a moment/);
  }
  failure = xrpcFailure(403, 'AppNotAuthorized', method);
  const expired = await service.read(member);
  assert.deepEqual(expired, { state: 'reauthorize' });
  assert.match(clubPage(expired), /Renew club access/);
  const hostService = createClubSpace({ authority, oauth: clubOauth({
    getSpace: () => Response.json({ error: 'MethodNotImplemented' }, { status: 501 }),
  }) });
  const unsupported = await hostService.read(authority);
  assert.deepEqual(unsupported, { state: 'unsupported' });
  assert.match(clubPage(unsupported, undefined, {}, authority), /Spaces support/);
});

test('partial history keeps verified posts when a writer page is rate limited, unavailable or timed out', async () => {
  let members = [invitedMember];
  let failure;
  let failFirst;
  let attempts = 0;
  const service = createClubSpace({ authority, oauth: clubOauth({ listMembers: () => Response.json({ members }) }),
    openSpace: () => ({
      uri: spaceUri,
      async listWriters() { return { body: { repos: [{ repo: member, $type: 'com.atproto.space.defs#repoWrite' }] } }; },
      async list(_collection, { cursor }) {
        attempts++;
        if (failFirst || cursor) throw failure;
        return { records: [{ rkey: earlierKey, valid: true, collection: clubPostCollection,
          value: { topic: 'episode-1', text: 'A verified post', createdAt: '2026-12-04T12:00:00Z' } }], cursor: 'next' };
      },
    }),
  });
  for (failure of [xrpcFailure(429, 'RateLimitExceeded'), xrpcFailure(503, 'UpstreamUnavailable'),
    new DOMException('Timed out', 'TimeoutError')]) {
    for (failFirst of [true, false]) {
      const access = await service.read(member, 'episode-1');
      assert.equal(access.partial, true);
      assert.deepEqual(access.posts.map(post => post.text), failFirst ? [] : ['A verified post']);
      const html = clubPage(access, 'episode-1');
      assert.match(html, /Some club history may be missing/);
      assert.equal(html.includes('A verified post'), !failFirst);
      assert.doesNotMatch(html, /No threads yet/);
    }
  }
  members = [];
  assert.deepEqual(await service.read(member, 'episode-1'), { state: 'invitation' });
  assert.equal(attempts, 9);
});

test('continuation timeouts keep completed pages, remove stale writers, and resolve a missing thread root', async () => {
  const writer = repo => ({ repo, $type: 'com.atproto.space.defs#repoWrite' });
  const rootValue = { topic: 'episode-1', text: 'An earlier root', createdAt: '2026-12-03T12:00:00Z' };
  let rootUnavailable = false;
  const service = createClubSpace({ authority, oauth: clubOauth(), openSpace(_schema, ref) {
    const root = `${ref}/${authority}/${clubPostCollection}/${earlierKey}`;
    return {
      uri: ref.toString(),
      async listWriters({ cursor }) {
        if (cursor === 'timed-out') throw new DOMException('Timed out', 'TimeoutError');
        return cursor
          ? { body: { repos: [{ $type: 'com.atproto.space.defs#repoRemoved', repo: member }], cursor: 'timed-out' } }
          : { body: { repos: [writer(member), writer(authority)], cursor: 'removal' } };
      },
      async list(_collection, { repo, cursor }) {
        assert.equal(repo, authority);
        if (cursor) throw new DOMException('Timed out', 'TimeoutError');
        return { records: [{ rkey: newerKey, valid: true, collection: clubPostCollection,
          value: { ...rootValue, text: 'A newer reply', root, parent: root, createdAt: '2026-12-04T12:00:00Z' } }], cursor: 'older-records' };
      },
      async get(_collection, { repo, rkey }) {
        assert.equal(repo, authority);
        assert.equal(rkey, earlierKey);
        if (rootUnavailable) throw new XrpcResponseError('getPost', new Response(null, { status: 503 }), {
          encoding: 'application/json', body: { error: 'UpstreamUnavailable', message: 'Fixture' },
        });
        return { uri: root, value: rootValue };
      },
    };
  } });
  const root = `${service.uri}/${authority}/${clubPostCollection}/${earlierKey}`;
  const result = await service.read(member, 'episode-1', { thread: clubPostKey(root) });
  assert.equal(result.state, 'ready');
  assert.equal(result.partial, true);
  assert.deepEqual(result.posts.map(post => post.text), ['An earlier root', 'A newer reply']);
  rootUnavailable = true;
  const partial = await service.read(member, 'episode-1', { thread: clubPostKey(root), rootHint: root });
  assert.equal(partial.state, 'ready');
  assert.equal(partial.partial, true);
  assert.deepEqual(partial.posts.map(post => post.text), ['A newer reply']);
});

test('suppressed parents do not consume the thread lookup limit or mark history incomplete', async () => {
  const address = (repo, key) => `${spaceUri}/${repo}/${clubPostCollection}/${key}`;
  const root = address(authority, earlierKey);
  const value = { topic: 'episode-1', text: 'Still visible', createdAt: '2026-12-04T12:00:00Z' };
  const records = [{ rkey: earlierKey, valid: true, collection: clubPostCollection, value }];
  for (const suffix of 'abcdefghi') {
    const rkey = '222222222222' + suffix;
    const parent = suffix === 'i' ? address(authority, newerKey) : address(member, rkey);
    records.push({ rkey, valid: true, collection: clubPostCollection, value: { ...value, root, parent } });
  }
  const service = createClubSpace({ authority, oauth: clubOauth(), openSpace: () => ({
    uri: spaceUri,
    async listWriters() { return { body: { repos: [authority, member].map(repo => ({ repo, $type: 'com.atproto.space.defs#repoWrite' })) } }; },
    async list(_collection, { repo }) { assert.equal(repo, authority); return { records }; },
    async get(_collection, { repo, rkey }) {
      assert.equal(repo, authority);
      assert.equal(rkey, newerKey);
      return { value: { ...value, root, parent: root, text: 'Earlier parent' } };
    },
  }) });
  const result = await service.read(member, 'episode-1', { thread: clubPostKey(root), excludeWriter: repo => repo === member });
  assert.equal(result.partial, false);
  assert.ok(result.posts.some(post => post.text === 'Earlier parent'));
});

test('oldest ordering and pagination keep older threads and missing roots reachable', () => {
  const roots = Array.from({ length: 18 }, (_, index) => ({ uri: `root-${index}`, createdAt: new Date(index * 60_000).toISOString() }));
  const latestReply = { uri: 'reply', root: 'root-0', parent: 'root-0', createdAt: new Date(20 * 60_000).toISOString() };
  const orphan = { uri: 'orphan', root: 'unavailable', parent: 'unavailable', createdAt: new Date(19 * 60_000).toISOString() };
  const posts = [...roots, latestReply, orphan];
  const recent = clubThreads(posts);
  assert.equal(recent[0].key, clubPostKey('root-0'));
  assert.deepEqual(recent[0].posts.map(post => post.uri), ['root-0', 'reply']);
  assert.equal(recent[1].root, undefined);
  assert.equal(recent[1].key, clubPostKey('unavailable'));
  const oldest = clubThreads(posts, 'oldest');
  assert.equal(oldest[0].root.uri, 'root-0');
  const olderPage = clubThreadPage(recent, '2');
  assert.ok(olderPage.items.some(thread => thread.root?.uri === 'root-1'));
});

test('history retains the oldest or newest 2,000 posts consistently when timestamps tie', async () => {
  const authors = 'abcdefghijk'.split('').map(letter => `did:plc:${letter.repeat(24)}`);
  const alphabet = '234567abcdefghijklmnopqrstuvwxyz';
  const rkeys = Array.from({ length: 200 }, (_, index) => `22222222222${alphabet[Math.floor(index / 32)]}${alphabet[index % 32]}`);
  const value = { topic: 'episode-1', text: 'A fixture message', createdAt: '2027-01-22T12:00:00Z' };
  const records = rkeys.toReversed().map(rkey => ({ rkey, value, valid: true, collection: clubPostCollection }));
  const service = createClubSpace({ authority, oauth: clubOauth(), openSpace(_schema, ref) {
    return {
      uri: ref.toString(),
      async listWriters() { return { body: { repos: authors.toReversed().map(repo => ({ repo, $type: 'com.atproto.space.defs#repoWrite' })) } }; },
      async list(_collection, { cursor }) {
        const offset = Number(cursor ?? 0);
        return { records: records.slice(offset, offset + 50), cursor: offset + 50 < records.length ? String(offset + 50) : undefined };
      },
    };
  } });
  const expected = authors.flatMap(repo => rkeys.map(key => `${spaceUri}/${repo}/${clubPostCollection}/${key}`));
  const oldest = await service.read(member, 'episode-1', { sort: 'oldest' });
  const recent = await service.read(member, 'episode-1');
  assert.equal(oldest.partial, true);
  assert.equal(recent.partial, true);
  assert.deepEqual(oldest.posts.map(post => post.uri), expected.slice(0, 2000));
  assert.deepEqual(recent.posts.map(post => post.uri), expected.slice(-2000));
  const retained = await service.read(member, 'episode-1', { excludeWriter: author => author === authors.at(-1) });
  assert.equal(retained.partial, false);
  assert.deepEqual(retained.posts.map(post => post.uri), expected.slice(0, 2000));
});

test('tied timestamps keep thread pages and exact-message navigation stable', () => {
  const createdAt = '2027-01-22T12:00:00Z';
  const ids = Array.from({ length: 16 }, (_, index) => String(index + 1).padStart(2, '0'));
  const roots = ids.map(id => ({ uri: `root-${id}`, createdAt }));
  const inputs = roots.toReversed();
  assert.deepEqual(clubThreadView(inputs, { sort: 'oldest', page: '2' }).current.items.map(thread => thread.root.uri), ['root-16']);
  assert.deepEqual(clubThreadView(inputs, { page: '2' }).current.items.map(thread => thread.root.uri), ['root-01']);

  const root = roots[0];
  const replies = ids.map(id => ({ uri: `reply-${id}`, root: root.uri, parent: root.uri, createdAt }));
  const thread = clubThreadView([root, ...replies.toReversed()], { thread: clubPostKey(root.uri), message: clubPostKey('reply-16'), page: '1' });
  assert.equal(thread.current.current, 2);
  assert.deepEqual(thread.current.items.map(post => post.uri), ['reply-16']);
});
