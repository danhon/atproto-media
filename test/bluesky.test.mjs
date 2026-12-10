import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectBlueskyPost, readBlueskyFollowing, readBlueskyInviteSource } from '../src/bluesky.mjs';
import { createPilotMedia } from '../src/media.mjs';

const did = 'did:plc:abcdefghijklmnopqrstuvwx';
const handle = 'viewer.example';
const webUrl = `https://bsky.app/profile/${handle}/post/3kz5jsbq4s72y`;
const postUri = `at://${did}/app.bsky.feed.post/3kz5jsbq4s72y`;
const rootDid = 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz';
const rootUri = `at://${rootDid}/app.bsky.feed.post/3kz5jsbq4s73z`;
const media = createPilotMedia({ catalogDid: did });
const externalUrl = 'https://www.imdb.com/title/tt28704625/';
const author = { did, handle, labels: [] };
const rootAuthor = { did: rootDid, handle: 'root.example', labels: [] };

test('Following can browse and search the host’s public follows through cursors', async () => {
  const kai = { did: rootDid, handle: 'kai.example', displayName: 'Kai Chen', labels: [] };
  const lee = { did: 'did:plc:llllllllllllllllllllllll', handle: 'lee.example', displayName: 'Lee Ortiz', labels: [] };
  const restricted = { ...lee, displayName: 'Hidden', labels: [{ val: '!no-unauthenticated' }] };
  const pages = new Map([
    ['', { follows: [kai, restricted, kai], cursor: 'page-two' }],
    ['page-two', { follows: [lee] }],
  ]);
  const lookups = [];
  const fetchImpl = async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://public.api.bsky.app/xrpc/app.bsky.graph.getFollows');
    assert.equal(url.searchParams.get('actor'), did);
    assert.equal(options.credentials, 'omit');
    const cursor = url.searchParams.get('cursor') ?? '';
    lookups.push(cursor);
    return Response.json({ subject: author, ...pages.get(cursor) });
  };
  assert.deepEqual(await readBlueskyFollowing(did, { fetchImpl }), {
    status: 'ready', source: 'following', cursor: 'page-two', actors: [{ did: kai.did, handle: kai.handle, displayName: kai.displayName }],
  });
  assert.deepEqual(lookups, ['']);
  const filtered = await readBlueskyFollowing(did, { query: 'ORTIZ', fetchImpl });
  assert.equal(filtered.cursor, undefined);
  assert.deepEqual(filtered.actors.map(actor => actor.did), [lee.did]);
  const paged = await readBlueskyFollowing(did, { cursor: 'page-two', fetchImpl });
  assert.deepEqual(paged.actors, filtered.actors);
  assert.deepEqual(lookups, ['', '', 'page-two', 'page-two']);
  pages.set('page-two', { follows: [], cursor: 'page-two' });
  assert.deepEqual(await readBlueskyFollowing(did, { cursor: 'page-two', fetchImpl }), { status: 'unavailable' });
});
const linkedRecord = {
  $type: 'app.bsky.feed.post',
  text: `Good discussion about ${externalUrl}`,
  createdAt: '2026-12-04T18:00:00Z',
  facets: [{
    index: { byteStart: 22, byteEnd: 22 + externalUrl.length },
    features: [{ $type: 'app.bsky.richtext.facet#link', uri: externalUrl }],
  }],
};

const rootPost = {
  uri: rootUri,
  author: rootAuthor,
  record: { $type: 'app.bsky.feed.post', text: 'Thread opening', createdAt: '2026-12-04T17:00:00Z' },
  labels: [],
};

function mockAppView({
  profile = author,
  post = { uri: postUri, author, record: linkedRecord, labels: [] },
  rootProfile = rootAuthor,
  root = rootPost,
} = {}) {
  return async (url, options) => {
    assert.equal(url.origin, 'https://public.api.bsky.app');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    if (url.pathname === '/xrpc/app.bsky.actor.getProfile') {
      const actor = url.searchParams.get('actor');
      assert.ok([handle, rootDid].includes(actor));
      return Response.json(actor === rootDid ? rootProfile : profile);
    }
    assert.equal(url.pathname, '/xrpc/app.bsky.feed.getPosts');
    const uri = url.searchParams.get('uris');
    assert.ok([postUri, rootUri].includes(uri));
    const found = uri === rootUri ? root : post;
    return Response.json({ posts: found ? [found] : [] });
  };
}

