import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { renderClub } from '../src/club.mjs';
import { clubPostKey } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';

const path = '/clubs/friday';
const author = 'did:web:sam.example';
const opening = { author, uri: 'at:space/example/sam/1', text: 'Hi everyone!', createdAt: '2026-12-15T12:00:00Z' };
const thread = clubPostKey(opening.uri);
const earlier = { ...opening, uri: 'at:space/example/sam/0', text: 'Earlier <b>hello</b>' };

function page(key, threadQuery = {}, access = {}) {
  return JSDOM.fragment(renderClub({
    origin: 'https://tv.example', path, sharePath: '/clubs/permanent',
    viewer: author, canSignIn: true, appearance: { title: 'Friday Night' },
    topic: clubTopic(key, path), threadQuery,
    access: { state: 'ready', canPost: true, posts: [opening], legacyPosts: [earlier], ...access },
  }));
}

test('pre-premiere composers describe the selected topic and distinguish earlier messages', () => {
  for (const key of ['kickoff', 'teaser', 'expectations']) {
    const list = page(key);
    const form = list.querySelector('form[action$="/post"]');
    assert.equal(form.elements.topic.value, key);
    assert.equal(form.elements.subject.required, false);
    assert.equal(form.querySelector('button').textContent, 'Post thread');
    assert.equal(list.querySelector('.club-thread-list a').textContent, opening.text);
    const archive = list.querySelector('.club-posts').closest('section');
    assert.equal(archive.querySelector('h2').textContent, 'Earlier messages');
    assert.equal(archive.querySelector('li p').textContent, earlier.text);
    assert.equal(archive.querySelector('form'), null);

    const conversation = page(key, { thread });
    assert.equal(conversation.querySelector('.club-posts'), null);
    assert.equal(conversation.querySelector('article button').textContent, 'Post reply');
    for (const doc of [list, conversation]) {
      const description = doc.querySelector('textarea').getAttribute('aria-describedby');
      const guidance = doc.getElementById(description).textContent;
      assert.match(guidance, /Keep episode and book spoilers out/);
      assert.equal(guidance.includes('teaser'), key === 'teaser');
      assert.equal(doc.querySelector('.ui-notice').textContent, guidance);
      assert.doesNotMatch(doc.textContent, /All episode threads|this episode and earlier|ATProto event/);
    }
  }
});

test('a deep link to a reply selects its page and preserves the exact parent and stable club address', () => {
  const posts = [opening];
  for (let i = 1; i <= 16; i++) {
    posts.push({ ...opening, uri: opening.uri + '-' + i, root: opening.uri, parent: posts.at(-1).uri,
      createdAt: new Date(Date.parse(opening.createdAt) + i * 1000).toISOString(), text: 'Reply ' + i });
  }
  const message = clubPostKey(posts[16].uri);
  const doc = page('kickoff', { thread, message, sort: 'oldest' }, { posts });
  const target = doc.querySelector('.club-thread-post--target');
  assert.equal(target.id, 'message-' + message);
  assert.equal(target.querySelector('.club-thread-text').textContent, 'Reply 16');
  assert.match(doc.textContent, /Page 2 of 2/);
  const parent = clubPostKey(posts[15].uri);
  assert.equal(target.querySelector('.ui-help a').getAttribute('href'),
    path + '/kickoff?thread=' + thread + '&message=' + parent + '&sort=oldest#message-' + parent);
  assert.equal(target.querySelector('input[type=url]').value,
    'https://tv.example/clubs/permanent/kickoff?thread=' + thread + '&message=' + message + '&sort=oldest#message-' + message);
  const reply = target.querySelector('form');
  assert.equal(reply.elements.root.value, opening.uri);
  assert.equal(reply.elements.parent.value, posts[16].uri);
});

test('read-only members can read earlier messages and threads while revoked visitors see neither', () => {
  for (const query of [{}, { thread }]) {
    const member = page('kickoff', query, { canPost: false });
    assert.match(member.textContent, /Read-only access/);
    assert.match(member.textContent, /Hi everyone!/);
    assert.equal(member.querySelector('textarea'), null);
    const revoked = page('kickoff', query, { state: 'invitation' });
    assert.doesNotMatch(revoked.textContent, /Hi everyone!|Earlier messages/);
    assert.equal(revoked.querySelector('textarea'), null);
  }
});
