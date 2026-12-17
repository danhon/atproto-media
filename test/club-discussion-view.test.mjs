import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { renderClub } from '../src/club.mjs';
import { clubPostKey, clubThreadView } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';

const path = '/clubs/friday';
const author = 'did:web:sam.example';
const opening = { author, uri: 'at:space/example/sam/1', text: 'Hi everyone!', createdAt: '2026-12-15T12:00:00Z' };
const thread = clubPostKey(opening.uri);
const earlier = { ...opening, uri: 'at:space/example/sam/0', text: 'Earlier <b>hello</b>' };

function page(key, threadQuery = {}, access = {}, { sharing = false } = {}) {
  return JSDOM.fragment(renderClub({
    origin: 'https://tv.example', path, sharePath: '/clubs/permanent',
    viewer: author, canSignIn: true, appearance: { title: 'Friday Night' },
    topic: clubTopic(key, path), threadQuery, sharing,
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
  assert.equal(target.querySelector('input[type=url]'), null);
  assert.equal(target.querySelector('a[href$="#share-message"]').getAttribute('href'),
    path + '/kickoff?thread=' + thread + '&message=' + message + '&sort=oldest&share=1#share-message');
  const shared = page('kickoff', { thread, message, sort: 'oldest' }, { posts }, { sharing: true });
  assert.equal(shared.querySelector('.club-thread-post--target input[type=url]').value,
    'https://tv.example/clubs/permanent/kickoff?thread=' + thread + '&message=' + message + '&sort=oldest#message-' + message);
  const reply = target.querySelector('form');
  assert.equal(reply.elements.root.value, opening.uri);
  assert.equal(reply.elements.parent.value, posts[16].uri);
});

test('profile selection follows the visible thread list, legacy history and exact off-page parent', () => {
  const roots = Array.from({ length: 16 }, (_, i) => ({
    ...opening, uri: opening.uri + '-' + i, author: 'did:web:member' + i + '.example',
    createdAt: new Date(Date.parse(opening.createdAt) + i * 1000).toISOString(),
  }));
  const list = clubThreadView(roots, { sort: 'oldest', page: '2' }, [earlier]);
  assert.deepEqual(list.authors, new Set([roots[15].author, earlier.author]));

  const replies = roots.map((post, i) => ({ ...post, root: opening.uri, parent: roots[i - 1]?.uri ?? opening.uri }));
  const detail = clubThreadView([opening, ...replies], { thread, page: '2' }, [earlier]);
  assert.deepEqual(detail.authors, new Set([opening.author, replies[14].author, replies[15].author]));
});

test('a missing parent or opening post leaves the verified reply readable without a guessed link', () => {
  const reply = { ...opening, uri: 'reply', root: opening.uri, parent: 'missing', text: 'I agree.' };
  const query = { thread, message: clubPostKey(reply.uri) };
  for (const posts of [[opening, reply], [reply]]) {
    const doc = page('kickoff', query, { posts, partial: true });
    const target = doc.querySelector('.club-thread-post--target');
    assert.equal(target.querySelector('.club-thread-text').textContent, reply.text);
    assert.equal(target.querySelector('.ui-help').textContent, 'Earlier message unavailable.');
    assert.equal(target.querySelector('.ui-help a'), null);
    assert.doesNotMatch(doc.textContent, /linked reply/);
    assert.equal(Boolean(doc.querySelector('textarea')), posts.includes(opening));
    if (!posts.includes(opening)) assert.match(doc.textContent, /The opening message is unavailable/);
  }
});

test('a missing linked reply never highlights a substitute or offers a retry before access', () => {
  const other = { ...opening, uri: 'other', text: 'Available reply', root: opening.uri, parent: opening.uri };
  const query = { thread, message: clubPostKey('missing'), sort: 'oldest' };
  for (const posts of [[opening, other], []]) {
    const doc = page('kickoff', query, { posts, canPost: false });
    assert.match(doc.textContent, /We couldn’t load the linked reply/);
    assert.equal(doc.querySelector('.club-thread-post--target'), null);
    assert.equal(doc.querySelectorAll('article').length, posts.length);
    const retry = [...doc.querySelectorAll('a')].find(link => link.textContent === 'Retry');
    assert.equal(retry.getAttribute('href'), path + '/kickoff?thread=' + thread + '&message=' + query.message + '&sort=oldest');
  }
  assert.doesNotMatch(page('kickoff', query, { state: 'invitation' }).textContent, /linked reply|Retry/);
  const root = page('kickoff', { thread, message: thread });
  assert.doesNotMatch(root.textContent, /linked reply/);
  assert.equal(root.querySelector('.club-thread-post--target').id, 'message-' + thread);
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