test('a public standard Bluesky post with an actual episode link can be selected', async () => {
  const result = await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView() });
  assert.equal(result.status, 'eligible');
  assert.equal(result.post.uri, postUri);
  assert.equal(result.post.isReply, false);
  assert.equal(result.post.rootUri, postUri);
  assert.deepEqual(result.post.matchedLinks, [externalUrl]);
});

const replyRecord = { ...linkedRecord, reply: { root: { uri: rootUri }, parent: { uri: rootUri } } };

test('an eligible reply can expose the URI of its independently public thread root', async () => {
  const record = replyRecord;
  const result = await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: postUri, author, record, labels: [] } }) });
  assert.equal(result.status, 'eligible');
  assert.equal(result.post.isReply, true);
  assert.equal(result.post.rootUri, rootUri);
});

test('an eligible reply omits a missing, restricted, or mismatched thread root', async () => {
  const post = { uri: postUri, author, record: replyRecord, labels: [] };
  const privateLabel = { val: '!no-unauthenticated' };
  for (const options of [
    { root: null },
    { rootProfile: { ...rootAuthor, labels: [privateLabel] } },
    { root: { ...rootPost, labels: [privateLabel] } },
    { root: { ...rootPost, author } },
  ]) {
    const result = await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post, ...options }) });
    assert.equal(result.status, 'eligible');
    assert.equal(result.post.uri, postUri);
    assert.equal(result.post.isReply, true);
    assert.equal(Object.hasOwn(result.post, 'rootUri'), false);
    assert.ok(!JSON.stringify(result).includes(rootUri));
  }
});

test('text without a real facet and a quoted post reference do not count as links', async () => {
  const record = { ...linkedRecord, facets: [], embed: { $type: 'app.bsky.embed.record', record: { uri: externalUrl } } };
  const result = await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: postUri, author, record } }) });
  assert.deepEqual(result, { status: 'unrelated' });
});

test('deletions, signed-out restrictions, and community-only record types yield no data', async () => {
  const privateLabel = { val: '!no-unauthenticated' };
  const options = [
    { post: null },
    { profile: { ...author, labels: [privateLabel] } },
    { post: { uri: postUri, author: { ...author, labels: [privateLabel] }, record: linkedRecord } },
    { post: { uri: postUri, author, record: { ...linkedRecord, $type: 'community.blacksky.feed.post' } } },
  ];
  for (const values of options) {
    assert.deepEqual(await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView(values) }), { status: 'unavailable' });
  }
});

test('other sites are rejected before any networking', async t => {
  const fetchImpl = t.mock.fn();
  const result = await inspectBlueskyPost('https://bsky.app.example/profile/viewer.example/post/3kz5jsbq4s72y', { media, fetchImpl });
  assert.deepEqual(result, { status: 'invalid' });
  assert.equal(fetchImpl.mock.callCount(), 0);
});

test('an external card counts, but the AppView must return the claimed identity and record', async () => {
  const record = { ...linkedRecord, facets: [], embed: { $type: 'app.bsky.embed.external', external: { uri: externalUrl } } };
  assert.equal((await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: postUri, author, record } }) })).status, 'eligible');
  assert.deepEqual(await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ profile: { ...author, handle: 'someone-else.example' } }) }), { status: 'unavailable' });
  assert.deepEqual(await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: rootUri, author, record } }) }), { status: 'unavailable' });
  assert.deepEqual(await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: postUri, author, record, labels: [{ val: '!hide' }] } }) }), { status: 'unavailable' });
});

