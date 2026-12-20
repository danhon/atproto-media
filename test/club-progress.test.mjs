import assert from 'node:assert/strict';
import test from 'node:test';
import { clubPostKey } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';
import { personalWatch } from '../src/watch.mjs';
import { episode, episodes, first, rehearsal, reply, second, spoilers, target, viewer } from '../scripts/club-progress-fixture.mjs';

test('a direct Reply waits for consent-independent entry and checks the next visit again', async t => {
  const r = await rehearsal(t);
  r.consent = false;
  const warning = await r.page(target);
  assert.doesNotMatch(warning.html, spoilers);
  assert.match(warning.html, /Enter discussion/);
  assert.match(warning.html, /Go back/);
  assert.equal(warning.document.querySelector('img, [property="og:image"], button[value="mark"]'), null);
  assert.match(warning.document.querySelector('form').action, new RegExp('#message-' + clubPostKey(reply.uri) + '$'));
  const entered = await warning.submit('enter');
  assert.match(entered.html, /Secret reply/);
  assert.equal(entered.document.querySelector('.club-thread-post--target')?.id, 'message-' + clubPostKey(reply.uri));
  assert.match((await r.page(episode(first, 3), { from: target })).html, /Secret subject/);
  assert.doesNotMatch((await r.page(target)).html, spoilers);
  // A fresh visit resets this browser's choice, including another open tab.
  assert.doesNotMatch((await r.page(episode(first, 3), { from: target })).html, spoilers);
  assert.doesNotMatch((await warning.submit('enter')).html, spoilers);
  assert.doesNotMatch((await r.page(episode(second, 3), { from: target })).html, spoilers);
  assert.equal((await r.page(target, { body: new URLSearchParams({ choice: 'enter' }) })).response.status, 403);
  assert.deepEqual(r.writes, []);
});

test('marking the current Episode keeps an explicit visit while an earlier Episode remains unwatched', async t => {
  const r = await rehearsal(t);
  const warning = await r.page(target);
  const entered = await warning.submit('enter');
  const saved = await entered.submit('mark');
  assert.equal(saved.response.status, 303);
  const restored = await r.page(saved.response.headers.get('location'), { from: target });
  assert.match(restored.html, /Secret reply/);
  assert.equal((await warning.submit('enter')).response.status, 409);
  assert.match((await r.page(target, { from: target })).html, /Secret reply/);
  assert.deepEqual(r.writes, ['createRecord']);
});

test('a private mark follows the canonical Episode across clubs and a second client can clear it', async t => {
  const r = await rehearsal(t);
  const firstPage = await r.page(episode(first, 1));
  assert.doesNotMatch(firstPage.html, spoilers);
  assert.equal((await firstPage.submit('mark')).response.status, 303);
  assert.equal(await personalWatch.get({ did: viewer }, { episode: episodes[0] }, r.other), true);
  assert.match((await r.page(episode(second, 1))).html, /Secret subject/);
  assert.doesNotMatch((await r.page(episode(second, 2))).html, spoilers);
  await personalWatch.set({ did: viewer }, { episode: episodes[2] }, true, r.other);
  const skipped = await r.page(target);
  assert.match(skipped.html, /Episode 2/);
  assert.doesNotMatch(skipped.html, spoilers);
  assert.match((await skipped.submit('enter')).html, /Secret reply/);
  assert.deepEqual(r.writes, ['createRecord', 'createRecord']);
  await personalWatch.set({ did: viewer }, { episode: episodes[1] }, true, r.other);
  assert.match((await r.page(target)).html, /Secret reply/);
  await personalWatch.set({ did: viewer }, { episode: episodes[0] }, false, r.other);
  assert.doesNotMatch((await r.page(target)).html, spoilers);
  const third = await r.page(episode(second, 3));
  assert.equal((await third.submit('clear')).response.status, 303);
  assert.equal(r.writes.at(-1), 'conditionalClear');
  assert.deepEqual(Array.from(r.marks.values(), mark => mark.episode), [episodes[1].uri]);
  assert.deepEqual(r.lookups[0], [viewer, 'a'.repeat(64)]);
});

test('new scope, failed progress verification and lost access cannot reuse a prior choice', async t => {
  const r = await rehearsal(t);
  assert.match((await r.page(clubTopic('kickoff', first.path).path)).html, /Secret subject/);
  const preview = await r.page(target, { anonymous: true });
  assert.doesNotMatch(preview.html, /Enter discussion|Mark watched|Secret|Revealing title/);
  assert.deepEqual(r.lookups, []);
  r.outage = true;
  const offline = await r.page(target);
  assert.doesNotMatch(offline.html, spoilers);
  assert.match((await offline.submit('enter')).html, /Secret reply/);
  r.episodes = episodes.slice(0, 2);
  assert.doesNotMatch((await r.page(target, { from: target })).html, spoilers);
  assert.doesNotMatch((await offline.submit('enter')).html, spoilers);
  const partial = await r.page(target);
  assert.match((await partial.submit('enter')).html, /Secret reply/);
  r.episodes = episodes;
  assert.doesNotMatch((await r.page(target, { from: target })).html, spoilers);
  r.outage = false;
  r.onRead = () => { r.invited = false; };
  assert.doesNotMatch((await r.page(target)).html, /Enter discussion|Secret/);
  r.lookups.length = 0;
  assert.doesNotMatch((await r.page(target)).html, /Enter discussion|Secret/);
  assert.deepEqual(r.lookups, []);
  assert.deepEqual(r.writes, []);
});

