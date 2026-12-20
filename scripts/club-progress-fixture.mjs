import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { JSDOM } from 'jsdom';
import { WATCH_COLLECTION, WATCH_SPACE } from '../src/atproto.mjs';
import { clubAccountBrowser } from '../src/club-consent.mjs';
import { clubForSpace } from '../src/club-onboarding.mjs';
import { clubPostKey } from '../src/club-threads.mjs';
import { clubTopic } from '../src/club-topics.mjs';
import { mediaCollections } from '../src/record-contract.mjs';
import { createEpisodeServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';

const viewer = 'did:web:noor.example';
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

export { viewer, episodes, first, second, episode, reply, target, spoilers };

export async function rehearsal(t) {
  // The browser and the form checks must agree on the exact origin, including port.
  const listener = createServer((req, res) => server.emit('request', req, res));
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const origin = `http://127.0.0.1:${listener.address().port}`;
  const store = openStore(':memory:');
  t.after(async () => {
    await new Promise(resolve => {
      listener.close(resolve);
      listener.closeAllConnections();
    });
    store.close();
  });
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
  state.origin = origin;
  state.cookie = { name: clubAccountBrowser.cookie, value: account.id, url: origin };
  state.page = async (path, { body, from, anonymous } = {}) => {
    const response = await fetch(origin + path, {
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
