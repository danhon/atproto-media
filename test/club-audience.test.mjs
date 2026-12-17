import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { renderClub, renderClubAppearance } from '../src/club.mjs';
import { renderMyClubs } from '../src/club-home.mjs';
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
  const screens = [
    page({ topic, threadQuery, copy, sharing: true }).querySelector('.club-share'),
    JSDOM.fragment(renderMyClubs({ copy, hostClubs: [{ path: '/clubs/one', title: 'Friday Night' }],
      memberClubs: [] })).querySelector('.my-clubs-audience'),
    JSDOM.fragment(renderClubAppearance({ copy, appearance: {}, canSetVisibility: true,
      visibility: { visibility: 'private' } })).querySelector('#visibility-current'),
  ];
  for (const scope of screens) {
    assert.ok(scope.textContent.includes(translated));
    assert.equal(scope.querySelector('em'), null);
  }
});

test('My clubs labels each same-name club and the last visit using the correct audience', () => {
  const privateClub = { title: 'Friday Night', path: '/clubs/one', detail: '@rae.example' };
  const unlisted = { title: 'Friday Night', path: '/clubs/two', detail: '@sam.example' };
  const doc = JSDOM.fragment(renderMyClubs({
    lastClub: privateClub, hostClubs: [unlisted], memberClubs: [privateClub],
    privateClubFor: path => path === privateClub.path,
  }));
  const labels = doc.querySelectorAll('.my-clubs-audience');
  assert.deepEqual(Array.from(labels, item => item.firstElementChild.textContent), [
    'Club page · Invited members only', 'Club page · Anyone with the link', 'Club page · Invited members only',
  ]);
  for (const item of labels) {
    assert.equal(item.lastElementChild.textContent, 'Discussion · Club members only');
    assert.equal(item.querySelectorAll('svg[aria-hidden="true"]').length, 2);
  }
});

test('visibility editor distinguishes the saved state from a proposed change and explains previews', () => {
  for (const visibility of ['unlisted', 'private']) {
    const doc = JSDOM.fragment(renderClubAppearance({
      appearance: { title: 'Friday Night' }, canSetVisibility: true, visibility: { visibility, revision: 'a' },
    }));
    const select = doc.querySelector('select[name=visibility]');
    assert.equal(select.value, visibility);
    select.value = visibility === 'private' ? 'unlisted' : 'private';
    const [current, help] = select.getAttribute('aria-describedby').split(' ').map(id => doc.getElementById(id));
    assert.match(current.textContent, visibility === 'private' ? /Invited members only/ : /Anyone with the link/);
    assert.match(current.textContent, /Discussion · Club members only/);
    assert.match(help.textContent, /generic TV Club page/);
    assert.match(help.textContent, /any public cover/);
    assert.match(help.textContent, /keep earlier previews/);
  }
});

test('Share message is scoped to the requested Post and keeps its public episode separate', () => {
  for (const skin of Object.keys(clubSkins)) {
    for (const privateClub of [false, true]) {
      const club = { topic, threadQuery, privateClub, appearance: { title: 'Friday Night', skin } };
      const before = page(club);
      assert.equal(before.querySelector('.club-share'), null);
      const share = before.querySelector('.club-thread-post--target a[href$="#share-message"]');
      const address = topic.path + '?thread=' + threadQuery.thread + '&message=' + threadQuery.message;
      assert.equal(share.getAttribute('href'), address + '&share=1#share-message');
      const doc = page({ ...club, sharing: true });
      assert.equal(doc.querySelectorAll('.club-share').length, 1);
      const input = doc.querySelector('.club-thread-post--target .club-share input[readonly]');
      assert.equal(input.value, 'https://tv.example' + address + '#message-' + threadQuery.message);
      assert.match(input.labels[0].textContent, /Permanent message link/);
      const help = doc.getElementById(input.getAttribute('aria-describedby')).textContent;
      assert.match(help, /Recipients need an invitation/);
      assert.match(help, privateClub ? /generic TV Club page/ : /club name, welcome message and schedule/);
      assert.equal(doc.querySelector('[data-episode-uri]').getAttribute('href'), topic.episodePage);
      const revoked = page({ ...club, sharing: true, access: { state: 'invitation' } });
      assert.equal(revoked.querySelector('.club-share'), null);
      const missing = page({ ...club, sharing: true, access: { ...access, posts: [root] } });
      assert.equal(missing.querySelector('.club-share'), null);
    }
  }
});
