import assert from 'node:assert/strict';
import test from 'node:test';
import { XrpcResponseError } from '@atproto/lex';
import { clubPostCollection, createClubSpace } from '../src/club-space.mjs';
import { clubPostKey, clubThreadPage, clubThreads } from '../src/club-threads.mjs';

const authority = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const member = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const earlierKey = '2222222222223';
const newerKey = '2222222222224';
const createdKey = '2222222222225';

test('episode history follows writer and repository cursors and writes only replies to the same topic', async () => {
  const values = {
    [earlierKey]: { topic: 'episode-1', text: 'An older message', createdAt: '2026-12-04T12:00:00Z' },
    [newerKey]: { topic: 'episode-2', text: 'A message in the next episode', createdAt: '2026-12-05T12:00:00Z' },
  };
  const writes = [];
  const writer = repo => ({ repo, $type: 'com.atproto.space.defs#repoWrite' });
  const row = rkey => ({ rkey, valid: true, collection: clubPostCollection, value: values[rkey] });
  const service = createClubSpace({ authority, oauth: { client: { restore: async did => ({ did }) } }, openSpace(_schema, ref) {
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
  const subject = '界'.repeat(120);
  await service.post(member, 'episode-1', 'Root with subject', { subject });
  assert.equal(writes[1].subject, subject);
  await service.post(member, 'episode-1', 'An emoji title', { subject: '🌊'.repeat(70) });
});

test('continuation timeouts keep completed pages, remove stale writers, and resolve a missing thread root', async () => {
  const writer = repo => ({ repo, $type: 'com.atproto.space.defs#repoWrite' });
  const rootValue = { topic: 'episode-1', text: 'An earlier root', createdAt: '2026-12-03T12:00:00Z' };
  let rootUnavailable = false;
  const service = createClubSpace({ authority, oauth: { client: { restore: async did => ({ did }) } }, openSpace(_schema, ref) {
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
