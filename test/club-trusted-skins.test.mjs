import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { renderClub, renderClubAppearance, renderClubProfile } from '../src/club.mjs';
import { clubSkins, isClubSkin } from '../src/club-skins.mjs';
import { clubPostKey } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';

const author = 'did:web:rae.example';
const root = { uri: 'at:space/post/1', author, text: 'Welcome', createdAt: '2026-12-15T01:00:00Z' };
const reply = { ...root, uri: 'at:space/post/2', text: 'Hello', root: root.uri, parent: root.uri };
const threadQuery = { thread: clubPostKey(root.uri), message: clubPostKey(reply.uri) };
const topic = clubTopic('episode-1');
const fixture = {
  origin: 'https://tv.example', viewer: author, clubIdentity: 'Hosted by Rae · Club ae77', skinPreferenceKey: 'user-club',
  appearance: { title: 'Friday Night', invitation: 'ようこそ', skin: 'dialup' },
  access: { state: 'ready', canPost: true, posts: [root, reply] },
};

function checkParts(html, skin, ...parts) {
  const { document } = new JSDOM(html).window;
  assert.equal(document.documentElement.dataset.clubUi, '1');
  assert.equal(document.documentElement.dataset.skin, skin);
  for (const part of parts) assert.ok(document.querySelector(`[data-club-part="${part}"]`), part);
  return document;
}

test('v1 exposes the same club, schedule, topic, thread, reply and profile hooks in every trusted design', () => {
  for (const skin of Object.keys(clubSkins)) {
    const club = { ...fixture, appearance: { ...fixture.appearance, skin } };
    checkParts(renderClub(club), skin, 'hero', 'resources', 'topics', 'schedule');
    checkParts(renderClub({ ...club, topic }), skin, 'topic', 'thread-list', 'member');
    const history = checkParts(renderClub({ ...club, topic: clubTopic('kickoff'),
      access: { ...club.access, posts: [], legacyPosts: [root] } }), skin, 'history');
    assert.ok(history.querySelector('[data-club-part="history"] [data-club-part="member"]'));
    const direct = checkParts(renderClub({ ...club, topic, threadQuery }), skin, 'topic', 'discussion', 'post', 'member');
    const target = direct.querySelector('.club-thread-post--target');
    assert.equal(target.querySelector('[data-control="identity"]').textContent, 'Friday Night · Hosted by Rae · Club ae77');
    assert.equal(target.querySelector('input[name="parent"]').value, reply.uri);
    checkParts(renderClubProfile({ ...club, member: author, profile: {} }), skin, 'profile', 'member');
  }
});

test('unlisted visitors see the design without member controls. Management and revoked private access keep standard UI', () => {
  const guest = { ...fixture, viewer: null, access: null, canSignIn: true };
  const signedOut = checkParts(renderClub(guest), 'dialup', 'hero');
  assert.equal(signedOut.querySelector('[data-control], [data-preference]'), null);
  for (const restriction of [{ managing: true }, { privateClub: true, access: { state: 'invitation' } }]) {
    assert.doesNotMatch(renderClub({ ...fixture, ...restriction }), /data-skin=|data-control="identity"|user-club/);
  }
});

test('the editor offers only bundled designs. Invalid or obsolete values recover to standard', () => {
  const bad = '__proto__';
  assert.ok(!isClubSkin(bad));
  assert.ok(!isClubSkin(['iris']));
  checkParts(renderClub({ ...fixture, appearance: { ...fixture.appearance, skin: bad } }), 'standard', 'hero');
  const editor = JSDOM.fragment(renderClubAppearance({ ...fixture, draft: new Map([['skin', 'iris']]) }));
  const choices = editor.querySelector('select[name="skin"]');
  assert.deepEqual(Array.from(choices.options, option => option.value), Object.keys(clubSkins));
  assert.equal(choices.value, 'iris');
  assert.equal(editor.querySelector('.club-editor-preview').dataset.skin, 'iris');
  assert.match(editor.querySelector('textarea[name="invitation"]').labels[0].textContent, /Welcome message/);
});

test('blocked local storage still permits an in-page switch without losing a reply draft or target', async () => {
  const source = readFileSync(new URL('../public/club-skin.js', import.meta.url), 'utf8');
  // A document without an origin throws on every localStorage access.
  const page = new JSDOM(renderClub({ ...fixture, topic, threadQuery }), { runScripts: 'outside-only' });
  const { document } = page.window;
  Object.defineProperty(document, 'currentScript', { value: document.querySelector('script[data-preference]') });
  runInContext(source, page.getInternalVMContext());
  await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve));
  const button = document.querySelector('[data-control="reset"]');
  const input = document.querySelector('.club-thread-post--target textarea');
  input.value = 'Reply draft';
  const delayed = Promise.withResolvers();
  page.window.fetch = () => delayed.promise;
  page.window.dispatchEvent(new page.window.PageTransitionEvent('pageshow', { persisted: true }));
  assert.equal(button.disabled, false);
  button.click();
  delayed.resolve({ ok: true, text: async () => renderClub({ ...fixture, topic, threadQuery }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.documentElement.dataset.skin, 'standard');
  assert.equal(document.activeElement, document.querySelector('.club-thread-post--target'));
  assert.equal(button.textContent, 'Use club design');
  assert.match(document.querySelector('[data-skin-status]').textContent, /this page only/);
  page.window.fetch = async () => ({ ok: true, text: async () => '<html lang="en"></html>' });
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.documentElement.dataset.skin, 'standard');
  assert.match(document.querySelector('[data-skin-status]').textContent, /Could not confirm/);
  page.window.fetch = async () => ({ ok: true, text: async () => renderClub({
    ...fixture, topic, threadQuery, appearance: { ...fixture.appearance, skin: 'iris' },
  }) });
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.documentElement.dataset.skin, 'iris');
  assert.equal(document.querySelector('.club-thread-post--target textarea').value, 'Reply draft');
});
