import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectBlueskyPost } from '../src/bluesky.mjs';
import { createPilotMedia } from '../src/media.mjs';

const did = 'did:plc:abcdefghijklmnopqrstuvwx';
const handle = 'viewer.example';
const webUrl = `https://bsky.app/profile/${handle}/post/3kz5jsbq4s72y`;
const postUri = `at://${did}/app.bsky.feed.post/3kz5jsbq4s72y`;
const rootUri = `at://${did}/app.bsky.feed.post/3kz5jsbq4s73z`;
const media = createPilotMedia({ catalogDid: did });
const externalUrl = 'https://www.imdb.com/title/tt28704625/';
const author = { did, handle, labels: [] };
const linkedRecord = {
  $type: 'app.bsky.feed.post',
  text: `Good discussion about ${externalUrl}`,
  createdAt: '2026-12-04T18:00:00Z',
  facets: [{
    index: { byteStart: 22, byteEnd: 22 + externalUrl.length },
    features: [{ $type: 'app.bsky.richtext.facet#link', uri: externalUrl }],
  }],
};

function mockAppView({ profile = author, post = { uri: postUri, author, record: linkedRecord, labels: [] } } = {}) {
  return async (url, options) => {
    assert.equal(url.origin, 'https://public.api.bsky.app');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    if (url.pathname === '/xrpc/app.bsky.actor.getProfile') {
      assert.equal(url.searchParams.get('actor'), handle);
      return Response.json(profile);
    }
    assert.equal(url.pathname, '/xrpc/app.bsky.feed.getPosts');
    assert.equal(url.searchParams.get('uris'), postUri);
    return Response.json({ posts: post ? [post] : [] });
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

test('a reply is eligible on its own and keeps its thread root as context', async () => {
  const record = { ...linkedRecord, reply: { root: { uri: rootUri }, parent: { uri: rootUri } } };
  const result = await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: postUri, author, record, labels: [] } }) });
  assert.equal(result.status, 'eligible');
  assert.equal(result.post.isReply, true);
  assert.equal(result.post.rootUri, rootUri);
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

test('other sites are rejected before any networking', async () => {
  const fetchImpl = async () => assert.fail('must not fetch a submitted host');
  const result = await inspectBlueskyPost('https://bsky.app.example/profile/viewer.example/post/3kz5jsbq4s72y', { media, fetchImpl });
  assert.deepEqual(result, { status: 'invalid' });
});

test('an external card counts, but the AppView must return the claimed identity and record', async () => {
  const record = { ...linkedRecord, facets: [], embed: { $type: 'app.bsky.embed.external', external: { uri: externalUrl } } };
  assert.equal((await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: postUri, author, record } }) })).status, 'eligible');
  assert.deepEqual(await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ profile: { ...author, handle: 'someone-else.example' } }) }), { status: 'unavailable' });
  assert.deepEqual(await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: rootUri, author, record } }) }), { status: 'unavailable' });
  assert.deepEqual(await inspectBlueskyPost(webUrl, { media, fetchImpl: mockAppView({ post: { uri: postUri, author, record, labels: [{ val: '!hide' }] } }) }), { status: 'unavailable' });
});
