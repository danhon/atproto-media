import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { WATCH_COLLECTION, WATCH_SPACE } from '../src/atproto.mjs';
import { checkClubSpoilers, neuromancerSpoilerRules } from '../src/club-spoilers.mjs';
import { clubEpisodeTopics } from '../src/club-topics.mjs';
import { mediaCollections } from '../src/record-contract.mjs';

const viewer = 'did:web:noor.example';
const episodes = ['A', 'a', 'last'].map(key => `at://did:web:catalog.example/${mediaCollections.episode}/${key}`);
const [one, two, three] = episodes;
const verified = new Map(episodes.map((uri, i) => [
  clubEpisodeTopics[i].episodeKey, { uri, value: { episodeNumber: 10 - i } },
]));
const rules = neuromancerSpoilerRules('episode-3', verified);
const access = { viewer, canRead: async () => true };

// Keep the real Personal Space policy, account, record and key checks in use.
function history(marked) {
  const calls = [];
  const space = `at:space/${viewer}/${WATCH_SPACE}/self`;
  const watchClient = {
    async restore() {
      return {
        did: viewer,
        async fetchHandler(path) {
          const url = new URL(path, 'https://pds.example');
          const method = url.pathname.split('.').at(-1);
          calls.push(method);
          if (method === 'getSpace') return Response.json({ space, policy: { $type: 'com.atproto.personalspace.policy' } });
          const key = url.searchParams.get('rkey');
          const episode = marked.find(uri => createHash('sha256').update(uri).digest('hex') === key);
          if (!episode) return Response.json({ error: 'RecordNotFound' }, { status: 400 });
          return Response.json({
            uri: `${space}/${viewer}/${WATCH_COLLECTION}/${key}`,
            cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            value: { $type: WATCH_COLLECTION, episode, watchedAt: '2026-12-04T00:00:00Z' },
          });
        },
      };
    },
  };
  return { calls, watchClient };
}

test('a skipped Episode warns across the whole Topic even after later Episodes are marked', async () => {
  const marked = [one, three];
  const { watchClient, calls } = history(marked);
  assert.deepEqual(rules.allowedEpisodes, episodes);
  assert.deepEqual(await checkClubSpoilers({ ...access, rules, watchClient }), {
    state: 'warn', unwatched: [two], unknown: [], unresolved: false, otherMedia: [],
  });
  assert.deepEqual(calls.sort(), [...Array(3).fill('getRecord'), ...Array(3).fill('getSpace')]);
  marked.push(two);
  assert.deepEqual(await checkClubSpoilers({ ...access, rules, watchClient }), { state: 'open' });
  marked.pop();
  assert.equal((await checkClubSpoilers({ ...access, rules, watchClient })).state, 'warn');
});

test('the two premiere Topic scopes remain distinct after display number corrections', async () => {
  const { watchClient } = history([one]);
  const first = neuromancerSpoilerRules('episode-1', verified);
  const second = neuromancerSpoilerRules('episode-2', verified);
  assert.equal((await checkClubSpoilers({ ...access, rules: first, watchClient })).state, 'open');
  const warning = await checkClubSpoilers({ ...access, rules: second, watchClient });
  assert.equal(warning.state, 'warn');
  assert.deepEqual(warning.unwatched, [two]);
});

test('spoiler-free entry reads no history, but an unknown Topic or unresolved Episode warns', async () => {
  const { watchClient, calls } = history(episodes);
  const check = rules => checkClubSpoilers({ ...access, rules, watchClient });
  assert.equal((await check(neuromancerSpoilerRules('kickoff'))).state, 'open');
  assert.deepEqual(calls, []);
  const partial = new Map(verified);
  partial.delete(clubEpisodeTopics[1].episodeKey);
  for (const policy of [neuromancerSpoilerRules('missing'), neuromancerSpoilerRules('episode-3', partial),
    { allowedOtherMedia: [] }, { allowedEpisodes: [] }, { ...rules, allowedEpisodes: ['episode-3'] }]) {
    const result = await check(policy);
    assert.equal(result.state, 'warn');
    assert.equal(result.unresolved, true);
  }
});

test('TV marks cannot clear book spoilers', async () => {
  const { watchClient } = history(episodes);
  const warning = await checkClubSpoilers({ ...access, rules: { ...rules, allowedOtherMedia: ['book'] }, watchClient });
  assert.equal(warning.state, 'warn');
  assert.deepEqual(warning.otherMedia, ['book']);
});

test('declined consent, an outage or a different account leave progress unknown', async () => {
  const { watchClient, calls } = history(episodes);
  for (const client of [undefined, { restore: async () => { throw new Error('Unavailable'); } }, watchClient]) {
    const result = await checkClubSpoilers({ ...access, viewer: 'did:web:rae.example', rules, watchClient: client });
    assert.equal(result.state, 'warn');
    assert.deepEqual(result.unknown, episodes);
    assert.deepEqual(result.unwatched, []);
  }
  assert.deepEqual(calls, []);
});

test('access precedes progress and losing access during a read withholds even the warning', async () => {
  const { watchClient, calls } = history([one]);
  const check = canRead => checkClubSpoilers({ viewer, canRead, rules, watchClient });
  assert.deepEqual(await check(() => false), { state: 'blocked' });
  assert.deepEqual(await check(() => 'unavailable'), { state: 'blocked' });
  assert.deepEqual(await check(async () => { throw new Error('No roster'); }), { state: 'blocked' });
  assert.deepEqual(calls, []);
  assert.deepEqual(await check(() => calls.length === 0), { state: 'blocked' });
  assert.ok(calls.length);
});
