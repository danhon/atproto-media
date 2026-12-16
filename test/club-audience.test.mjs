import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { renderClub } from '../src/club.mjs';
import { clubSkins } from '../src/club-skins.mjs';
import { clubPostKey } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';
import { englishCopy } from '../src/copy.mjs';

const author = 'did:web:rae.example';
const root = { uri: 'at:space/post/1', author, text: 'Welcome', createdAt: '2026-12-15T01:00:00Z' };
const reply = { ...root, uri: 'at:space/post/2', root: root.uri, parent: root.uri, text: 'Secret reply' };
const topic = { ...clubTopic('episode-1'), episodePage: 'https://example.test/episode', episodeUri: 'at://did:web:example.test/show.episode/1' };
const threadQuery = { thread: clubPostKey(root.uri), message: clubPostKey(reply.uri) };
const access = { state: 'ready', canPost: true, posts: [root, reply] };
const page = options => JSDOM.fragment(renderClub({
  origin: 'https://tv.example', viewer: author, access, canSignIn: true, appearance: { title: 'Friday Night' }, ...options,
}));

test('every trusted design distinguishes the club page, public episode and members-only Posts', () => {
  for (const skin of Object.keys(clubSkins)) {
    for (const privateClub of [true, false]) {
      const club = { privateClub, appearance: { title: 'Friday Night', skin } };
      const landing = page(club);
      const threads = page({ ...club, topic });
      const direct = page({ ...club, topic, threadQuery });
      for (const doc of [landing, threads, direct]) {
        const labels = doc.querySelectorAll('.club-audiences .club-audience');
        assert.deepEqual(Array.from(labels, label => label.textContent), [
          privateClub ? 'Club page · Invited members only' : 'Club page · Anyone with the link',
          'Discussion · Club members only',
        ]);
        for (const label of labels) assert.ok(label.querySelector('svg[aria-hidden="true"]'));
      }
      assert.equal(threads.querySelector('[data-episode-uri]').textContent, 'Shared episode page · Public');
      assert.match(threads.querySelector('textarea').labels[0].textContent, /Only club members can read this post/);
      const target = direct.querySelector('.club-thread-post--target');
      assert.equal(target.querySelector(':scope > .club-audience').textContent, 'Discussion · Club members only');
      assert.match(target.querySelector('textarea').labels[0].textContent, /Only club members can read this reply/);
    }
  }
});

test('audience hints follow the current view and do not grant access', () => {
  const guest = { topic, threadQuery, access: undefined, viewer: undefined };
  const unlisted = page(guest);
  assert.match(unlisted.querySelector('.club-audiences').textContent, /Anyone with the link/);
  assert.doesNotMatch(unlisted.textContent, /Secret reply/);
  assert.equal(unlisted.querySelector('textarea'), null);
  assert.equal(page({ ...guest, privateClub: true }).querySelector('.club-audience'), null);
  const reader = page({ topic, threadQuery, privateClub: true, access: { ...access, canPost: false } });
  assert.ok(reader.querySelector('.club-thread-post--target > .club-audience'));
  assert.equal(reader.querySelector('textarea'), null);
});

test('audience wording uses the current copy catalog and escapes localized text', () => {
  const translated = 'أعضاء النادي <em>فقط</em> & friends';
  const copy = { format: id => id === 'club.access.discussion' ? translated : englishCopy.current().format(id) };
  const doc = page({ topic, threadQuery, copy });
  for (const where of ['.club-audiences', '.club-thread-post--target']) {
    assert.ok(doc.querySelector(where).textContent.includes(translated));
  }
});