test('Bluesky club imports use the public list and the starter pack recommendation list', async () => {
  const list = `at://${did}/app.bsky.graph.list/friends`;
  const pack = `at://${did}/app.bsky.graph.starterpack/watch-party`;
  const requests = [];
  const guest = { ...rootAuthor, displayName: 'Morgan Chen' };
  const fetchImpl = async (url, options) => {
    requests.push(url.pathname);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    if (url.origin === 'https://go.bsky.app') {
      assert.equal(url.pathname, '/Abc123');
      assert.equal(options.headers.Accept, 'application/json');
      return Response.json({ url: `https://bsky.app/start/${did}/watch-party` });
    }
    assert.equal(url.origin, 'https://public.api.bsky.app');
    if (url.pathname === '/xrpc/app.bsky.graph.getStarterPack') {
      assert.equal(url.searchParams.get('starterPack'), pack);
      return Response.json({ starterPack: { uri: pack, creator: author, record: { list, name: 'Watch party' },
        listItemsSample: [{ subject: { did, handle, labels: [] } }] } });
    }
    assert.equal(url.pathname, '/xrpc/app.bsky.graph.getList');
    assert.equal(url.searchParams.get('list'), list);
    const listView = { name: 'Television friends', uri: list, creator: author, purpose: 'app.bsky.graph.defs#referencelist' };
    if (!url.searchParams.has('cursor')) return Response.json({ list: listView, cursor: 'more', items: [
      { subject: guest },
      { subject: { ...author, labels: [{ val: '!no-unauthenticated' }] } },
    ] });
    assert.equal(url.searchParams.get('cursor'), 'more');
    return Response.json({ list: listView, items: [{ subject: guest }] });
  };
  const resolveDid = async value => {
    assert.equal(value, handle);
    return did;
  };
  const imported = await readBlueskyInviteSource(`https://bsky.app/profile/${handle}/lists/friends`, { fetchImpl, resolveDid });
  assert.deepEqual(imported, { status: 'ready', source: 'list', label: 'Television friends',
    actors: [{ did: rootDid, handle: 'root.example', displayName: 'Morgan Chen' }], partial: false, skipped: 2 });
  assert.deepEqual(requests, Array(2).fill('/xrpc/app.bsky.graph.getList'));
  requests.length = 0;
  const starterPack = await readBlueskyInviteSource('https://go.bsky.app/Abc123', { fetchImpl, resolveDid });
  assert.deepEqual(starterPack, { ...imported, source: 'starter-pack', label: 'Watch party' });
  assert.deepEqual(requests, ['/Abc123', '/xrpc/app.bsky.graph.getStarterPack',
    '/xrpc/app.bsky.graph.getList', '/xrpc/app.bsky.graph.getList']);
});

test('club imports reject unexpected URLs, redirects, moderation lists and restricted sources', async t => {
  const allowNoRequests = { fetchImpl: t.mock.fn() };
  for (const input of [
    'https://bsky.app.example/profile/viewer.example/lists/friends',
    'https://go.bsky.app@outside.example/Abc123',
    'http://bsky.app/profile/viewer.example/lists/friends',
    'https://bsky.app/profile/viewer.example/feed/friends',
    'https://bsky.app/profile/viewer.example/lists/%2Ffriends',
  ]) assert.deepEqual(await readBlueskyInviteSource(input, allowNoRequests), { status: 'invalid' });
  assert.equal(allowNoRequests.fetchImpl.mock.callCount(), 0);
  for (const result of [
    { url: 'https://outside.example/start/viewer.example/watch-party' },
    { url: 'https://go.bsky.app/SecondLink' },
  ]) {
    const fetchImpl = async url => {
      assert.equal(url.href, 'https://go.bsky.app/Abc123');
      return Response.json(result);
    };
    assert.deepEqual(await readBlueskyInviteSource('https://go.bsky.app/Abc123', { fetchImpl }), { status: 'unavailable' });
  }
  const list = `at://${did}/app.bsky.graph.list/friends`;
  const listView = { name: 'Private source', uri: list, creator: author, purpose: 'app.bsky.graph.defs#curatelist' };
  for (const change of [
    { labels: [{ val: '!hide' }] },
    { creator: { ...author, labels: [{ val: '!no-unauthenticated' }] } },
    { purpose: 'app.bsky.graph.defs#modlist' },
    { uri: list + 'incorrect' },
  ]) {
    const fetchImpl = async () => Response.json({ list: { ...listView, ...change }, items: [{ subject: rootAuthor }] });
    assert.deepEqual(await readBlueskyInviteSource(`https://bsky.app/profile/${did}/lists/friends`, { fetchImpl }), { status: 'unavailable' });
  }
});