test('a clear form cannot delete a replacement or fall back to an unconditional delete', async t => {
  const r = await rehearsal(t);
  const media = { episode: episodes[0] };
  await personalWatch.set({ did: viewer }, media, true, r.other);
  const page = await r.page(episode(first, 1));
  await personalWatch.set({ did: viewer }, media, false, r.other);
  await personalWatch.set({ did: viewer }, media, true, r.other);
  assert.equal((await page.submit('clear')).response.status, 409);
  r.removeConditionalSupport();
  const unsupported = await r.page(episode(first, 1));
  assert.doesNotMatch(unsupported.html, /Clear private watch mark/);
  assert.equal(await personalWatch.get({ did: viewer }, media, r.other), true);
  assert.deepEqual(r.writes, ['createRecord', 'deleteRecord', 'createRecord']);
});

test('a lost mark response followed by another client clearing requires a new form', async t => {
  const r = await rehearsal(t);
  const page = await r.page(episode(first, 1));
  r.dropResponse = true;
  assert.equal((await page.submit('mark')).response.status, 503);
  r.dropResponse = false;
  await personalWatch.set({ did: viewer }, { episode: episodes[0] }, false, r.other);
  assert.equal((await page.submit('mark')).response.status, 409);
  assert.deepEqual(r.writes, ['createRecord', 'deleteRecord']);
  const fresh = await r.page(episode(first, 1));
  assert.equal((await fresh.submit('mark')).response.status, 303);
});

test('losing a clear response rechecks spoilers on the next same-topic link', async t => {
  const r = await rehearsal(t);
  await personalWatch.set({ did: viewer }, { episode: episodes[2] }, true, r.other);
  const warning = await r.page(target);
  const entered = await warning.submit('enter');
  r.dropResponse = true;
  assert.equal((await entered.submit('clear')).response.status, 503);
  assert.doesNotMatch((await r.page(target, { from: target })).html, spoilers);
  assert.equal(r.marks.size, 0);
  assert.deepEqual(r.writes, ['createRecord', 'conditionalClear']);
});

test('a mark lost during the version read cannot open the discussion', async t => {
  const r = await rehearsal(t);
  await personalWatch.set({ did: viewer }, { episode: episodes[0] }, true, r.other);
  r.onVersion = () => r.marks.clear();
  const page = await r.page(episode(first, 1));
  assert.doesNotMatch(page.html, spoilers);
  assert.match(page.html, /Enter discussion/);
  assert.equal(r.marks.size, 0);
});

test('a stale watch form cannot mark a different or unverified Episode or outlive sign-out', async t => {
  const r = await rehearsal(t);
  const warning = await r.page(target);
  r.episodes = episodes.slice(0, 2);
  assert.equal((await warning.submit('mark')).response.status, 409);
  r.episodes = episodes;
  assert.equal((await warning.submit('mark')).response.status, 409);
  const beforeRevocation = await r.page(target);
  r.consent = false;
  assert.equal((await beforeRevocation.submit('mark')).response.status, 409);
  r.consent = true;
  assert.equal((await beforeRevocation.submit('mark')).response.status, 409);
  const beforeRemoval = await r.page(target);
  r.invited = false;
  const removed = await beforeRemoval.submit('mark');
  assert.equal(removed.response.status, 403);
  assert.match(removed.html, /No watch change was sent/);
  assert.doesNotMatch(removed.html, spoilers);
  r.invited = true;
  assert.equal((await beforeRemoval.submit('mark')).response.status, 409);
  const beforeOutage = await r.page(target);
  r.clubOffline = true;
  assert.equal((await beforeOutage.submit('mark')).response.status, 503);
  r.clubOffline = false;
  assert.equal((await beforeOutage.submit('mark')).response.status, 409);
  r.signOut();
  assert.equal((await warning.submit('mark')).response.status, 403);
  assert.deepEqual(r.writes, []);
});

test('a rejected mark form stays consumed when a second client clears the conflicting mark', async t => {
  const r = await rehearsal(t);
  const page = await r.page(episode(first, 1));
  const media = { episode: episodes[0] };
  await personalWatch.set({ did: viewer }, media, true, r.other);
  assert.equal((await page.submit('mark')).response.status, 409);
  await personalWatch.set({ did: viewer }, media, false, r.other);
  assert.equal((await page.submit('mark')).response.status, 409);
  assert.equal(r.marks.size, 0);
});

test('legacy club sign-in adopts the viewer before recording this visit', async t => {
  const r = await rehearsal(t);
  r.useLegacyCookie();
  const resume = await r.page(target);
  assert.equal(resume.response.status, 303);
  assert.equal(resume.response.headers.get('location'), target + '#message-' + clubPostKey(reply.uri));
  const warning = await r.page(target);
  assert.doesNotMatch(warning.html, spoilers);
  assert.match((await warning.submit('enter')).html, /Secret reply/);
  assert.match((await r.page(episode(first, 3), { from: target })).html, /Secret subject/);
  assert.deepEqual(r.writes, []);
});

test('a lost mark adds uncertainty to an existing skipped Episode warning', async t => {
  const r = await rehearsal(t);
  await personalWatch.set({ did: viewer }, { episode: episodes[2] }, true, r.other);
  r.onVersion = () => r.marks.clear();
  const warning = await r.page(target);
  const text = warning.document.querySelector('main p').textContent;
  assert.match(text, /You haven’t marked Episode 1 and Episode 2 watched/);
  assert.match(text, /We couldn’t verify all your viewing progress/);
  assert.doesNotMatch(warning.html, spoilers);
  assert.equal(warning.document.querySelector('button[value="clear"]'), null);
  assert.deepEqual(r.writes, ['createRecord']);
});
