import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { WATCH_COLLECTION, WATCH_SPACE } from '../src/atproto.mjs';
import { clubAccountBrowser } from '../src/club-consent.mjs';
import { clubForSpace } from '../src/club-onboarding.mjs';
import { clubPostKey } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';
import { mediaCollections } from '../src/record-contract.mjs';
import { createEpisodeServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { personalWatch } from '../src/watch.mjs';

const viewer = 'did:web:noor.example';
const origin = 'https://tvclub.example';
const catalogDid = 'did:web:catalog.example';
const seriesUri = `at://${catalogDid}/${mediaCollections.series}/neuromancer`;
const seasonUri = `at://${catalogDid}/${mediaCollections.season}/neuromancer-season-1`;
const episodes = [1, 2, 3].map(number => ({
  kind: 'episode', uri: `at://${catalogDid}/${mediaCollections.episode}/${clubTopic('episode-' + number).episodeKey}`,
  value: { seriesUri, seasonUri, title: 'Revealing title ' + number, episodeNumber: number },
}));
const [first, second] = ['sam', 'eli'].map(key => clubForSpace(`did:web:${key}.example`, key));
const episode = (club, n) => clubTopic('episode-' + n, club.path).path;
const opening = { author: first.authority, uri: 'at:space/post/1', createdAt: '2027-01-22T12:00:00Z', subject: 'Secret subject', text: 'Secret opening' };
const reply = { ...opening, uri: 'at:space/post/2', root: opening.uri, parent: opening.uri, text: 'Secret reply' };
const selected = `?thread=${clubPostKey(opening.uri)}&message=${clubPostKey(reply.uri)}`;
const target = episode(first, 3) + selected;
const personal = `at:space/${viewer}/${WATCH_SPACE}/self`;
const cid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const spoilers = /Secret (subject|opening|reply)|Revealing title/;

async function rehearsal(t) {
  const store = openStore(':memory:');
  const account = { id: 'a'.repeat(64), csrf: 'b'.repeat(64), viewer: { did: viewer } };
  store.set(clubAccountBrowser.bucket, account.id, account);
  for (const club of [first, second]) store.set('hosted-club', club.path, { ...club, title: 'Friday Night', status: 'ready' });
  const marks = new Map();
  const versions = new Map();
  const state = { invited: true, consent: true, writes: [], lookups: [], episodes, marks };
  state.signOut = () => store.delete(clubAccountBrowser.bucket, account.id);
  let cookie = `${clubAccountBrowser.cookie}=${account.id}`;
  state.useLegacyCookie = () => {
    state.signOut();
    store.set('hosted-club-browser:' + first.path, account.id, account);
    cookie = 'media_hosted_club=' + account.id;
  };
  // Two separate authorizations and the real Personal Space record client.
  // Only the transport and account sessions are synthetic.
  function client() {
    return { async restore(did) {
      return { did, async fetchHandler(path, init) {
        const url = new URL(path, origin);
        const op = url.pathname.split('.').at(-1);
        const input = init.body ? JSON.parse(init.body) : Object.fromEntries(url.searchParams);
        assert.equal(input.space, personal);
        if (op === 'getSpace') return Response.json({ space: personal, policy: { $type: 'com.atproto.personalspace.policy' } });
        assert.equal(input.repo, viewer);
        assert.equal(input.collection, WATCH_COLLECTION);
        const { rkey } = input;
        const uri = `${personal}/${viewer}/${WATCH_COLLECTION}/${rkey}`;
        if (op === 'getRecord') {
          state.onRead?.();
          return marks.has(rkey) ? Response.json({ uri, cid, value: marks.get(rkey) })
            : Response.json({ error: 'RecordNotFound' }, { status: 400 });
        }
        state.writes.push(op);
        if (op === 'createRecord') {
          marks.set(rkey, input.record);
          versions.set(rkey, String(state.writes.length));
          if (state.dropResponse) throw new Error('lost response');
        }
        else if (op === 'deleteRecord') marks.delete(rkey);
        else assert.fail(op);
        return Response.json({ uri, cid });
      } };
    } };
  }
  const tv = client();
  // These two operations model a version-aware Personal Space provider.
  const keyFor = ({ episode }) => createHash('sha256').update(episode).digest('hex');
  tv.markVersion = target => {
    state.onVersion?.();
    return marks.has(keyFor(target)) && versions.get(keyFor(target));
  };
  tv.clearMarkIfVersion = (target, version) => {
    if (target.viewer !== viewer || tv.markVersion(target) !== version) return 'changed';
    state.writes.push('conditionalClear');
    marks.delete(keyFor(target));
    if (state.dropResponse) throw new Error('lost response');
    return 'cleared';
  };
  state.removeConditionalSupport = () => { delete tv.clearMarkIfVersion; };
  state.other = client();
  const server = createEpisodeServer({
    store, origin, catalogDid, clubAccountOAuth: {},
    episodeCatalog: { current: async () => ({ did: catalogDid, records: [
      { kind: 'series', uri: seriesUri }, { kind: 'season', uri: seasonUri, value: { seriesUri, number: 1 } }, ...state.episodes,
    ] }) },
    fetchImpl: async () => new Response(null, { status: 404 }),
    hostedClubSpace: async club => ({
      authority: club.authority, uri: club.spaceUri, oauth: { clubGrant: async () => 'member' },
      read: async (_, topic) => state.clubOffline ? { state: 'unavailable' }
        : state.invited ? { state: 'ready', posts: topic ? [opening, reply] : undefined }
        : { state: 'invitation' },
    }),
    clubWatchClientFor: async (did, accountId) => {
      state.lookups.push([did, accountId]);
      if (state.outage) throw new Error('offline');
      return state.consent ? tv : undefined;
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  state.page = async (path, { body, from, anonymous } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      headers: { origin, ...(!anonymous && { cookie }),
        ...(from && { referer: origin + from }) },
      redirect: 'manual', method: body ? 'POST' : 'GET', body,
    });
    const issued = response.headers.getSetCookie().find(value => value.startsWith(clubAccountBrowser.cookie + '='));
    if (issued && !anonymous) cookie = issued.split(';')[0];
    const html = await response.text();
    const { document } = new JSDOM(html).window;
    const submit = value => {
      const button = document.querySelector(`button[value="${value}"]`);
      assert.ok(button, value);
      const form = button.form;
      const params = new URLSearchParams([[button.name, value]]);
      for (const field of form.querySelectorAll('input')) params.set(field.name, field.value);
      return state.page(form.getAttribute('action'), { body: params, from: path });
    };
    return { html, submit, response, document };
  };
  return state;
}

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
