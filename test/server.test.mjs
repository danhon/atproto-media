import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { TokenRefreshError } from '@atproto/oauth-client-node';
import { openStore } from '../src/store.mjs';
import { createEpisodeServer } from '../src/server.mjs';
import { buildBackfillRecords, catalogBackfillScopes, resolveEpisodeLink } from '../src/media.mjs';
import { catalogEpisodeEvents, clubEpisodeEvents, clubPath, eventCollection } from '../src/episode-events.mjs';
import { mediaCollections } from '../src/record-contract.mjs';
import { createBlueskyMentionDiscovery } from '../src/mention-discovery.mjs';
import { clubTopic } from '../src/club-topics.mjs';
import { pilotClubPath } from '../src/club-address.mjs';
import { clubPostKey } from '../src/club-threads.mjs';

async function pilot(t, options = {}) {
  const store = openStore(':memory:');
  const address = createServer();
  address.listen(0, '127.0.0.1');
  await once(address, 'listening');
  const port = address.address().port;
  await new Promise(resolve => address.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const server = createEpisodeServer({ store, origin, staticInspector: async () => false, ...options });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  return { origin, store };
}

function requestAtHost(origin, hostname, route, method = 'GET', cookie = '') {
  return new Promise((resolve, reject) => {
    const req = request(origin + route, { method, headers: { Host: hostname, Cookie: cookie } }, response => {
      response.setEncoding('utf8');
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, location: response.headers.location,
        cookie: response.headers['set-cookie']?.[0].split(';')[0], cors: response.headers['access-control-allow-origin'],
        headers: response.headers, body }));
      response.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

test('club invite previews and confirmations require the current host, session and Space', async t => {
  const host = 'did:plc:' + 'a'.repeat(24);
  const kai = 'did:plc:' + 'b'.repeat(24);
  const morgan = 'did:plc:' + 'c'.repeat(24);
  const sam = 'did:plc:' + 'd'.repeat(24);
  const otherClub = '/clubs/c-' + 'b'.repeat(32);
  const hostSession = 'e'.repeat(64);
  const memberSession = 'f'.repeat(64);
  const csrf = '1'.repeat(64);
  const members = new Map([[pilotClubPath, new Set([morgan])], [otherClub, new Set()]]);
  const writes = [];
  const singles = [];
  let grant = 'host';
  let lookups = 0;
  let beforeWrite;
  const oauth = { async clubGrant(viewer) { return viewer === host ? grant : 'member'; } };
  const space = path => ({
    authority: host, oauth,
    async read() { return { state: 'ready' }; },
    async inviteRoster(viewer) {
      assert.equal(viewer, host);
      return new Map([...members.get(path)].map(did => [did, { read: did !== sam, write: false }]));
    },
    async inviteMembers(viewer, dids, isCurrent) {
      assert.equal(viewer, host);
      await beforeWrite?.();
      const invited = [], existing = [], unconfirmed = [];
      for (const did of dids) {
        if (!isCurrent()) unconfirmed.push(did);
        else if (members.get(path).has(did)) existing.push(did);
        else {
          invited.push(did);
          members.get(path).add(did);
          writes.push([path, did]);
        }
      }
      return { invited, existing, unconfirmed };
    },
    async member(viewer, identifier, invite) {
      singles.push([path, viewer, identifier, invite]);
      if (!invite && identifier === 'kai.example') members.get(path).delete(kai);
    },
  });
  const source = `https://bsky.app/profile/${host}/lists/example`;
  const profile = (did, handle, displayName) => ({ did, handle, displayName, labels: [] });
  const actors = [
    profile(host, 'host.example', 'Host'),
    profile(kai, 'kai.example', 'Kai Ortiz'),
    profile(morgan, 'morgan.example', 'Morgan Chen'),
    profile(sam, 'sam.example', 'Sam Nash'),
  ];
  members.get(pilotClubPath).add(sam);
  const { origin, store } = await pilot(t, {
    clubAccountOAuth: {},
    clubSpace: space(pilotClubPath),
    async hostedClubSpace(club) { return space(club.path); },
    async clubInviteAccount(handle) { return actors.find(actor => actor.handle === handle)?.did; },
    async fetchImpl(url) {
      lookups++;
      if (url.pathname === '/xrpc/app.bsky.actor.getProfile') return Response.json(actors.find(actor => actor.did === url.searchParams.get('actor')));
      if (url.pathname === '/xrpc/app.bsky.graph.getFollows') {
        assert.equal(url.searchParams.get('actor'), host);
        return Response.json({ subject: actors[0], follows: actors.slice(1) });
      }
      assert.equal(url.pathname, '/xrpc/app.bsky.graph.getList');
      return Response.json({
        list: { uri: `at://${host}/app.bsky.graph.list/example`, name: 'Watch group', creator: actors[0], purpose: 'app.bsky.graph.defs#curatelist' },
        items: actors.map(subject => ({ subject })),
      });
    },
  });
  store.set('hosted-club', otherClub, { path: otherClub, title: 'Second club', key: 'second-club', authority: host, status: 'ready' });
  const browser = (id, did) => store.set('tvclub-account-browser', id, { id, csrf, viewer: { did } });
  browser(hostSession, host);
  browser(memberSession, kai);
  const request = (path, key, fields, { session = hostSession, token = csrf, requestOrigin = origin } = {}) =>
    fetch(origin + path + '/' + key, {
      method: 'POST', redirect: 'manual', headers: { origin: requestOrigin, cookie: 'tvclub_account=' + session },
      body: new URLSearchParams([['_csrf', token], ...fields]),
    });
  const manage = await fetch(origin + pilotClubPath + '/manage', { headers: { cookie: 'tvclub_account=' + hostSession } });
  assert.match(await manage.text(), /Search people[\s\S]*Following[\s\S]*Import from Bluesky[\s\S]*Selected people/);
  assert.equal((await request(pilotClubPath, 'invite-preview', [['source', source]], { session: memberSession })).status, 403);
  assert.equal((await request(pilotClubPath, 'invite-preview', [['following', '1']], { session: memberSession })).status, 403);
  assert.equal((await request(pilotClubPath, 'invite-preview', [['source', source]], { requestOrigin: 'https://another.example' })).status, 403);
  assert.equal((await request(pilotClubPath, 'invite-preview', [['source', source]], { token: 'invalid' })).status, 403);
  grant = 'member';
  assert.equal((await request(pilotClubPath, 'invite-preview', [['source', source]])).status, 403);
  assert.equal(lookups, 0);
  grant = 'host';
  const response = await request(pilotClubPath, 'invite-preview', [['source', source]]);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const preview = await response.json();
  assert.deepEqual(preview.actors.map(actor => [actor.did, actor.status, Boolean(actor.proof)]),
    [[host, 'host', false], [kai, 'eligible', true], [morgan, 'existing', false], [sam, 'restricted', false]]);
  const exact = await (await request(pilotClubPath, 'invite-preview', [['account', '@kai.example']])).json();
  assert.equal(exact.actors[0].proof, preview.actors[1].proof);
  const following = await request(pilotClubPath, 'invite-preview', [['following', '1'], ['query', 'kai'], ['actor', morgan]]);
  assert.equal(following.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await following.json(), {
    status: 'ready', source: 'following', actors: [preview.actors[1]],
  });
  assert.equal((await request(pilotClubPath, 'invite-preview', [['following', '1'], ['source', source]])).status, 400);
  assert.equal(writes.length, 0);
  const person = [['did', kai], ['proof', exact.actors[0].proof]];
  const op = index => ['operation', '00000000-0000-4000-8000-00000000000' + index];
  const selection = [op(1), ...person];
  assert.equal((await request(otherClub, 'invite-members', selection)).status, 400);
  assert.equal((await request(pilotClubPath, 'invite-members', [op(1), ['did', morgan], ['proof', exact.actors[0].proof]])).status, 400);
  assert.equal((await request(pilotClubPath, 'invite-members', selection, { session: memberSession })).status, 403);
  assert.equal(writes.length, 0);
  const writeStarted = Promise.withResolvers();
  const finishWrite = Promise.withResolvers();
  beforeWrite = () => { writeStarted.resolve(); return finishWrite.promise; };
  const first = request(pilotClubPath, 'invite-members', [...selection, ...person]);
  await writeStarted.promise;
  const inProgress = await request(pilotClubPath, 'invite-members', selection);
  assert.equal(inProgress.status, 409);
  assert.deepEqual(await inProgress.json(), { status: 'pending' });
  finishWrite.resolve();
  beforeWrite = undefined;
  const result = await (await first).json();
  assert.deepEqual(result, { status: 'ready', invited: [kai], existing: [], unconfirmed: [] });
  const repeated = await (await request(pilotClubPath, 'invite-members', selection)).json();
  assert.deepEqual(repeated, { ...result, replayed: true });
  assert.deepEqual(writes, [[pilotClubPath, kai]]);
  assert.equal((await request(pilotClubPath, 'member', [['member', 'kai.example'], ['action', 'revoke']])).status, 303);
  assert.deepEqual(singles, [[pilotClubPath, host, 'kai.example', false]]);
  assert.deepEqual(await (await request(pilotClubPath, 'invite-members', selection)).json(), { ...result, replayed: true });
  assert.equal(members.get(pilotClubPath).has(kai), false);

  beforeWrite = () => { store.delete('tvclub-account-browser', hostSession); };
  assert.equal((await request(pilotClubPath, 'invite-members', [op(2), ...person])).status, 403);
  assert.deepEqual(writes, [[pilotClubPath, kai]]);
});

test('the rehearsal host creates and shares a separate invitation-only Neuromancer club', async t => {
  const did = 'did:plc:dddddddddddddddddddddddd';
  const other = 'did:plc:eeeeeeeeeeeeeeeeeeeeeeee';
  let browserId;
  let authorized;
  let signedIn = did;
  let spaceExists = false;
  let failOnce = true;
  let beforeCreate;
  let creates = 0;
  let invitation;
  let handle = 'dev.example';
  const messages = [];
  const oauth = {
    hostScope: 'host scope', memberScope: 'member scope',
    async matchesBrowserState(nonce, id) { return nonce === 'test-state' && id === browserId; },
    client: {
      async authorize(account, { state, scope }) {
        browserId = state;
        authorized = { account, scope };
        return new URL('https://login.example/consent');
      },
      async callback() { return { state: browserId, session: { did: signedIn } }; },
    },
  };
  const hostIdentityFetch = async url => {
    if (url === 'https://plc.directory/' + did) {
      const document = { id: did, alsoKnownAs: ['at://' + handle],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.com' }] };
      // A public host alias can use a publisher document larger than the sign-in budget.
      return new Response(JSON.stringify(document).padEnd(65537), { headers: { 'content-type': 'application/json' } });
    }
    assert.equal(url, 'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + handle);
    return Response.json({ did });
  };
  const { origin, store } = await pilot(t, {
    pilotTester: { did, handle: 'dev.example' },
    clubIdentityFetch: hostIdentityFetch,
    fetchImpl: async () => new Response(null, { status: 404 }),
    async hostedClubSpace({ authority, key }) {
      assert.equal(authority, did);
      assert.notEqual(key, 'neuromancer');
      return {
        authority, oauth, uri: `at:space/${did}/com.verylittlegravitas.media.clubspace/${key}`,
        async create(viewer) {
          assert.equal(viewer, did);
          if (!spaceExists) { spaceExists = true; creates++; }
          if (failOnce) { failOnce = false; throw new Error('Lost response'); }
          await beforeCreate?.();
        },
        async member(viewer, actor, invite) {
          assert.equal(viewer, did);
          assert.equal(actor, 'guest.example');
          invitation = invite ? other : null;
        },
        async read(viewer, topic) {
          return viewer === did || viewer === invitation
            ? { state: 'ready', canPost: true, posts: topic ? messages : undefined } : { state: 'invitation' };
        },
        async post(viewer, topic, text) {
          assert.ok(viewer === did || viewer === invitation);
          assert.equal(topic, 'kickoff');
          const uri = `${this.uri}/${viewer}/com.verylittlegravitas.media.clubpost/3m2222222222${messages.length + 2}`;
          messages.push({ uri, author: viewer, text, createdAt: '2026-12-05T23:00:00Z' });
          return uri;
        },
      };
    },
  });
  const host = browser(origin);
  const start = await host.page('/clubs/start');
  assert.equal(start.response.status, 200);
  assert.match(start.html, /Start a Neuromancer club/);
  assert.match(start.html, /dev\.example/);
  const setup = new URL(start.response.url).pathname;
  const club = setup.slice(0, -'/setup'.length);
  assert.match(club, /^\/clubs\/c-[0-9a-f]{32}$/);
  assert.equal((await fetch(origin + club)).status, 404);
  assert.equal((await host.post(setup, { title: 'Friday Watch', visibility: 'unlisted' })).status, 401);
  assert.equal((await host.post(club + '/login', { as: 'host' })).status, 303);
  assert.deepEqual(authorized, { account: did, scope: 'host scope' });
  signedIn = other;
  assert.equal((await host.page(club + '/oauth/callback?state=test-state', 'manual')).response.status, 400);
  signedIn = did;
  await host.page(setup);
  assert.equal((await host.post(club + '/login', { as: 'host' })).status, 303);
  assert.equal((await host.page(club + '/oauth/callback?state=test-state', 'manual')).response.headers.get('location'), setup);
  assert.match((await host.page(setup)).html, /Club name/);
  assert.equal((await host.post(setup, { title: 'Friday Watch', visibility: 'unlisted' })).status, 503);
  assert.equal((await fetch(origin + club)).status, 404);
  assert.equal((await fetch(origin + '/@dev.example/friday', { redirect: 'manual' })).status, 404);
  const waiting = Promise.withResolvers();
  const requested = Promise.withResolvers();
  beforeCreate = async () => {
    beforeCreate = undefined;
    requested.resolve();
    await waiting.promise;
  };
  const winning = host.post(setup, { title: 'Friday Watch', visibility: 'unlisted' });
  await requested.promise;
  const competing = await host.post(setup, { title: 'A different name', visibility: 'unlisted' });
  const retry = await host.post(setup, { title: 'Friday Watch', visibility: 'unlisted' });
  waiting.resolve();
  assert.equal(competing.status, 409);
  assert.equal(retry.headers.get('location'), club);
  assert.equal((await winning).headers.get('location'), club);
  assert.equal((await host.post(setup, { title: 'Friday Watch', visibility: 'unlisted' })).headers.get('location'), club);
  assert.equal(creates, 1);
  const home = await host.page(club);
  assert.match(home.html, /Friday Watch/);
  assert.ok(home.html.includes(`href="${club}/kickoff"`));
  assert.ok(home.html.includes(`href="${club}?share=1#share-club"`));
  assert.ok((await host.page(club + '?share=1')).html.includes(`value="${origin}${club}"`));
  const events = await (await fetch(origin + club + '/events.json')).json();
  const premiere = await (await fetch(origin + club + '/episodes/1/event.json')).json();
  assert.equal(premiere.episodePage, origin + '/shows/neuromancer/episodes/episode-1');
  assert.deepEqual(premiere, events.events[0]);
  assert.doesNotMatch((await host.page('/clubs/neuromancer')).html, /Friday Watch/);
  const appearanceEditor = await host.page(club + '/appearance');
  assert.doesNotMatch(appearanceEditor.html, /Save visibility/);
  const alias = '/@dev.example/friday';
  const extension = '/episodes/1?thread=2222222222223&message=2222222222224';
  assert.equal((await host.post(club + '/alias', { slug: 'not a slug' })).status, 400);
  assert.equal((await host.post(club + '/alias', { slug: 'Friday' })).status, 303);
  assert.equal((await host.post(club + '/alias', { slug: 'friday' })).status, 303);
  assert.ok((await host.page(club + '/appearance')).html.includes(`href="${alias}"`));
  assert.equal((await host.page('/@DEV.EXAMPLE/FRIDAY' + extension, 'manual')).response.headers.get('location'), origin + club + extension);
  assert.equal((await host.page(alias + '/oauth/callback?code=fixture', 'manual')).response.status, 404);
  assert.equal((await host.post(alias + '/alias', { slug: 'other' })).status, 404);
  assert.equal((await browser(origin).post(club + '/alias', { slug: 'other' })).status, 403);
  store.claimClubAlias(pilotClubPath, '/@dev.example/reserved');
  const conflict = await host.post(club + '/alias', { slug: 'reserved' });
  assert.equal(conflict.status, 409);
  assert.match(await conflict.text(), /Choose a different slug/);
  assert.equal(store.clubForAlias('/@dev.example/reserved'), pilotClubPath);
  handle = 'new.example';
  assert.equal((await host.post(club + '/alias', { slug: 'friday' })).status, 303);
  assert.equal(store.clubForAlias(alias), club);
  assert.equal(store.clubForAlias('/@new.example/friday'), club);
  assert.equal(store.claimClubAlias(pilotClubPath, alias), false);
  assert.equal(store.claimClubAlias(pilotClubPath, '/@another.example/friday'), true);
  const rename = new FormData();
  rename.set('title', 'Friday Night Watch');
  rename.set('invitation', 'Watch and talk together.');
  rename.set('coverMode', 'none');
  rename.set('revision', '');
  rename.set('visibilityRevision', /name="visibilityRevision" value="([^"]*)"/.exec(appearanceEditor.html)[1]);
  assert.equal((await host.post(club + '/appearance', rename)).headers.get('location'), club + '?notice=appearance-saved');
  assert.match((await host.page(club)).html, /Friday Night Watch/);
  assert.doesNotMatch((await host.page('/clubs/neuromancer')).html, /Friday Night Watch/);
  await host.page(club);
  assert.equal((await host.post(club + '/member', { action: 'invite', member: 'guest.example' })).status, 303);
  await host.page(club + '/kickoff');
  assert.equal((await host.post(club + '/post', { topic: 'kickoff', text: 'Welcome to Friday Watch.' })).status, 303);
  const guest = browser(origin);
  assert.doesNotMatch((await guest.page(alias + '/kickoff')).html, /Welcome to Friday Watch/);
  assert.equal((await guest.post(club + '/login', { handle: 'dev.example', topic: 'kickoff' })).status, 303);
  assert.deepEqual(authorized, { account: 'dev.example', scope: 'member scope' });
  await guest.page(club + '/kickoff');
  assert.equal((await guest.post(club + '/login', { handle: 'guest.example', topic: 'kickoff' })).status, 303);
  assert.deepEqual(authorized, { account: 'guest.example', scope: 'member scope' });
  signedIn = other;
  assert.equal((await guest.page(club + '/oauth/callback?state=test-state', 'manual')).response.headers.get('location'), club + '/kickoff');
  assert.match((await guest.page(alias + '/kickoff')).html, /Welcome to Friday Watch/);
  assert.equal((await guest.post(club + '/post', { topic: 'kickoff', text: 'Glad to be here.' })).status, 303);
  assert.match((await host.page(club + '/kickoff')).html, /Glad to be here/);
  assert.equal((await host.post(club + '/member', { action: 'revoke', member: 'guest.example' })).status, 303);
  const revoked = (await guest.page(club + '/kickoff')).html;
  assert.match(revoked, /Invitation required/);
  assert.doesNotMatch(revoked, /Glad to be here|Welcome to Friday Watch/);
  const revokedAlias = (await guest.page(alias + '/kickoff')).html;
  assert.match(revokedAlias, /Invitation required/);
  assert.doesNotMatch(revokedAlias, /Glad to be here|Welcome to Friday Watch/);
});

function browser(origin) {
  const cookies = new Map();
  let csrf;
  const requestCookies = () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  const rememberCookies = response => {
    for (const header of response.headers.getSetCookie()) {
      const entry = header.split(';', 1)[0];
      const separator = entry.indexOf('=');
      const name = entry.slice(0, separator);
      const value = entry.slice(separator + 1);
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
  };
  return {
    async page(path = '/episodes/73-yards', redirect = 'follow') {
      const response = await fetch(`${origin}${path}`, { headers: { cookie: requestCookies() }, redirect });
      rememberCookies(response);
      const html = await response.text();
      csrf = /name="_csrf" value="([^"]+)"/.exec(html)?.[1] ?? csrf;
      return { response, html };
    },
    async post(path, form) {
      const data = form instanceof FormData ? form : new URLSearchParams({ _csrf: csrf, episode: '73-yards', ...form });
      if (form instanceof FormData) data.set('_csrf', csrf);
      const response = await fetch(`${origin}${path}`, {
        method: 'POST', redirect: 'manual', headers: { cookie: requestCookies(), origin },
        body: data,
      });
      rememberCookies(response);
      return response;
    },
  };
}

test('a verified callback keeps the DID when optional profile discovery exceeds its byte budget', async t => {
  const did = 'did:web:identity.example.com';
  const handle = 'reader.example.com';
  const didUrl = 'https://identity.example.com/.well-known/did.json';
  const handleUrl = 'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + handle;
  let oversized;
  let attempt;
  const reads = [];
  const identityFetch = async url => {
    reads.push(url);
    const document = url === didUrl
      ? { id: did, alsoKnownAs: ['at://' + handle], service: [
        { id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.com' },
      ] } : { did };
    const body = JSON.stringify(document);
    return new Response(url === oversized ? body.padEnd(65537) : body, { headers: { 'content-type': 'application/json' } });
  };
  const { origin } = await pilot(t, {
    clubAccountOAuth: {
      client: { async authorize(_did, { state }) { attempt = state; return new URL('https://provider.example.com/consent'); } },
      matchesBrowserState: async (nonce, id) => nonce === 'fixture' && id === attempt,
      completeAccountCallback: async () => ({ state: attempt, did }),
    },
    clubIdentityFetch: identityFetch,
  });
  for (oversized of [didUrl, handleUrl, undefined]) {
    reads.length = 0;
    const visitor = browser(origin);
    await visitor.page('/account');
    assert.equal((await visitor.post('/account/login', { handle: did })).status, 303);
    assert.equal((await visitor.page('/account/oauth/callback?state=fixture', 'manual')).response.status, 303);
    const { html } = await visitor.page('/account');
    assert.ok(html.includes('Signed in as <strong>' + (oversized ? did : '@' + handle) + '</strong>'));
    assert.deepEqual(reads, oversized === didUrl ? [didUrl] : [didUrl, handleUrl]);
  }
});

test('one TV Club account can manage one club and join another with isolated grants', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const otherHost = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const otherClub = '/clubs/c-' + 'b'.repeat(32);
  const otherSpaceUri = `at:space/${otherHost}/com.verylittlegravitas.media.clubspace/second-club`;
  const message = { uri: `${otherSpaceUri}/${otherHost}/com.verylittlegravitas.media.clubpost/2222222222223`,
    author: otherHost, text: 'The second club’s private premiere notes', createdAt: '2026-12-06T01:00:00Z' };
  const messageKey = clubPostKey(message.uri);
  const discussion = otherClub + `/episodes/1?thread=${messageKey}&message=${messageKey}&sort=oldest&page=2`;
  const checks = [];
  let expectedScope;
  let authorizedAccount;
  let completesAs = did;
  let member = true;
  let managed = 0;
  let commitCount = 0;
  let beforeGrant;
  let beforeAuthorize;
  let setupDenials = 0;
  const grants = new Map();
  const oauth = name => {
    const attempts = new Map();
    const memberScope = `${name}:member`;
    const hostScope = `${name}:host`;
    return {
      clientMetadata: { name }, memberScope, hostScope,
      async clubGrant(viewer) { return grants.get(`${name}:${viewer}`); },
      async matchesBrowserState(nonce, id) { return attempts.get(nonce)?.id === id; },
      async completeClubCallback(params, { expectedDid, commit }) {
        const nonce = params.get('state');
        const attempt = attempts.get(nonce);
        attempts.delete(nonce);
        if (params.get('error') || (expectedDid && expectedDid !== completesAs)) throw new Error('Authorization incomplete');
        const result = { state: attempt.id, session: { did: completesAs } };
        await beforeGrant?.();
        const accepted = commit(result, () => {
          commitCount++;
          const key = `${name}:${result.session.did}`;
          const previous = grants.get(key);
          grants.set(key, attempt.scope === hostScope ? 'host' : 'member');
          return previous;
        });
        return accepted ? result : undefined;
      },
      client: {
        identityResolver: { async resolve(handle) {
          if (handle === 'missing.example') throw new Error('Identity resolution failed');
          return { did: handle === 'viewer.example' ? did : otherHost };
        } },
        async authorize(account, { state, scope }) {
          if (beforeAuthorize) await beforeAuthorize(name);
          authorizedAccount = account;
          expectedScope = scope;
          attempts.set(name, { id: state, scope });
          return new URL(`https://login.example/consent/${name}`);
        },
        async callback(params) {
          const nonce = params.get('state');
          const attempt = attempts.get(nonce);
          attempts.delete(nonce);
          if (attempt.scope !== 'atproto') grants.set(`${name}:${completesAs}`, attempt.scope === hostScope ? 'host' : 'member');
          return { state: attempt.id, session: { did: completesAs } };
        },
      },
    };
  };
  const clubAccountOAuth = oauth('account');
  const hostOAuth = oauth('first');
  const guestOAuth = oauth('second');
  const rehearsalOAuth = oauth('rehearsal');
  grants.set(`second:${otherHost}`, 'host');
  const { origin, store } = await pilot(t, {
    clubAccountOAuth,
    pilotTester: { did, handle: 'viewer.example' },
    clubHandleFor: async viewer => viewer === did ? 'viewer.example' : 'other.example',
    fetchImpl: async () => new Response(null, { status: 404 }),
    clubSpace: {
      authority: did, oauth: hostOAuth, uri: `at:space/${did}/com.verylittlegravitas.media.clubspace/neuromancer`,
      async read() { return { state: 'ready' }; },
      async member(viewer) { assert.equal(viewer, did); managed++; },
    },
    async hostedClubSpace(club) {
      if (club.authority === did) return { authority: did, oauth: rehearsalOAuth, uri: `at:space/${did}/com.verylittlegravitas.media.clubspace/${club.key}`,
        async create() {
          if (!setupDenials++) throw new TokenRefreshError(did, 'Provider denied access');
        },
      };
      assert.equal(club.path, otherClub);
      return { authority: otherHost, oauth: guestOAuth, uri: otherSpaceUri,
        async read(viewer, topic) {
          checks.push([viewer, topic, member]);
          return member ? { state: 'ready', canPost: true, posts: topic ? [message] : undefined } : { state: 'invitation' };
        },
      };
    },
  });
  store.set('hosted-club', otherClub, { path: otherClub, title: 'Second club', key: 'second-club', authority: otherHost, status: 'ready' });
  const user = browser(origin);
  const signedOut = await user.page(pilotClubPath);
  assert.match(signedOut.html, />Sign in<\/button>/);
  assert.doesNotMatch(signedOut.html, /Host sign-in|Manage club/);
  await user.page('/account');
  const failedStart = await user.post('/account/login', { handle: 'missing.example', next: discussion });
  assert.equal(failedStart.status, 400);
  assert.ok((await failedStart.text()).includes('/account?' + new URLSearchParams({ next: discussion })));
  assert.equal((await user.post('/account/login', { handle: 'viewer.example' })).status, 303);
  assert.equal(authorizedAccount, did);
  completesAs = otherHost;
  assert.equal((await user.page('/account/oauth/callback?state=account', 'manual')).response.status, 400);
  assert.doesNotMatch((await user.page('/account')).html, /@other\.example/);
  completesAs = did;
  assert.equal((await user.post('/account/login', { handle: 'viewer.example', next: '//outside.example/' })).status, 303);
  assert.equal(expectedScope, 'atproto');
  assert.equal((await user.page('/account/oauth/callback?state=account', 'manual')).response.headers.get('location'), '/');
  assert.match((await user.page('/account')).html, /@viewer\.example/);

  const home = await user.page(pilotClubPath);
  assert.match(home.html, /Manage club/);
  assert.doesNotMatch(home.html, /Manage the Space/);
  assert.equal((await user.post(pilotClubPath + '/member', { action: 'invite', member: 'guest.example' })).status, 403);
  assert.match((await user.page(pilotClubPath + '/manage')).html, /Allow Space management/);
  assert.equal((await user.post(pilotClubPath + '/manage', {})).status, 303);
  assert.equal(expectedScope, 'first:host');
  assert.equal(authorizedAccount, did);
  assert.equal((await user.page('/clubs/neuromancer/oauth/callback?state=first', 'manual')).response.headers.get('location'), pilotClubPath + '/manage');
  assert.match((await user.page(pilotClubPath + '/manage')).html, /Manage the Space/);
  assert.equal((await user.post(pilotClubPath + '/member', { action: 'invite', member: 'guest.example' })).status, 303);
  assert.equal(managed, 1);

  const needGrant = await user.page(discussion);
  assert.match(needGrant.html, /Allow club access/);
  assert.doesNotMatch(needGrant.html, /Host sign-in|Manage club|private premiere notes/);
  assert.deepEqual(checks, []);
  assert.equal((await user.page(otherClub + '/manage')).response.status, 403);
  const context = { topic: 'episode-1', thread: messageKey, message: messageKey, sort: 'oldest', page: '2' };
  assert.equal((await user.post(otherClub + '/login', { ...context, handle: 'other.example' })).status, 303);
  assert.equal(expectedScope, 'second:member');
  assert.equal(authorizedAccount, did);
  completesAs = otherHost;
  const wrongAccount = await user.page(otherClub + '/oauth/callback?state=second', 'manual');
  assert.equal(wrongAccount.response.status, 400);
  assert.ok(wrongAccount.html.includes(discussion.replaceAll('&', '&amp;') + '#message-' + messageKey));
  assert.equal(grants.get(`second:${otherHost}`), 'host');
  assert.match((await user.page('/account')).html, /@viewer\.example/);
  completesAs = did;
  await user.page(discussion);
  const newerStarted = Promise.withResolvers();
  const newerContinues = Promise.withResolvers();
  const olderStarted = Promise.withResolvers();
  const olderContinues = Promise.withResolvers();
  const firstAuthorization = Promise.withResolvers();
  const allowFirstAuthorization = Promise.withResolvers();
  let secondClubStarts = 0;
  beforeAuthorize = name => {
    if (name !== 'second') return;
    if (++secondClubStarts === 1) {
      firstAuthorization.resolve();
      return allowFirstAuthorization.promise;
    }
    newerStarted.resolve();
    return newerContinues.promise;
  };
  beforeGrant = () => { olderStarted.resolve(); return olderContinues.promise; };
  const olderStart = user.post(otherClub + '/login', context);
  await firstAuthorization.promise;
  const newerStart = user.post(otherClub + '/login', context);
  await newerStarted.promise;
  allowFirstAuthorization.resolve();
  assert.equal((await olderStart).status, 303);
  const olderCallback = user.page(otherClub + '/oauth/callback?state=second', 'manual');
  await olderStarted.promise;
  beforeGrant = undefined;
  beforeAuthorize = undefined;
  newerContinues.resolve();
  assert.equal((await newerStart).status, 303);
  const countBeforeNewer = commitCount;
  assert.equal((await user.page(otherClub + '/oauth/callback?state=second', 'manual')).response.status, 303);
  olderContinues.resolve();
  const retry = await olderCallback;
  assert.equal(retry.response.status, 400);
  assert.match(retry.html, /Authorization incomplete/);
  assert.equal(retry.response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(commitCount, countBeforeNewer + 1);

  await user.page(discussion);
  assert.equal((await user.post(otherClub + '/login', context)).status, 303);
  const callback = await user.page(otherClub + '/oauth/callback?state=second', 'manual');
  assert.equal(callback.response.headers.get('location'), discussion + '#message-' + messageKey);
  assert.match((await user.page(discussion)).html, /private premiere notes/);
  assert.deepEqual(checks.slice(-2), [[did, 'episode-1', true], [did, undefined, true]]);
  assert.match((await user.page(pilotClubPath + '/manage')).html, /Manage the Space/);

  member = false;
  const revoked = (await user.page(discussion)).html;
  assert.match(revoked, /Invitation required/);
  assert.doesNotMatch(revoked, /private premiere notes/);
  await user.page('/account');
  assert.equal((await user.post('/account/logout', { next: discussion })).headers.get('location'), discussion);
  assert.match((await user.page(discussion)).html, />Sign in<\/button>/);
  assert.equal(grants.get(`first:${did}`), 'host');

  // A signed-out visitor can sign in and authorize an invited club in the same flow.
  member = true;
  assert.equal((await user.post(otherClub + '/login', { ...context, handle: 'viewer.example' })).status, 303);
  const declined = await user.page(otherClub + '/oauth/callback?state=second&error=access_denied', 'manual');
  assert.equal(declined.response.headers.get('location'), discussion + '&notice=authorization-declined#message-' + messageKey);
  assert.match((await user.page(declined.response.headers.get('location'))).html, /try again when you’re ready/);
  assert.equal((await user.post(otherClub + '/login', { ...context, handle: 'viewer.example' })).status, 303);
  assert.equal(authorizedAccount, did);
  assert.equal(expectedScope, 'second:member');
  assert.equal((await user.page(otherClub + '/oauth/callback?state=second', 'manual')).response.status, 303);
  assert.match((await user.page('/account')).html, /@viewer\.example/);
  assert.match((await user.page(discussion)).html, /private premiere notes/);

  await user.page('/account');
  await user.post('/account/logout', { next: pilotClubPath });
  await user.page(pilotClubPath);
  assert.equal((await user.post(pilotClubPath + '/login', { handle: 'viewer.example' })).status, 303);
  assert.equal(expectedScope, 'atproto');
  assert.equal(grants.get(`first:${did}`), 'host');
  assert.equal((await user.page('/account/oauth/callback?state=account', 'manual')).response.headers.get('location'), pilotClubPath);
  assert.match((await user.page(pilotClubPath + '/manage')).html, /Manage the Space/);

  await user.page(discussion);
  assert.equal((await user.post(otherClub + '/login', context)).status, 303);
  const grantStarted = Promise.withResolvers();
  const grantContinues = Promise.withResolvers();
  beforeGrant = () => { grantStarted.resolve(); return grantContinues.promise; };
  const countBeforeLogout = commitCount;
  const pendingCallback = user.page(otherClub + '/oauth/callback?state=second', 'manual');
  await grantStarted.promise;
  await user.page('/account');
  await user.post('/account/logout', { next: discussion });
  grantContinues.resolve();
  assert.equal((await pendingCallback).response.status, 400);
  assert.equal(commitCount, countBeforeLogout);
  assert.equal(grants.get(`second:${did}`), 'member');
  beforeGrant = undefined;

  grants.delete(`first:${did}`);
  const hostDiscussion = pilotClubPath + discussion.slice(otherClub.length) + '#message-' + messageKey;
  await user.page(hostDiscussion);
  assert.equal((await user.post(pilotClubPath + '/login', { ...context, handle: 'viewer.example' })).status, 303);
  assert.equal(expectedScope, 'atproto');
  assert.equal((await user.page('/account/oauth/callback?state=account', 'manual')).response.headers.get('location'), hostDiscussion);
  const manageLink = pilotClubPath + '/manage?' + new URLSearchParams({ next: hostDiscussion });
  assert.ok((await user.page(hostDiscussion)).html.includes(`href="${manageLink}">Manage club`));
  const management = await user.page(manageLink);
  assert.match(management.html, /Back to discussion/);
  assert.equal((await user.post(pilotClubPath + '/manage', { next: hostDiscussion })).status, 303);
  assert.equal(expectedScope, 'first:host');
  assert.equal((await user.page('/clubs/neuromancer/oauth/callback?state=first', 'manual')).response.headers.get('location'), hostDiscussion);

  grants.set(`rehearsal:${did}`, 'host');
  const setup = new URL((await user.page('/clubs/start')).response.url).pathname;
  const rehearsalPath = setup.slice(0, -'/setup'.length);
  const setupTitle = 'Name stays through consent';
  const deniedSetup = await user.post(setup, { title: setupTitle, visibility: 'unlisted' });
  assert.equal(deniedSetup.status, 403);
  assert.match(await deniedSetup.text(), /Allow Space setup/);
  assert.match((await user.page(setup)).html, /Allow Space setup/);
  assert.equal((await user.post(rehearsalPath + '/login', {})).status, 303);
  assert.equal(expectedScope, 'rehearsal:host');
  assert.equal((await user.page(rehearsalPath + '/oauth/callback?state=rehearsal', 'manual')).response.headers.get('location'), setup);
  assert.match((await user.page(setup)).html, /value="Name stays through consent"/);
  assert.equal((await user.post(setup, { title: setupTitle, visibility: 'unlisted' })).headers.get('location'), rehearsalPath);

  const legacySession = 'a'.repeat(64);
  store.set('club-browser', legacySession, { id: legacySession, viewer: { did } });
  const retiredAccount = 'b'.repeat(64);
  const stale = await fetch(origin + '/clubs/neuromancer', { headers: { Cookie: `media_club=${legacySession}; tvclub_account=${retiredAccount}` } });
  assert.doesNotMatch(await stale.text(), /Manage club/);
  const anonymousCookie = stale.headers.getSetCookie().find(item => item.startsWith('tvclub_account=')).split(';', 1)[0];
  assert.doesNotMatch(await (await fetch(origin + '/clubs/neuromancer', { headers: { Cookie: `media_club=${legacySession}; ${anonymousCookie}` } })).text(), /Manage club/);
  const migrated = await fetch(origin + '/clubs/neuromancer', { headers: { Cookie: `media_club=${legacySession}` } });
  assert.match(await migrated.text(), /Manage club/);
  assert.ok(migrated.headers.getSetCookie().some(item => item.startsWith('tvclub_account=') && item.includes('Path=/;')));
  const opening = await fetch(origin + pilotClubPath);
  assert.match(await opening.text(), /data-resume-path="\/clubs\/neuromancer\/resume"/);
  const wideCookie = opening.headers.getSetCookie().find(item => item.startsWith('tvclub_account=')).split(';', 1)[0];
  const resumed = await fetch(origin + '/clubs/neuromancer/resume', { headers: { Cookie: `${wideCookie}; media_club=${legacySession}` } });
  assert.equal(resumed.status, 200);
  const resumedCookie = resumed.headers.getSetCookie().find(item => item.startsWith('tvclub_account=')).split(';', 1)[0];
  assert.match(await (await fetch(origin + pilotClubPath + '/manage', { headers: { Cookie: resumedCookie } })).text(), /Manage the Space/);
});

test('TV Club rejects old legacy consent during sign-in or after sign-out and still accepts fresh consent', async t => {
  const viewer = 'did:plc:' + 'a'.repeat(24);
  const authority = 'did:plc:' + 'b'.repeat(24);
  const legacy = 'e'.repeat(64);
  const attempts = new Map([['old', legacy]]);
  const installed = [];
  let accountAttempt;
  const clubAccountOAuth = {
    async matchesBrowserState(nonce, id) { return nonce === 'account' && id === accountAttempt; },
    async completeAccountCallback() { return { state: accountAttempt, did: viewer }; },
    client: { async authorize(identifier, { state, scope }) {
      assert.equal(identifier, viewer);
      assert.equal(scope, 'atproto');
      accountAttempt = state;
      return new URL('https://login.example/account');
    } },
  };
  const oauth = {
    memberScope: 'member',
    async matchesBrowserState(nonce, id) { return attempts.get(nonce) === id; },
    async completeClubCallback(params, { commit }) {
      const result = { state: attempts.get(params.get('state')), session: { did: viewer } };
      const accepted = commit(result, () => installed.push(viewer));
      return accepted ? result : undefined;
    },
    client: { async authorize(identifier, { state, scope }) {
      assert.equal(identifier, viewer);
      assert.equal(scope, 'member');
      attempts.set('fresh', state);
      return new URL('https://login.example/consent');
    } },
  };
  const { origin, store } = await pilot(t, { clubAccountOAuth, clubSpace: { authority, oauth }, clubHandleFor: async () => 'viewer.example' });
  store.set('club-browser', legacy, { id: legacy, hostLogin: false });
  const post = (path, cookie, fields) => fetch(origin + path, { method: 'POST', redirect: 'manual',
    headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields) });
  const cookieFrom = response => response.headers.getSetCookie()[0].split(';', 1)[0];
  const csrfFor = cookie => store.get('tvclub-account-browser', cookie.split('=')[1]).csrf;
  const callback = (nonce, site, club) => fetch(`${origin}${clubPath}/oauth/callback?state=${nonce}`,
    { headers: { Cookie: `${site}; ${club}` }, redirect: 'manual' });
  const oldCookie = `media_club=${legacy}`;
  const startAccount = siteCookie => post('/account/login', siteCookie, { _csrf: csrfFor(siteCookie), handle: viewer });
  const completeAccount = pendingCookie => fetch(`${origin}/account/oauth/callback?state=account`,
    { headers: { Cookie: pendingCookie }, redirect: 'manual' });
  const firstSite = await fetch(`${origin}/account`);
  const firstLogin = await startAccount(cookieFrom(firstSite));
  assert.equal(firstLogin.status, 303);
  const pendingCookie = cookieFrom(firstLogin);
  assert.equal((await callback('old', pendingCookie, oldCookie)).status, 400);
  assert.deepEqual(installed, []);
  const firstSignIn = await completeAccount(pendingCookie);
  assert.equal(firstSignIn.status, 303);
  const firstAccount = cookieFrom(firstSignIn);
  const signedOut = await post('/account/logout', firstAccount, { _csrf: csrfFor(firstAccount) });
  assert.equal(signedOut.status, 303);
  const siteCookie = cookieFrom(signedOut);
  assert.equal((await callback('old', siteCookie, oldCookie)).status, 400);
  assert.deepEqual(installed, []);

  const signingIn = await startAccount(siteCookie);
  assert.equal(signingIn.status, 303);
  const signedIn = await completeAccount(cookieFrom(signingIn));
  assert.equal(signedIn.status, 303);
  const signedInCookie = cookieFrom(signedIn);
  assert.equal((await callback('old', signedInCookie, oldCookie)).status, 400);
  assert.deepEqual(installed, []);

  const signedOutAgain = await post('/account/logout', signedInCookie, { _csrf: csrfFor(signedInCookie) });
  assert.equal(signedOutAgain.status, 303);
  const newSiteCookie = cookieFrom(signedOutAgain);
  const message = 'a'.repeat(32);
  const started = await post(`${clubPath}/login`, newSiteCookie, {
    _csrf: csrfFor(newSiteCookie), handle: viewer, topic: 'episode-1', thread: message, message, sort: 'oldest', page: '2',
  });
  assert.equal(started.status, 303);
  const accepted = await callback('fresh', newSiteCookie, cookieFrom(started));
  assert.equal(accepted.status, 303);
  assert.equal(accepted.headers.get('location'), `${clubPath}/episodes/1?thread=${message}&message=${message}&sort=oldest&page=2#message-${message}`);
  assert.deepEqual(installed, [viewer]);
});

test('a completed tracked grant supersedes a concurrent unbound legacy callback', async t => {
  const viewer = 'did:plc:' + 'a'.repeat(24);
  const authority = 'did:plc:' + 'b'.repeat(24);
  const account = 'c'.repeat(64);
  const csrf = 'd'.repeat(64);
  const legacy = 'e'.repeat(64);
  const oldMatched = Promise.withResolvers();
  const resumeOld = Promise.withResolvers();
  const installed = [];
  let tracked;
  const oauth = {
    async matchesBrowserState(nonce, id) {
      if (nonce === 'old' && id === legacy) {
        oldMatched.resolve();
        await resumeOld.promise;
        return true;
      }
      return nonce === 'new' && id === tracked;
    },
    async completeClubCallback(params, { commit }) {
      const nonce = params.get('state');
      const result = { state: nonce === 'new' ? tracked : legacy, session: { did: viewer } };
      const accepted = commit(result, () => installed.push(nonce));
      return accepted ? result : undefined;
    },
    client: { async authorize(identifier, { state }) {
      assert.equal(identifier, viewer);
      tracked = state;
      return new URL('https://login.example/consent');
    } },
  };
  const { origin, store } = await pilot(t, { clubAccountOAuth: {}, clubSpace: { authority, oauth } });
  store.set('tvclub-account-browser', account, { id: account, csrf, viewer: { did: viewer } });
  store.set('club-browser', legacy, { id: legacy, hostLogin: false });
  const siteCookie = `tvclub_account=${account}`;
  const callback = (nonce, cookie) => fetch(`${origin}${clubPath}/oauth/callback?state=${nonce}`, {
    headers: { Cookie: `${siteCookie}; ${cookie}` }, redirect: 'manual', signal: AbortSignal.timeout(5000),
  });
  const oldCallback = callback('old', `media_club=${legacy}`);
  try {
    await Promise.race([oldMatched.promise, oldCallback.then(() => assert.fail('The old callback never reached state matching'))]);
    const started = await fetch(`${origin}${pilotClubPath}/login`, { method: 'POST', redirect: 'manual',
      headers: { Cookie: siteCookie, Origin: origin }, body: new URLSearchParams({ _csrf: csrf }) });
    assert.equal(started.status, 303);
    const clubCookie = started.headers.getSetCookie()[0].split(';', 1)[0];
    const accepted = await callback('new', clubCookie);
    assert.equal(accepted.status, 303);
    assert.equal(accepted.headers.get('location'), pilotClubPath);
  } finally { resumeOld.resolve(); }
  const rejected = await oldCallback;
  assert.equal(rejected.status, 400);
  assert.deepEqual(installed, ['new']);
});

test('pattern reference uses shared app styles and a local account picker fixture', async t => {
  const fetchImpl = t.mock.fn();
  const { origin } = await pilot(t, { docsOnly: true, fetchImpl });
  const page = await fetch(origin + '/docs/patterns');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('set-cookie'), null);
  assert.doesNotMatch(page.headers.get('content-security-policy'), /cdn\.bsky\.app/);
  const html = await page.text();
  assert.match(html, /TV Club pattern library/);
  assert.match(html, /data-actor-source="\/docs\/patterns\/accounts"/);
  assert.match(html, /<dialog\b/);
  assert.match(html, /Guest<\/th><td>Titles and spoiler guidance<\/td>/);
  assert.doesNotMatch(html, /action="\/clubs\//);
  assert.doesNotMatch(html, /href="\/clubs\//);
  assert.ok(html.includes('<a href="#discussion-example">Episode 1</a>'));
  assert.ok(html.includes('<a href="#episode-two-discussion">Episode 2</a>'));
  assert.match(html, /id="episode-two-discussion"><h3>Episode 2 discussion<\/h3>/);
  assert.match(html, /class="record-list club-thread-list"/);
  assert.match(html, /<summary>Start a thread<\/summary>/);
  assert.match(html, /No threads yet\./);
  assert.match(html, /Some club history may be missing\./);
  function spoilerDescriptions(markup) {
    const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
    assert.equal(new Set(ids).size, ids.length, 'HTML IDs are unique');
    const references = [...markup.matchAll(/<textarea[^>]* aria-describedby="([^"]+)"/g)].map(([, id]) => id);
    for (const id of references) {
      assert.ok(markup.includes(`<p class="ui-help" id="${id}">Keep spoilers to this episode and earlier episodes. Keep book spoilers out.</p>`));
    }
    return references;
  }
  assert.deepEqual(spoilerDescriptions(html), [
    'discussion-example-start-thread-spoilers', 'episode-two-discussion-start-thread-spoilers', 'partial-history-example-start-thread-spoilers',
  ]);
  const threadPath = /href="([^"<>]+\?thread=[0-9a-f]{32}#discussion-example)">Opening scene</.exec(html)?.[1];
  assert.ok(threadPath);
  const thread = await fetch(origin + threadPath).then(result => result.text());
  assert.match(thread, /class="club-thread-post"/);
  assert.match(thread, /In reply to <a[^>]*>Morgan Lee<\/a>/);
  assert.match(thread, /<summary>Reply<\/summary>/);
  const replyDescriptions = spoilerDescriptions(thread);
  assert.equal(replyDescriptions.length, 4);
  for (const id of replyDescriptions.slice(0, 2)) assert.match(id, /^discussion-example-reply-[a-f0-9]{32}-spoilers$/);
  assert.match(thread, /<button class="ui-button" type="button" disabled>Post reply<\/button>/);
  assert.doesNotMatch(thread, /action="\/clubs\//);
  const messagePath = /href="([^"<>]+&amp;message=[0-9a-f]{32}#message-[0-9a-f]{32})">Link to this message</.exec(thread)?.[1];
  assert.ok(messagePath);
  const message = await fetch(origin + messagePath.replaceAll('&amp;', '&')).then(result => result.text());
  assert.match(message, /club-thread-post--target/);
  for (const [, id] of html.matchAll(/href="#([\w-]+)"/g)) assert.ok(html.includes(`id="${id}"`), id);
  for (const asset of ['/catalog.css', '/club.css', '/patterns.css', '/actor-picker.css', '/actor-picker.js', '/pattern-library.css', '/pattern-library.js']) {
    assert.equal((await fetch(origin + asset)).status, 200, asset);
  }
  const matches = await fetch(origin + '/docs/patterns/accounts?q=morgan');
  const { actors } = await matches.json();
  assert.deepEqual(actors.map(actor => actor.handle), ['morgan.example', 'morgan-fan.example']);
  const photo = await fetch(origin + actors[0].avatar);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(origin + actors[1].avatar)).status, 404);
  const handleOnly = await fetch(origin + '/docs/patterns/accounts?q=night');
  assert.equal((await handleOnly.json()).actors[0].avatar, undefined);
  assert.deepEqual(await (await fetch(origin + '/docs/patterns/accounts?q=missing')).json(), { actors: [] });
  assert.equal((await fetch(origin + '/docs/patterns/accounts?q=offline')).status, 503);
  assert.equal(fetchImpl.mock.callCount(), 0);
});

test('the full app serves the same threaded patterns without a club session', async t => {
  const read = t.mock.fn();
  const { origin } = await pilot(t, { clubSpace: { oauth: {}, read } });
  const response = await fetch(`${origin}/docs/patterns?sort=oldest`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  const html = await response.text();
  assert.match(html, /Oldest threads<\/a>/);
  assert.match(html, /aria-current="true">Oldest threads<\/a>/);
  assert.doesNotMatch(html, /action="\/clubs\//);
  assert.equal(read.mock.callCount(), 0);
});

test('Neuromancer club has a public calendar and ten scheduled episode discussions without exposing Space posts', async t => {
  const read = t.mock.fn();
  const { origin } = await pilot(t, { clubSpace: { oauth: {}, read } });
  const path = '/clubs/neuromancer';
  const page = await fetch(origin + path);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Neuromancer TV Club/);
  assert.match(html, /class="club-hero"/);
  assert.match(html, /class="club-hero-primary ui-button/);
  assert.match(html, /class="ui-input"[^>]+data-actor-query/);
  assert.match(html, /property="og:title" content="Neuromancer TV Club"/);
  assert.doesNotMatch(html, /property="og:image"/);
  assert.match(html, /datetime="2027-01-22"/);
  assert.match(html, /datetime="2027-03-19"/);
  assert.match(html, /ym2z4w07kwsi1wywwxtyckr/);
  assert.match(html, /Keep episode and book spoilers out of these discussions/);
  const cannedQuestions = /What brought you to the club|Which image, sound, or detail|What do you hope the series captures|Whose choices are you most curious/;
  assert.doesNotMatch(html, cannedQuestions);
  for (const [slug, label] of [['kickoff', 'Introductions'], ['teaser', 'Teaser impressions'], ['expectations', 'Expectations']]) {
    assert.ok(html.includes(`href="${path}/${slug}"`));
    const page = await fetch(`${origin}${path}/${slug}`);
    assert.equal(page.status, 200);
    const topic = await page.text();
    assert.match(topic, new RegExp(label));
    assert.match(topic, /book spoilers/i);
    assert.doesNotMatch(topic, cannedQuestions);
    assert.doesNotMatch(topic, /Discussion prompt|Post to the Space/);
  }
  for (let number = 1; number <= 10; number++) assert.ok(html.includes(`${path}/episodes/${number}"`));
  const calendar = await fetch(origin + path + '/releases.ics');
  assert.match(calendar.headers.get('content-type'), /^text\/calendar/);
  const ics = await calendar.text();
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 10);
  assert.equal(ics.match(/DTSTART;VALUE=DATE:20270122/g)?.length, 2);
  assert.match(ics, /DTSTART;VALUE=DATE:20270122\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270319\r\n/);
  assert.equal((await fetch(origin + path + '/episodes/11')).status, 404);
  const thread = await fetch(origin + path + '/episodes/2');
  assert.equal(thread.status, 200);
  const topic = await thread.text();
  assert.match(topic, /Sign in to open the club discussion/);
  assert.match(topic, /Keep spoilers to this episode and earlier episodes\. Keep book spoilers out\./);
  assert.doesNotMatch(topic, cannedQuestions);
  assert.doesNotMatch(topic, /Discussion prompt|Post to the Space/);
  assert.equal(read.mock.callCount(), 0);
});

test('the dedicated TV Club host uses one install manifest across its homepage and clubs', async t => {
  const clubOrigin = 'https://tvclub.example';
  const hostedPath = '/clubs/c-' + 'b'.repeat(32);
  const alias = '/@host.example/second';
  const { origin, store } = await pilot(t, {
    origin: 'https://media.example', clubOrigin, clubPreviewOrigin: 'https://preview.example',
    hostedClubSpace: async () => undefined, clubAccountOAuth: {},
    pilotTester: { did: 'did:plc:' + 'a'.repeat(24), handle: 'host.example' },
  });
  store.set('hosted-club', hostedPath, { path: hostedPath, key: 'second', title: 'Second Club', status: 'ready' });
  assert.equal(store.claimClubAlias(hostedPath, alias), true);

  const atHost = (path, host = 'tvclub.example') => requestAtHost(origin, host, path);
  const setup = (await atHost('/clubs/start')).location;
  for (const page of ['/', '/account', setup, pilotClubPath + '/episodes/1?thread=private', hostedPath]) {
    const response = await atHost(page);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.match(response.headers['content-security-policy'], /manifest-src 'self'/);
    const manifests = [...response.body.matchAll(/rel="manifest" href="([^"]+)"/g)].map(([, href]) => href);
    assert.deepEqual(manifests, ['/manifest.webmanifest']);
  }
  const manifestResponse = await atHost('/manifest.webmanifest');
  assert.equal(manifestResponse.status, 200);
  assert.match(manifestResponse.headers['content-type'], /^application\/manifest\+json/);
  assert.equal(manifestResponse.cookie, undefined);
  const manifest = JSON.parse(manifestResponse.body);
  assert.equal(manifest.id, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  for (const size of ['192x192', '512x512']) {
    const icon = manifest.icons.find(icon => icon.sizes === size);
    const asset = await atHost(icon.src);
    assert.equal(asset.headers['content-type'], 'image/png');
  }

  assert.equal((await atHost(alias)).location, clubOrigin + hostedPath);
  assert.equal((await atHost('/clubs/neuromancer')).location, clubOrigin + pilotClubPath);
  assert.equal((await atHost(hostedPath + '/manifest.webmanifest')).status, 404);
  assert.equal((await atHost('/manifest.webmanifest?start_url=https://other.example')).status, 404);
  assert.equal((await atHost('/manifest.webmanifest', 'media.example')).status, 404);
  assert.equal((await atHost('/tvclub-worker.js', 'media.example')).status, 404);
  assert.equal((await atHost('/tvclub-worker.js', 'preview.example')).status, 308);
  assert.doesNotMatch((await atHost('/clubs/neuromancer', 'media.example')).body, /rel="manifest"/);
  const schedule = await atHost(pilotClubPath + '/events.json');
  assert.equal(schedule.headers['cache-control'], 'private, no-store');
});

test('an older club request cannot replace a newer homepage return link', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const slowClub = '/clubs/c-' + 'a'.repeat(32);
  const openedClub = '/clubs/c-' + 'b'.repeat(32);
  const session = 'c'.repeat(64);
  const did = 'did:plc:' + 'd'.repeat(24);
  store.set('tvclub-account-browser', session, { id: session, viewer: { did } });
  for (const path of [slowClub, openedClub]) store.set('hosted-club', path, { path, status: 'ready' });
  let blockedRead;
  const app = createEpisodeServer({ store, origin: 'https://media.example', clubOrigin: 'https://tvclub.example', clubAccountOAuth: {},
    fetchImpl: async () => new Response(null, { status: 404 }),
    async hostedClubSpace(club) {
      return {
        authority: did, uri: `at:space/${did}/test.example.club/${club.path.split('/').at(-1)}`,
        oauth: { async clubGrant() { return 'host'; } },
        async canReadClubProfiles() { return true; },
        async read() {
          if (club.path === slowClub) {
            blockedRead.started.resolve();
            await blockedRead.release.promise;
          }
          return { state: 'ready' };
        },
      };
    },
  });
  const serve = app.listeners('request')[0];
  function visit(path, extraHeaders = {}) {
    const headers = new Map();
    const response = { destroyed: false, headers, setHeader: (name, value) => headers.set(name, value),
      writeHead() {}, end(body) { this.body = body; } };
    const finished = serve({ method: 'GET', url: path, headers: { host: 'tvclub.example', cookie: `tvclub_account=${session}`, ...extraHeaders } }, response);
    return { response, finished };
  }
  // Site sign-in can be enabled without configuring a default club Space.
  const missingSpace = visit(pilotClubPath + '/profile');
  await missingSpace.finished;
  assert.match(missingSpace.response.body, /Club membership is required/);
  for (const disconnected of [true, false]) {
    blockedRead = { started: Promise.withResolvers(), release: Promise.withResolvers() };
    const delayed = visit(slowClub);
    await blockedRead.started.promise;
    delayed.response.destroyed = disconnected;
    await visit(openedClub).finished;
    blockedRead.release.resolve();
    await delayed.finished;

    const home = visit('/');
    await home.finished;
    assert.ok(home.response.body.includes(`href="${openedClub}">Return to last club`));
    assert.equal(Boolean(delayed.response.body), !disconnected);
  }
  const refresh = visit(slowClub, { 'x-tv-club-design': 'refresh' });
  await refresh.finished;
  assert.match(refresh.response.body, /data-preference=/);
  const afterRefresh = visit('/');
  await afterRefresh.finished;
  assert.ok(afterRefresh.response.body.includes(`href="${openedClub}">Return to last club`));
  for (const route of [`people/${encodeURIComponent(did)}`, 'profile', 'appearance']) {
    await visit(openedClub).finished;
    const editor = visit(`${slowClub}/${route}`);
    await editor.finished;
    assert.match(editor.response.headers.get('Content-Security-Policy'), /manifest-src 'self'/);
    assert.match(editor.response.body, /rel="manifest" href="\/manifest.webmanifest"/);

    const home = visit('/');
    await home.finished;
    const lastVerifiedClub = route === 'appearance' ? openedClub : slowClub;
    assert.ok(home.response.body.includes(`href="${lastVerifiedClub}">Return to last club`));
  }
});

test('TV Club public and preview hosts preserve the old OAuth client and published invite links', async t => {
  const clubOrigin = 'https://tvclub.example';
  const clubPreviewOrigin = 'https://tvclub.preview.example';
  const path = '/clubs/neuromancer';
  const oldClient = { client_id: `https://media.example${path}/oauth-client-metadata.json` };
  const newClient = { client_id: `${clubOrigin}${path}/oauth-client-metadata.json` };
  const attempt = 'a'.repeat(64);
  const oldTvAttempt = 'b'.repeat(64);
  const authority = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const message = { uri: `at:space/${authority}/test.example.club/neuromancer/${authority}/test.example.post/2222222222223`,
    author: authority, text: 'A legacy media thread.', createdAt: '2026-12-05T23:00:00Z' };
  const { origin, store } = await pilot(t, {
    origin: 'https://media.example',
    clubOrigin, clubPreviewOrigin,
    fetchImpl: async () => new Response(null, { status: 404 }),
    clubSpace: { authority, read: async (_, topic) => ({ state: 'ready', canPost: true, posts: topic ? [message] : undefined }), oauth: {
      clientMetadata: oldClient,
      matchesBrowserState: async (state, id) => state === 'old-state' && id === attempt,
      client: { callback: async () => ({ state: attempt, session: { did: authority } }) },
    } },
    tvClubSpace: { authority, read: async () => ({ state: 'ready' }), oauth: {
      clientMetadata: newClient,
      matchesBrowserState: async (state, id) => state === 'tv-state' && id === oldTvAttempt,
      client: { callback: async () => ({ state: oldTvAttempt, session: { did: authority } }) },
    } },
  });
  const atHost = (...args) => requestAtHost(origin, ...args);
  const invite = path + '/episodes/1?invite=true';
  const permanentEpisode = pilotClubPath + '/episodes/1';
  const permanentInvite = permanentEpisode + '?invite=true';
  assert.equal((await atHost('media.example', invite, 'HEAD')).location, clubOrigin + permanentInvite);
  assert.equal((await atHost('media.example', permanentInvite)).location, clubOrigin + permanentInvite);
  assert.deepEqual(JSON.parse((await atHost('media.example', path + '/oauth-client-metadata.json')).body), oldClient);
  assert.deepEqual(JSON.parse((await atHost('tvclub.example', path + '/oauth-client-metadata.json')).body), newClient);
  assert.equal((await atHost('tvclub.preview.example', invite)).location, clubOrigin + permanentInvite);
  assert.equal((await atHost('tvclub.preview.example', path + '/oauth/callback?code=fixture')).status, 404);
  assert.equal((await atHost('tvclub.preview.example', path + '/login', 'POST')).status, 404);
  const home = await atHost('tvclub.example', '/');
  assert.equal(home.status, 200);
  assert.match(home.body, /Watch together\./);
  assert.ok(home.body.includes(`href="${pilotClubPath}">Open the Neuromancer club`));
  assert.ok(home.body.includes(`rel="canonical" href="${clubOrigin}/"`));
  assert.equal(home.cookie, undefined);
  assert.equal((await atHost('tvclub.example', '/tvclub-home.css')).status, 200);
  assert.equal((await atHost('tvclub.preview.example', '/')).location, clubOrigin + '/');
  assert.equal((await atHost('tvclub.example', invite)).location, clubOrigin + permanentInvite);
  const episode = await atHost('tvclub.example', permanentInvite);
  assert.equal(episode.status, 200);
  assert.ok(episode.body.includes(`rel="canonical" href="${clubOrigin}${permanentEpisode}"`));
  assert.match(episode.body, /data-resume-path="\/clubs\/neuromancer\/resume"/);
  assert.equal((await atHost('tvclub.example', '/shows')).location, 'https://media.example/shows');
  assert.equal((await atHost('tvclub.example', path + '/releases.ics')).location, clubOrigin + pilotClubPath + '/releases.ics');
  const calendar = await atHost('tvclub.example', pilotClubPath + '/releases.ics');
  assert.match(calendar.body, /UID:neuromancer-release-1@media.example/);
  assert.ok(calendar.body.replaceAll('\r\n ', '').includes('URL:https://media.example/shows/neuromancer/episodes/episode-1'));
  assert.equal(JSON.parse((await atHost('tvclub.example', permanentEpisode + '/event.json')).body).episodePage,
    'https://media.example/shows/neuromancer/episodes/episode-1');
  for (const suffix of ['/events.json', '/episodes/1/event.json']) {
    const legacyFeed = await atHost('tvclub.example', path + suffix);
    assert.equal(legacyFeed.location, clubOrigin + pilotClubPath + suffix);
    assert.equal(legacyFeed.cors, '*');
    assert.equal((await atHost('tvclub.example', pilotClubPath + suffix)).cors, '*');
  }
  store.set('club-browser', attempt, { id: attempt });
  const callback = await atHost('media.example', path + '/oauth/callback?state=old-state', 'GET', `media_club=${attempt}`);
  assert.equal(callback.status, 303);
  assert.equal(callback.location, path);
  const legacySession = await atHost('media.example', path, 'GET', callback.cookie);
  assert.equal(legacySession.status, 200);
  assert.ok(legacySession.body.includes(`rel="canonical" href="${clubOrigin}${pilotClubPath}"`));
  const movedSession = await atHost('media.example', pilotClubPath, 'GET', callback.cookie);
  assert.match(movedSession.body, /Manage the Space/);
  store.set('club-browser', attempt, { id: attempt });
  const standaloneCallback = await atHost('media.example', path + '/oauth/callback?state=old-state', 'GET', `media_tvclub=${attempt}`);
  assert.equal(standaloneCallback.status, 303);
  const key = clubPostKey(message.uri);
  const legacyThread = await atHost('media.example', path + `/episodes/1?thread=${key}`, 'GET', callback.cookie);
  assert.ok(legacyThread.body.includes(`href="${path}/episodes/1?thread=${key}&amp;message=${key}#message-${key}">Link to this message`));
  const sharePath = path + `/episodes/1?thread=${key}&message=${key}&share=1`;
  assert.ok(legacyThread.body.includes(`href="${sharePath.replaceAll('&', '&amp;')}#share-message"`));
  const reviewed = await atHost('media.example', sharePath, 'GET', callback.cookie);
  assert.ok(reviewed.body.includes(`value="${clubOrigin}${permanentEpisode}?thread=${key}&amp;message=${key}#message-${key}" readonly`));
  store.set('tvclub-browser', attempt, { id: attempt, viewer: { did: authority } });
  const bridged = await atHost('tvclub.example', path, 'GET', `media_club=${attempt}`);
  assert.equal(bridged.location, clubOrigin + pilotClubPath);
  assert.equal(bridged.cookie, `media_tvclub=${attempt}`);
  assert.match((await atHost('tvclub.example', pilotClubPath, 'GET', bridged.cookie)).body, /Manage the Space/);
  const fresh = await atHost('tvclub.example', pilotClubPath);
  assert.equal((await atHost('tvclub.example', path, 'GET', `${fresh.cookie}; media_club=${attempt}`)).cookie, bridged.cookie);
  const resumePath = path + '/resume';
  const resume = await atHost('tvclub.example', resumePath, 'GET', `${fresh.cookie}; media_club=${attempt}`);
  assert.equal(resume.status, 200);
  assert.equal(resume.cookie, bridged.cookie);
  assert.equal((await atHost('tvclub.example', resumePath, 'GET', fresh.cookie)).status, 204);
  assert.equal((await atHost('tvclub.example', resumePath, 'GET', `${bridged.cookie}; media_club=${attempt}`)).status, 204);
  store.set('tvclub-browser', oldTvAttempt, { id: oldTvAttempt, topic: 'episode-1' });
  store.set('tvclub-browser', 'c'.repeat(64), { id: 'c'.repeat(64), hostLogin: false });
  assert.equal((await atHost('tvclub.example', resumePath, 'GET', `media_tvclub=${'c'.repeat(64)}; media_club=${attempt}`)).status, 204);
  const inFlight = await atHost('tvclub.example', path + '/oauth/callback?state=tv-state', 'GET', `media_club=${oldTvAttempt}; media_tvclub=${attempt}`);
  assert.equal(inFlight.status, 303);
  assert.ok(inFlight.cookie.startsWith('media_tvclub='));
  assert.equal(inFlight.location, pilotClubPath + '/episodes/1');
});

test('a standalone club alias supports sign-in through the original OAuth callback', async t => {
  const authority = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  let attempt;
  const { origin, store } = await pilot(t, {
    clubSpace: { authority, oauth: {
      hostScope: 'host fixture scope',
      matchesBrowserState: async (state, id) => state === 'standalone' && id === attempt,
      client: {
        async authorize(did, { state }) {
          assert.equal(did, authority);
          attempt = state;
          return new URL('https://login.example/consent');
        },
        async callback() { return { state: attempt, session: { did: authority } }; },
      },
    } },
  });
  const alias = '/@host.example/club';
  store.claimClubAlias(pilotClubPath, alias);
  const host = browser(origin);
  const { response } = await host.page(alias + '/episodes/1');
  assert.equal(new URL(response.url).pathname, pilotClubPath + '/episodes/1');
  assert.match(response.headers.get('set-cookie'), /Path=\/clubs;/);
  assert.equal((await host.post(pilotClubPath + '/login', { as: 'host', topic: 'episode-1' })).status, 303);
  const callback = await host.page('/clubs/neuromancer/oauth/callback?state=standalone', 'manual');
  assert.equal(callback.response.headers.get('location'), pilotClubPath + '/episodes/1');
});

test('calendar events describe individual episodes and preserve the precision of the release evidence', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, { catalogDid });
  const calendarType = 'community.lexicon.calendar.event';
  const club = await fetch(`${origin}/clubs/neuromancer/events.json`).then(response => response.json());
  assert.equal(club.events.length, 10);
  const premiere = club.events.filter(entry => entry.date === '2027-01-22');
  assert.equal(premiere.length, 2);
  assert.equal(new Set(premiere.map(entry => entry.uri)).size, 2);
  for (const [index, event] of premiere.entries()) {
    assert.equal(event.kind, 'availability');
    assert.equal(event.episodePage, `${origin}/shows/neuromancer/episodes/episode-${index + 1}`);
    assert.equal(event.episodeUri, null);
    assert.equal(event.record.$type, calendarType);
    assert.equal(event.record.rsvpExpected, false);
    assert.equal(event.startTimeBasis, 'inferred');
    assert.equal(event.record.startsAt, '2027-01-22T00:00:00-05:00');
    assert.match(event.record.description, /Inferred start for calendar apps/);
    assert.equal(Object.hasOwn(event.record, 'endsAt'), false);
    assert.match(event.atmoRsvpUrl, /^https:\/\/atmo\.rsvp\/p\//);
    assert.deepEqual(await fetch(`${origin}${pilotClubPath}/episodes/${index + 1}/event.json`).then(response => response.json()), event);
  }
  assert.equal(club.events.at(-2).record.startsAt, '2027-03-12T00:00:00-05:00');
  assert.equal(club.events.at(-1).record.startsAt, '2027-03-19T00:00:00-04:00');
  const detail = await fetch(`${origin}/api/episodes/73-yards`).then(response => response.json());
  const broadcast = detail.events.find(entry => entry.kind === 'broadcast');
  const streaming = detail.events.find(entry => entry.kind === 'availability');
  assert.equal(broadcast.record.name, 'Doctor Who — 73 Yards · BBC One broadcast');
  assert.equal(streaming.record.name, 'Doctor Who — 73 Yards · Disney+ release');
  assert.equal(broadcast.record.startsAt, '2024-05-25T18:50:00+01:00');
  assert.match(broadcast.atmoRsvpUrl, /^https:\/\/atmo\.rsvp\/p\//);
  assert.equal(streaming.date, '2024-05-24');
  assert.equal(streaming.region, 'US');
  assert.equal(streaming.startTimeBasis, 'reported');
  assert.equal(streaming.record.startsAt, '2024-05-24T19:00:00-04:00');
  assert.ok(streaming.record.uris.some(link => link.name === 'Start time source'));
  for (const event of [broadcast, streaming]) {
    assert.equal(event.episodeUri, detail.episode.uri);
    assert.ok(event.record.uris.some(link => link.uri === detail.episode.uri));
  }
  const { records } = await fetch(`${origin}/api/catalog?scope=episode-events`).then(response => response.json());
  assert.equal(records.length, 21);
  assert.ok(records.every(entry => entry.collection === calendarType));
  assert.equal(records.find(entry => entry.rkey === '3n3v4k34hvn6b').record.name, broadcast.record.name);
  assert.equal(records.find(entry => entry.rkey === '3n3v4k34hvm6b').record.name, streaming.record.name);
  const joy = await fetch(`${origin}/api/episodes/doctor-who-2024-tvmaze-2956383`).then(response => response.json());
  assert.equal(joy.events.length, 2);
  assert.equal(joy.events[0].record.name, 'Doctor Who — Joy to the World · BBC One broadcast');
  assert.equal(joy.events[1].record.name, 'Doctor Who — Joy to the World · Disney+ release');
  assert.equal(Date.parse(joy.events[0].record.startsAt), Date.parse(joy.events[1].record.startsAt));
  assert.notEqual(joy.events[0].uri, joy.events[1].uri);
  assert.ok(joy.events.every(event => event.episodeUri === joy.episode.uri));
});

test('the OpenAPI episode schema covers canonical URLs and the event start basis', async t => {
  const { origin } = await pilot(t, { catalogDid: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa' });
  const get = path => fetch(origin + path).then(response => response.json());
  const [schema, detail, resolved, club] = await Promise.all([
    get('/docs/tools/openapi.json'), get('/api/episodes/73-yards'),
    get('/api/resolve?' + new URLSearchParams({ url: `${origin}/episodes/73-yards` })),
    get(pilotClubPath + '/events.json'),
  ]);
  const scope = schema.paths['/api/catalog'].get.parameters.find(parameter => parameter.name === 'scope');
  assert.deepEqual(scope.schema.enum, catalogBackfillScopes);
  assert.equal(schema.paths['/clubs/{id}/events.json'].get.parameters[0].schema.example, pilotClubPath.split('/').at(-1));
  assert.ok(schema.paths['/clubs/neuromancer/events.json'].get.responses['308'].headers.Location);
  const { Episode, EpisodeEvent } = schema.components.schemas;
  const canonicalPath = '/shows/doctor-who-2023/episodes/73-yards';
  for (const { episode } of [detail, resolved]) {
    assert.equal(episode.canonicalPath, canonicalPath);
    assert.equal(episode.canonicalUrl, origin + canonicalPath);
  }
  for (const name of ['canonicalPath', 'canonicalUrl']) assert.ok(Episode.required.includes(name));
  assert.equal(Episode.properties.canonicalPath.example, canonicalPath);
  assert.equal(new URL(Episode.properties.canonicalUrl.example).pathname, canonicalPath);

  const startBasis = EpisodeEvent.properties.startTimeBasis;
  assert.ok(EpisodeEvent.required.includes('startTimeBasis'));
  assert.deepEqual(startBasis.enum, ['reported', 'inferred', 'unknown']);
  assert.ok(detail.events.every(event => event.startTimeBasis === 'reported' && event.record.startsAt));
  assert.ok(club.events.every(event => event.startTimeBasis === 'inferred' && event.record.startsAt));
});

test('the event calendar combines verified publishers and keeps day precision and episode provenance', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const partnerDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const episodeUri = `at://${catalogDid}/${mediaCollections.episode}/doctor-who-2024-73-yards`;
  const seriesUri = `at://${catalogDid}/${mediaCollections.series}/doctor-who-2024`;
  let current;
  let published = { did: catalogDid, records: [
    { kind: 'episode', uri: episodeUri, value: { seriesUri, title: '73 Yards' } }, { kind: 'series', uri: seriesUri },
  ] };
  const { origin } = await pilot(t, {
    catalogDid, episodeCatalog: { did: catalogDid, current: async () => published },
    eventDirectory: { current: async () => current },
  });
  const opts = { origin, catalogDid };
  const broadcast = catalogEpisodeEvents({
    episode: { id: '73-yards', title: '73 Yards', path: '/episodes/73-yards', uri: episodeUri },
    series: { title: 'Doctor Who' },
  }, opts)
    .find(event => event.kind === 'broadcast');
  const release = clubEpisodeEvents(opts)[0];
  const partnerUri = `at://${partnerDid}/${eventCollection}/3n3v4k34hvp6b`;
  const publish = (event, pds) => ({ uri: event.uri, value: event.record, pds });
  current = { publishers: 2, unavailable: 0, records: [
    publish(broadcast, 'https://catalog.example'),
    publish(release, 'https://catalog.example'),
    { uri: partnerUri, pds: 'https://partner.example', value: {
      $type: eventCollection, name: 'A separately published repeat', createdAt: broadcast.record.createdAt,
      startsAt: '2027-01-23T20:30:00+00:00', uris: [{ uri: episodeUri }],
    } },
    { uri: `at://${partnerDid}/${eventCollection}/3n3v4k34hvr6b`, pds: 'https://partner.example', value: {
      $type: eventCollection, name: 'An undated repeat', createdAt: broadcast.record.createdAt, uris: [{ uri: episodeUri }],
    } },
    { uri: `at://${partnerDid}/${eventCollection}/3n3v4k34hvq6b`, pds: 'https://partner.example',
      value: { ...release.record, name: 'Another publisher claiming the local slot' } },
  ] };
  const all = await fetch(origin + '/events');
  assert.equal(all.status, 200);
  assert.equal(all.headers.get('set-cookie'), null);
  const html = await all.text();
  assert.match(html, /73 Yards/);
  assert.match(html, /A separately published repeat/);
  assert.match(html, /Neuromancer/);
  assert.match(html, /Inferred start/);
  assert.match(html, /Scheduled time/);
  assert.doesNotMatch(html, /Another publisher claiming the local slot/);
  assert.ok(html.includes(broadcast.smokeSignalUrl));
  assert.ok(html.includes(broadcast.atmoRsvpUrl));
  assert.ok(html.includes(partnerUri));
  assert.ok(html.includes('https://partner.example/xrpc/com.atproto.repo.getRecord?'));
  const filtered = await fetch(origin + '/events?show=doctor-who-2023').then(r => r.text());
  assert.match(filtered, /A separately published repeat/);
  assert.doesNotMatch(filtered, /Neuromancer — Episode 1/);
  const episodeHtml = await fetch(origin + '/episodes/73-yards').then(r => r.text());
  assert.match(episodeHtml, /A separately published repeat/);
  assert.ok(episodeHtml.includes(broadcast.smokeSignalUrl));
  assert.ok(episodeHtml.includes(broadcast.atmoRsvpUrl));
  assert.ok(episodeHtml.includes(`https://smokesignal.events/${partnerDid}/3n3v4k34hvp6b`));
  assert.ok(episodeHtml.includes(`https://atmo.rsvp/p/${partnerDid}/e/3n3v4k34hvp6b`));
  assert.ok(episodeHtml.includes(`https://smokesignal.events/${partnerDid}/3n3v4k34hvr6b`));
  assert.ok(!episodeHtml.includes(`https://atmo.rsvp/p/${partnerDid}/e/3n3v4k34hvr6b`));
  assert.doesNotMatch(episodeHtml, /Another publisher claiming the local slot|Neuromancer — Episode 1/);

  published = { did: catalogDid, records: [] };
  const withdrawn = await fetch(origin + '/events').then(r => r.text());
  assert.doesNotMatch(withdrawn, /73 Yards|A separately published repeat/);
  assert.match(withdrawn, /Neuromancer — Episode 1/);
  const withdrawnEpisode = await fetch(origin + '/episodes/73-yards').then(r => r.text());
  assert.doesNotMatch(withdrawnEpisode, /A separately published repeat/);
  assert.ok(!withdrawnEpisode.includes(broadcast.smokeSignalUrl));

  current = { publishers: 2, unavailable: 2, records: [] };
  const offline = await fetch(origin + '/events');
  assert.equal(offline.status, 503);
  assert.match(await offline.text(), /publishers are unavailable/);
});

test('Neuromancer club binds posts to the member session and topic and reserves management for the host', async t => {
  const authority = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const member = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const path = '/clubs/neuromancer';
  const data = [];
  let scope;
  let appState;
  let signedInDid;
  let sdkNonce;
  let created = false;
  let invited = false;
  let accessUnavailable = false;
  let publicReads = false;
  let publicMemberAvatar = true;
  let pauseRoster;
  let pauseProfileLookup;
  const spaceUri = `at:space/${authority}/com.verylittlegravitas.media.clubspace/neuromancer`;
  const uri = (did, index) => `${spaceUri}/${did}/com.verylittlegravitas.media.clubpost/${String(index).padStart(13, '2')}`;
  const avatar = did => `https://cdn.bsky.app/img/avatar/plain/${did}/bafkreiegqvxwt5fpn4l5m274bdfx5c4q6bozeoly43523n7shg25xaczly@jpeg`;
  data.push({ uri: uri(authority, 2), author: authority, topic: 'episode-1', text: 'Our original episode message.', createdAt: '2026-12-03T12:00:00Z' });
  const { origin } = await pilot(t, { async fetchImpl(url) {
    assert.equal(url.pathname, '/xrpc/app.bsky.actor.getProfile');
    const did = url.searchParams.get('actor');
    const host = did === authority;
    if (!host && pauseProfileLookup) {
      pauseProfileLookup.waiting.resolve();
      await pauseProfileLookup.resume.promise;
    }
    return Response.json({ did, handle: host ? 'Handle.Invalid' : 'member.example', labels: [],
      avatar: host || publicMemberAvatar ? avatar(did) : undefined,
      displayName: host ? 'Public Host Name' : 'Public Member Name', description: 'Bluesky bio' });
  }, clubSpace: {
    authority, uri: spaceUri,
    oauth: { hostScope: 'host scope', memberScope: 'member scope',
      async matchesBrowserState(state, id) { return state === sdkNonce && appState === id; },
      client: {
        async authorize(account, options) {
          assert.ok(['member.example', authority].includes(account));
          signedInDid = account === authority ? authority : member;
          sdkNonce = account === authority ? 'sdk-host-nonce' : 'sdk-member-nonce';
          scope = options.scope;
          appState = options.state;
          return new URL(`https://issuer.example/authorize?state=${sdkNonce}`);
        },
        async callback(params) {
          assert.equal(params.get('state'), sdkNonce);
          const state = appState;
          appState = undefined;
          return { state, session: { did: signedInDid } };
        },
      },
    },
    async canReadClubProfiles(did) {
      if (did === member && pauseRoster && --pauseRoster.remaining === 0) {
        pauseRoster.waiting.resolve();
        await pauseRoster.resume.promise;
      }
      return did === authority ? created : did === member && invited;
    },
    async read(did, topic) {
      if (accessUnavailable) throw new Error('Fixture policy check unavailable');
      if (did === authority && !created) return { state: 'setup' };
      if (did === member && !invited && !(publicReads && topic === 'episode-1')) return { state: 'invitation' };
      return { state: 'ready', canPost: did === authority || invited, partial: topic === 'teaser',
        posts: topic ? data.filter(post => post.topic === topic) : undefined };
    },
    async post(did, topic, text, fields) {
      if (text === 'Unconfirmed reply') throw new Error('Fixture unavailable');
      const address = uri(did, data.length + 3);
      data.push({ uri: address, author: did, topic, text, createdAt: '2026-12-04T12:00:00Z', ...fields });
      return address;
    },
    async create(did) { assert.equal(did, authority); created = true; },
    async member(did, target, invite) { assert.equal(did, authority); assert.equal(target, 'member.example'); invited = invite; },
  } });
  const fan = browser(origin);
  await fan.page(path + '/kickoff');
  assert.equal((await fan.post(path + '/post', { topic: 'kickoff', text: 'guest message' })).status, 401);
  const signIn = await fan.post(path + '/login', { handle: 'member.example', topic: 'kickoff' });
  assert.equal(signIn.status, 303);
  assert.equal(scope, 'member scope');
  const params = new URL(signIn.headers.get('location')).search;
  const otherBrowser = browser(origin);
  await otherBrowser.page(path);
  const wrongBrowser = await otherBrowser.page(path + '/oauth/callback' + params, 'manual');
  assert.equal(wrongBrowser.response.status, 400);
  assert.equal(wrongBrowser.html, 'Club sign-in expired.');
  const signedIn = await fan.page(path + '/oauth/callback' + params, 'manual');
  assert.equal(signedIn.response.status, 303, signedIn.html);
  assert.equal(signedIn.response.headers.get('location'), path + '/kickoff');
  assert.equal((await fan.page(path + '/oauth/callback' + params, 'manual')).response.status, 400);
  const uninvited = await fan.page(path + '/kickoff');
  assert.match(uninvited.html, /Invitation required/);
  assert.doesNotMatch(uninvited.html, /Post to the Space/);
  assert.doesNotMatch(uninvited.response.headers.get('content-security-policy'), /cdn\.bsky\.app/);
  accessUnavailable = true;
  const unavailable = await fan.page(path + '/episodes/1');
  assert.equal(unavailable.response.status, 200);
  assert.match(unavailable.html, /Club access unavailable/);
  assert.match(unavailable.html, /Episode 1/);
  assert.doesNotMatch(unavailable.html, /Our original episode message\.|Post to the Space/);
  const publicSchedule = await fan.page(path);
  assert.equal(publicSchedule.response.status, 200);
  assert.match(publicSchedule.html, /Watch schedule/);
  const publicCalendar = await fan.page(path + '/releases.ics');
  assert.equal(publicCalendar.response.status, 200);
  assert.match(publicCalendar.html, /BEGIN:VCALENDAR/);
  accessUnavailable = false;
  assert.equal((await fan.post(path + '/create', {})).status, 403);
  const hostLogin = await otherBrowser.post(path + '/login', { as: 'host' });
  assert.equal(hostLogin.status, 303);
  assert.equal(scope, 'host scope');
  const hostParams = new URL(hostLogin.headers.get('location')).search;
  const hostSignedIn = await otherBrowser.page(path + '/oauth/callback' + hostParams, 'manual');
  assert.equal(hostSignedIn.response.status, 303, hostSignedIn.html);
  const setup = await otherBrowser.page(path);
  assert.match(setup.html, /Set up the club Space/);
  assert.match(setup.html, /Create or verify Space/);
  assert.doesNotMatch(setup.html, /Invite member/);
  assert.equal((await otherBrowser.post(path + '/create', {})).headers.get('location'), path + '?notice=created');
  const { html: hostPage, response: hostResponse } = await otherBrowser.page(path);
  assert.match(hostPage, /Space ready/);
  assert.ok(hostPage.includes(`Hosted by ${authority}`));
  assert.doesNotMatch(hostPage, /Hosted by @handle\.invalid/i);
  assert.match(hostResponse.headers.get('content-security-policy'), /img-src 'self' https:\/\/cdn\.bsky\.app\/img\/avatar\/plain\//);
  assert.match(hostPage, /<input[^>]+name="member"[^>]+data-actor-query/);
  assert.ok(hostPage.includes(`href="${path}?share=1#share-club"`));
  assert.ok((await otherBrowser.page(path + '?share=1')).html.includes(`value="${origin}${pilotClubPath}"`));
  const editorPath = path + '/appearance';
  assert.equal((await fan.page(editorPath)).response.status, 403);
  const editor = await otherBrowser.page(editorPath);
  assert.equal(editor.response.status, 200);
  assert.match(editor.response.headers.get('content-security-policy'), /img-src 'self' blob:;/);
  assert.match(editor.html, /multipart\/form-data/);
  assert.match(editor.html, /Club name <input[^>]+aria-describedby="club-name-help"/);
  assert.match(editor.html, /Your club name appears on the public club page and in link previews/);
  const revision = html => /name="revision" value="([^"]*)"/.exec(html)[1];
  const form = new FormData();
  form.set('revision', revision(editor.html));
  form.set('title', 'A <Neuromancer> Watch Club');
  form.set('invitation', 'Watch an episode when you can. Then come talk about it.');
  form.set('coverMode', 'keep');
  form.set('alt', 'Rail tracks over a rain-soaked city');
  form.set('image', new Blob([await readFile(new URL('../public/docs/examples/compose.png', import.meta.url))], { type: 'image/png' }), 'arbitrary.png');
  assert.equal((await fan.post(editorPath, form)).status, 403);
  assert.equal((await otherBrowser.post(editorPath, form)).status, 303);
  assert.equal((await otherBrowser.post(editorPath, form)).status, 409);
  const guest = browser(origin);
  const customized = (await guest.page(path)).html;
  assert.match(customized, /<h1 class="club-hero-title">A &lt;Neuromancer&gt; Watch Club<\/h1>/);
  assert.match(customized, /property="og:title" content="A &lt;Neuromancer&gt; Watch Club"/);
  assert.ok(customized.includes(`rel="canonical" href="${origin}${pilotClubPath}"`));
  assert.match(customized, /Watch an episode when you can/);
  assert.match(customized, /alt="Rail tracks over a rain-soaked city"/);
  const cover = /property="og:image" content="([^"]+)"/.exec(customized)[1];
  assert.equal(new URL(cover).pathname, pilotClubPath + '/cover.jpg');
  const image = await fetch(cover);
  assert.match(image.headers.get('content-type'), /^image\/jpeg/);
  assert.equal(Buffer.from(await image.arrayBuffer()).subarray(0, 2).toString('hex'), 'ffd8');
  assert.doesNotMatch(customized, /Edit club page|arbitrary\.png/);
  const next = await otherBrowser.page(editorPath);
  form.set('revision', revision(next.html));
  form.set('image', new Blob(['<svg/>'], { type: 'image/png' }), 'fake.png');
  const rejected = await otherBrowser.post(editorPath, form);
  assert.equal(rejected.status, 400);
  assert.match(await rejected.text(), /Choose a readable JPEG, PNG, or WebP/);
  assert.match((await guest.page(path)).html, /A &lt;Neuromancer&gt; Watch Club/);
  const fallback = new FormData();
  for (const [key, value] of Object.entries({
    title: 'Neuromancer TV Club', invitation: 'Come discuss the show.', revision: revision(next.html), coverMode: 'none',
  })) fallback.set(key, value);
  assert.equal((await otherBrowser.post(editorPath, fallback)).status, 303);
  assert.doesNotMatch((await guest.page(path)).html, /property="og:image"/);
  await otherBrowser.page(path);
  assert.equal((await otherBrowser.post(path + '/member', { member: 'member.example', action: 'invite' })).headers.get('location'), path + '?notice=invited');
  const episode = path + '/episodes/1';
  const released = clubTopic('episode-1');
  const scheduled = released.date;
  delete released.date;
  t.after(() => { released.date = scheduled; });
  const topic = await fan.page(episode);
  assert.match(topic.html, /Start a thread/);
  assert.doesNotMatch(topic.html, /Apple TV release <time|All pre-premiere discussions/);
  const undatedCalendar = await fetch(`${origin}${path}/releases.ics`).then(response => response.text());
  assert.equal(undatedCalendar.match(/BEGIN:VEVENT/g)?.length, 9);
  assert.ok(undatedCalendar.replaceAll('\r\n ', '').includes('/shows/neuromancer/episodes/episode-2\r\n'));
  assert.match(topic.html, /<summary>Start a thread<\/summary><form[^>]*>[\s\S]*?Keep book spoilers out\.[\s\S]*?aria-describedby="start-thread-spoilers"[\s\S]*?<\/form>/);
  assert.match(topic.html, /Oldest threads/);
  assert.match(topic.html, /Our original episode message/);
  const started = await fan.post(path + '/post', { topic: 'episode-1', subject: 'Opening scene', text: 'What I noticed in the opening.' });
  const thread = started.headers.get('location');
  assert.match(thread, /\/episodes\/1\?thread=/);
  const threadPage = await otherBrowser.page(thread);
  assert.match(threadPage.html, /Opening scene/);
  assert.match(threadPage.html, /<summary>Reply<\/summary><form[^>]*>[\s\S]*?Keep book spoilers out\.[\s\S]*?aria-describedby="reply-[a-f0-9]{32}-spoilers"[\s\S]*?<\/form>/);
  assert.match(threadPage.html, /What I noticed in the opening/);
  assert.match(threadPage.html, /Public Member Name/);
  assert.ok(threadPage.html.includes(avatar(member)));
  const profilePath = path + '/profile';
  const profilePreview = await fan.page(profilePath + '?import=bluesky');
  assert.match(profilePreview.html, /value="Public Member Name"/);
  assert.match(profilePreview.html, /Bluesky bio/);
  assert.ok(profilePreview.html.includes(`https://bsky.app/profile/${encodeURIComponent(member)}`));
  const profile = new FormData();
  for (const [key, value] of Object.entries({ revision: '', displayName: 'Club Member Name', description: 'Club-only bio', avatarMode: 'bluesky' })) {
    profile.set(key, value);
  }
  assert.equal((await fan.post(profilePath, profile)).status, 303);
  const renamed = await otherBrowser.page(thread);
  assert.match(renamed.html, /Club Member Name/);
  assert.ok(renamed.html.includes(avatar(member)));
  const peoplePath = `${path}/people/${encodeURIComponent(member)}`;
  assert.match((await otherBrowser.page(peoplePath)).html, /Club-only bio/);
  assert.equal((await guest.page(peoplePath)).response.status, 404);
  assert.doesNotMatch((await guest.page(thread)).html, /Club Member Name|Public Member Name|cdn\.bsky\.app\/img\/avatar\/plain\/did/);
  profile.set('revision', revision((await fan.page(profilePath)).html));
  profile.set('avatarMode', 'upload');
  profile.set('image', new Blob(['<svg/>'], { type: 'image/png' }), 'avatar.png');
  const invalidPhoto = await fan.post(profilePath, profile);
  assert.equal(invalidPhoto.status, 400);
  assert.match(await invalidPhoto.text(), /<option value="upload" selected>/);
  profile.set('image', new Blob([await readFile(new URL('../public/docs/examples/compose.png', import.meta.url))], { type: 'image/png' }), 'avatar.png');
  assert.equal((await fan.post(profilePath, profile)).status, 303);
  const withPhoto = await otherBrowser.page(thread);
  const avatarData = /src="(data:image\/jpeg;base64,[^"]+)"/.exec(withPhoto.html)[1];
  assert.equal(Buffer.from(avatarData.split(',')[1], 'base64').subarray(0, 3).toString('hex'), 'ffd8ff');
  assert.match(withPhoto.response.headers.get('content-security-policy'), /img-src [^;]+ data:/);
  assert.match(withPhoto.response.headers.get('cache-control'), /no-store/);
  assert.doesNotMatch((await guest.page(thread)).html, /data:image\/jpeg/);
  publicMemberAvatar = false;
  const importWithoutPhoto = await fan.page(profilePath + '?import=bluesky');
  assert.match(importWithoutPhoto.html, /<option value="keep" selected>/);
  assert.ok(importWithoutPhoto.html.includes(avatarData));
  publicMemberAvatar = true;
  const root = /name="root" value="([^"]+)"/.exec(threadPage.html)[1];
  const reply = await otherBrowser.post(path + '/post', { topic: 'episode-1', root, parent: root, text: 'An invited reply.' });
  assert.equal(reply.status, 303);
  assert.match(reply.headers.get('location'), /#message-[a-f0-9]{32}$/);
  const replied = (await fan.page(reply.headers.get('location'))).html;
  assert.match(replied, /An invited reply/);
  assert.match(replied, /Public Host Name/);
  assert.ok(replied.includes(avatar(authority)));
  assert.equal((replied.match(/Link to this message/g) ?? []).length, 2);
  released.date = scheduled;
  const unconfirmed = await fan.post(path + '/post', { topic: 'episode-1', root, parent: root, text: 'Unconfirmed reply' });
  assert.match(unconfirmed.headers.get('location'), /\/episodes\/1\?thread=[a-f0-9]{32}&notice=post-failed$/);
  const guestThread = await browser(origin).page(thread);
  assert.doesNotMatch(guestThread.html, /Opening scene|An invited reply/);
  assert.match(guestThread.response.headers.get('cache-control'), /no-store/);
  assert.match((await fan.page(path + '/kickoff')).html, /Start a thread/);
  assert.equal((await fan.post(path + '/post', { topic: 'episode-11', text: 'wrong topic' })).status, 400);
  assert.equal((await fan.post(path + '/post', { topic: 'kickoff', text: '<b>Still just text</b>' })).status, 303);
  assert.equal(data.filter(post => post.topic === 'kickoff').length, 1);
  const personal = await fan.page(path + '/kickoff');
  assert.match(personal.response.headers.get('cache-control'), /no-store/);
  assert.match(personal.html, /&lt;b&gt;Still just text&lt;\/b&gt;/);
  assert.doesNotMatch((await fan.page(path + '/episodes/1')).html, /Still just text/);
  assert.doesNotMatch((await browser(origin).page(path + '/kickoff')).html, /Still just text/);
  assert.match((await otherBrowser.page(path + '/kickoff')).html, /Still just text/);
  assert.match((await fan.page(path + '/teaser')).html, /Some club history may be missing/);
  assert.equal((await fan.post(path + '/post', { topic: 'teaser', text: 'Teaser details' })).status, 303);
  assert.doesNotMatch((await fan.page(path + '/expectations')).html, /Teaser details/);
  await otherBrowser.page(path);
  pauseProfileLookup = { waiting: Promise.withResolvers(), resume: Promise.withResolvers() };
  const delayedProfile = fan.page(profilePath + '?import=bluesky');
  await pauseProfileLookup.waiting.promise;
  assert.equal((await otherBrowser.post(path + '/member', { member: 'member.example', action: 'revoke' })).headers.get('location'), path + '?notice=revoked');
  pauseProfileLookup.resume.resolve();
  pauseProfileLookup = undefined;
  const deniedProfile = await delayedProfile;
  assert.equal(deniedProfile.response.status, 403);
  assert.doesNotMatch(deniedProfile.html, /Club-only bio|data:image\/jpeg/);
  const revoked = await fan.page(path + '/kickoff');
  assert.match(revoked.html, /Invitation required/);
  assert.doesNotMatch(revoked.html, /Still just text/);
  assert.equal((await fan.page(profilePath)).response.status, 403);
  publicReads = true;
  const signedInOutsider = await fan.page(thread);
  assert.match(signedInOutsider.html, /Opening scene/);
  assert.match(signedInOutsider.html, /Public Member Name/);
  assert.doesNotMatch(signedInOutsider.html, /<textarea[^>]+name="text"|action="[^"]+\/post"/);
  assert.doesNotMatch(signedInOutsider.html, /Club Member Name|Club-only bio|Edit club profile|data:image\/jpeg/);
  assert.equal((await fan.page(peoplePath)).response.status, 404);
  await otherBrowser.post(path + '/member', { member: 'member.example', action: 'invite' });
  profile.set('revision', revision((await fan.page(profilePath)).html));
  profile.set('displayName', 'Late write after sign-out');
  profile.set('avatarMode', 'keep');
  pauseRoster = { remaining: 2, waiting: Promise.withResolvers(), resume: Promise.withResolvers() };
  const saving = fan.post(profilePath, profile);
  await pauseRoster.waiting.promise;
  await fan.post(path + '/logout', {});
  pauseRoster.resume.resolve();
  assert.equal((await saving).status, 403);
  assert.doesNotMatch((await otherBrowser.page(thread)).html, /Late write after sign-out/);
});

test('account fields suggest public Bluesky actors with only permitted avatar URLs', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const cid = 'bafkreiegqvxwt5fpn4l5m274bdfx5c4q6bozeoly43523n7shg25xaczly';
  const imageOrigin = 'https://cdn.bsky.app';
  const avatar = `${imageOrigin}/img/avatar/plain/${did}/${cid}`;
  const calls = [];
  const { origin } = await pilot(t, { at: {}, pilotTester: { did, handle: 'tester.example' }, clubSpace: { oauth: {} }, fetchImpl: async (url, options) => {
    calls.push({ url: new URL(url), options });
    return Response.json({ actors: [
      { did, handle: 'dan.example.com', displayName: 'Dan Example', labels: [], avatar },
      { did, handle: 'dawn.example.com', displayName: 'Dan Example', labels: [], avatar: avatar + '@jpeg' },
      { did, handle: 'untrusted.example.com', labels: [], avatar: avatar.replace('cdn.bsky.app', 'cdn.bsky.app.example') },
      { did, handle: 'other-path.example.com', labels: [], avatar: avatar.replace('/img/avatar/', '/img/banner/') },
      { did, handle: 'other-author.example.com', labels: [], avatar: avatar.replace(did, 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb') },
      { did, handle: 'hidden.example.com', displayName: 'Hidden', labels: [{ val: '!no-unauthenticated' }], avatar },
      { did, handle: 'handle.invalid', displayName: 'Invalid', labels: [] },
    ] });
  } });
  for (const path of ['/episodes/73-yards', '/clubs/neuromancer']) {
    const page = await fetch(origin + path);
    assert.match(page.headers.get('content-security-policy'), /connect-src 'self'/);
    assert.match(page.headers.get('content-security-policy'), /img-src 'self' https:\/\/cdn\.bsky\.app\/img\/avatar\/plain\//);
    const html = await page.text();
    assert.match(html, /<input[^>]+name="handle"[^>]+data-actor-query/);
    assert.match(html, /src="\/actor-picker\.js"/);
  }
  assert.equal((await fetch(origin + '/actor-picker.js')).status, 200);
  assert.equal((await fetch(origin + '/actor-picker.css')).status, 200);
  const endpoint = origin + '/api/actors/typeahead';
  const empty = await fetch(endpoint + '?q=' + encodeURIComponent('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'));
  assert.deepEqual(await empty.json(), { actors: [] });
  assert.equal(calls.length, 0);
  const matches = await fetch(endpoint + '?q=' + encodeURIComponent('@Dan Example'));
  assert.equal(matches.status, 200);
  assert.equal(matches.headers.get('set-cookie'), null);
  assert.doesNotMatch(matches.headers.get('content-security-policy'), /cdn\.bsky\.app/);
  assert.deepEqual(await matches.json(), { actors: [
    { handle: 'dan.example.com', displayName: 'Dan Example', avatar },
    { handle: 'dawn.example.com', displayName: 'Dan Example', avatar: avatar + '@jpeg' },
    { handle: 'untrusted.example.com', displayName: '' },
    { handle: 'other-path.example.com', displayName: '' },
    { handle: 'other-author.example.com', displayName: '' },
  ] });
  const [{ url, options }] = calls;
  assert.equal(url.origin + url.pathname, 'https://public.api.bsky.app/xrpc/app.bsky.actor.searchActorsTypeahead');
  assert.equal(url.searchParams.get('q'), 'Dan Example');
  assert.equal(options.credentials, 'omit');
});

test('guests get a canonical share card, source links and ten Widow’s Bay pages with Apple watch links', async t => {
  const { origin } = await pilot(t, { staticInspector: async () => true });
  const guest = browser(origin);
  const { html } = await guest.page();
  assert.match(html, /property="og:title"/);
  assert.match(html, /name="twitter:card"/);
  assert.match(html, /fanfare\.metafilter\.com\/24173/);
  const watchLinks = new Set();
  for (let number = 1; number <= 10; number++) {
    const id = `widows-bay-s01e${String(number).padStart(2, '0')}`;
    const episode = await guest.page(`/episodes/${id}`);
    assert.equal(episode.response.status, 200);
    assert.match(episode.response.url, /\/shows\/widows-bay\/episodes\//);
    assert.ok(episode.html.includes(`rel="canonical" href="${episode.response.url}"`));
    const link = /href="(https:\/\/tv\.apple\.com\/us\/episode\/[^\"]+)"/.exec(episode.html)?.[1];
    assert.ok(link, `missing Apple watch link for ${id}`);
    watchLinks.add(link);
  }
  assert.equal(watchLinks.size, 10);
});

test('episode HTML and JSON hide source metadata when fresh visibility checks fail', async t => {
  let visible = true;
  const { origin } = await pilot(t, { staticInspector: async ({ source }) => {
    if (source === 'Reddit') throw new Error('Source unavailable');
    return visible;
  } });
  const guest = browser(origin);
  const api = () => fetch(`${origin}/api/episodes/73-yards`);
  assert.match((await guest.page()).html, /FanFare episode discussion/);
  const listed = await api();
  assert.match(listed.headers.get('cache-control'), /no-store/);
  assert.deepEqual((await listed.json()).discussions.map(({ source }) => source), ['FanFare']);
  visible = false;
  const { html, response } = await guest.page();
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.doesNotMatch(html, /FanFare episode discussion|metafilter\.com\/24173|Post-episode discussion/);
  assert.deepEqual((await (await api()).json()).discussions, []);
});

test('guests can read and resolve a seasonless Doctor Who special without linking a serial to the wrong part', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, { catalogDid, mappingPublisherDids: [catalogDid] });
  const id = 'doctor-who-1963-tvmaze-324313';
  const path = `/episodes/${id}`;
  const page = await browser(origin).page(path);
  assert.equal(page.response.status, 200);
  assert.match(page.html, /The Five Doctors/);
  assert.match(page.html, /Special<\/p>/);
  assert.match(page.html, /CC BY-SA 4.0/);
  const response = await fetch(`${origin}/api${path}`).then(res => res.json());
  assert.equal(response.season, null);
  assert.equal(response.episode.seasonUri, undefined);
  assert.equal(response.episode.kind, 'special');
  const resolve = url => fetch(`${origin}/api/resolve?${new URLSearchParams({ url })}`);
  const matched = await resolve(origin + path).then(res => res.json());
  assert.equal(matched.episode.uri, response.episode.uri);
  assert.equal((await resolve('https://www.doctorwho.tv/stories/an-unearthly-child')).status, 404);
  const backfill = await fetch(`${origin}/api/catalog?scope=doctor-who`).then(res => res.json());
  assert.equal(backfill.records.length, 1087);
  assert.equal(backfill.records.find(row => row.rkey === id).record.seasonUri, undefined);
});

test('franchise episode aliases preserve stable shares and resolve only in the correct catalog context', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, { catalogDid });
  const path = '/franchises/whoniverse/series/doctor-who-2023/seasons/1/episodes/73-yards';
  const response = await fetch(origin + path + '?from=franchise', { redirect: 'manual' });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('location'), '/shows/doctor-who-2023/episodes/73-yards?from=franchise');
  const head = await fetch(origin + '/series/widows-bay/seasons/1/episodes/2', { method: 'HEAD', redirect: 'manual' });
  assert.equal(head.status, 308);
  assert.equal(head.headers.get('location'), '/shows/widows-bay/episodes/lodging');
  assert.equal((await fetch(origin + path.replace('/seasons/1/', '/seasons/2/'))).status, 404);
  assert.equal((await fetch(origin + path.replace('/whoniverse/', '/star-trek/'))).status, 404);
  const resolve = url => fetch(origin + '/api/resolve?' + new URLSearchParams({ url }));
  const resolved = await (await resolve(origin + path)).json();
  assert.equal(resolved.episode.uri, `at://${catalogDid}/${mediaCollections.episode}/doctor-who-2024-73-yards`);
  assert.equal((await resolve('https://other.example' + path)).status, 404);
  const canonical = await (await fetch(origin + '/episodes/73-yards')).text();
  assert.ok(canonical.includes(`rel="canonical" href="${origin}/shows/doctor-who-2023/episodes/73-yards"`));
  assert.match(canonical, /href="\/franchises\/whoniverse"/);
  const starTrek = await (await fetch(origin + '/franchises/star-trek')).text();
  assert.match(starTrek, /Star Trek: Short Treks/);
  assert.match(starTrek, /Star Trek: very Short Treks/);
  assert.doesNotMatch(starTrek, /Section 31|Star Trek: Khan/);
  const archive = await (await fetch(origin + '/catalog/franchise/star-trek')).text();
  assert.match(archive, /Section 31/);
  assert.match(archive, /Star Trek: Khan/);
});

test('owned episode URLs outrank external claims in the resolver and the discussion queue', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const reviewerDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const original = `at://${catalogDid}/${mediaCollections.episode}/doctor-who-2024-73-yards`;
  const wrong = `at://${catalogDid}/${mediaCollections.episode}/widows-bay-s01e01`;
  const post = { uri: `at://${reviewerDid}/app.bsky.feed.post/3abc`, url: 'https://bsky.app/profile/curator.example/post/3abc' };
  const alias = '/catalog/franchise/whoniverse/show/doctor-who-2023/season/1/episode/4';
  let snapshot;
  const { origin } = await pilot(t, {
    catalogDid, mappingPublisherDids: [reviewerDid], mappingDirectory: { current: async () => snapshot },
    inspector: async (url, { media }) => resolveEpisodeLink(origin + alias, media) ? { status: 'eligible', post } : { status: 'unavailable' },
  });
  const claim = { source: 'episode-page', externalId: '73-yards', url: `${origin}/episodes/73-yards`, publisherDid: reviewerDid, episodeUri: wrong };
  snapshot = { available: true, claims: [claim, { ...claim, externalId: 'unknown', url: `${origin}/episodes/unknown` }] };
  const resolve = path => fetch(`${origin}/api/resolve?${new URLSearchParams({ url: origin + path })}`);
  for (const path of [alias, '/episodes/73-yards']) assert.equal((await (await resolve(path)).json()).episode.uri, original);
  assert.equal((await resolve('/episodes/unknown')).status, 404);
  const moderator = browser(origin);
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  await moderator.page();
  await moderator.post('/episode/mention', { url: post.url });
  assert.equal((await moderator.post('/episode/moderate', { key: post.uri, action: 'list' })).status, 303);
  const guest = browser(origin);
  assert.ok((await guest.page()).html.includes(post.url));
  assert.ok(!(await guest.page('/episodes/widows-bay-s01e01')).html.includes(post.url));
  snapshot = { available: false, claims: [] };
  assert.equal((await (await resolve(alias)).json()).episode.uri, original);
  assert.ok((await guest.page()).html.includes(post.url));
});

test('the live proof of concept reserves media sign-in for the configured handle and DID', async t => {
  const tester = { did: 'did:plc:' + 'a'.repeat(24), handle: 'tester.example' };
  const other = 'did:plc:' + 'b'.repeat(24);
  let state;
  let authorizedAs = other;
  const attempts = [];
  const at = { scope: 'atproto', client: {
    async authorize(handle, options) {
      attempts.push(handle);
      state = options.state;
      return new URL('https://provider.example/authorize');
    },
    async callback() { return { state, session: { did: authorizedAs } }; },
  } };
  const { origin } = await pilot(t, { at, pilotTester: tester, pilotKem: async () => ({ hasKem: false }) });
  const visitor = browser(origin);
  const home = await visitor.page('/');
  assert.match(home.html, /Media Discussions · Proof of concept[\s\S]*Doctor Who · 73 Yards/);
  const { html } = await visitor.page();
  assert.match(html, /Proof of concept[\s\S]*Visitors have read-only access/);
  assert.match(html, /<details[^>]*><summary>Tester sign-in/);
  assert.doesNotMatch(html, /Join the discussion|Sign in to reply|action="\/episode\/(reply|mention|watch)"/);
  const shared = await visitor.page('/shows/neuromancer/episodes/episode-1');
  assert.match(shared.html, /property="og:site_name" content="ATProto Media"/);
  assert.doesNotMatch(shared.html, /Media Discussions|Proof of concept|Tester sign-in/);
  assert.equal((await visitor.post('/login', { handle: 'someone.example' })).status, 403);
  assert.deepEqual(attempts, []);
  assert.equal((await visitor.post('/login', { handle: tester.handle })).status, 303);
  assert.equal((await visitor.page('/oauth/callback?state=fixture', 'manual')).response.status, 403);
  assert.doesNotMatch((await visitor.page()).html, /action="\/episode\/reply"/);
  authorizedAs = tester.did;
  assert.equal((await visitor.post('/login', { handle: tester.handle })).status, 303);
  assert.equal((await visitor.page('/oauth/callback?state=fixture', 'manual')).response.status, 303);
  assert.match((await visitor.page()).html, /Replies are public[\s\S]*action="\/episode\/reply"/);
});

test('a removed or replaced PoC tester cannot use a saved media session', async t => {
  const did = 'did:plc:' + 'a'.repeat(24);
  const id = 'b'.repeat(64);
  const csrf = 'c'.repeat(64);
  const calls = [];
  const at = { client: { async authorize() { calls.push('authorize'); }, async restore() { calls.push('restore'); } },
    watchSupport: { async get() { calls.push('watch'); } } };
  for (const pilotTester of [undefined, { did: 'did:plc:' + 'd'.repeat(24), handle: 'replacement.example' }]) {
    const { origin, store } = await pilot(t, { at, pilotTester, pilotKem: async () => ({ hasKem: true }) });
    store.set('browser', id, { id, csrf, viewer: { did } });
    const headers = { cookie: 'media_pilot=' + id, origin };
    const html = await (await fetch(origin + '/episodes/73-yards', { headers })).text();
    assert.doesNotMatch(html, /Your account|action="\/episode\//);
    if (!pilotTester) assert.doesNotMatch(html, /Tester sign-in|action="\/login"/);
    for (const path of ['/login', '/episode/reply', '/episode/watch', '/episode/mention', '/episode/moderate']) {
      const body = new URLSearchParams({ _csrf: csrf, handle: 'tester.example', text: 'Example', watched: 'true' });
      const response = await fetch(origin + path, { method: 'POST', headers, body, redirect: 'manual' });
      assert.equal(response.status, path === '/login' ? 403 : 401);
    }
  }
  assert.deepEqual(calls, []);
});

test('the full app homepage stays at root and links to all eight Blade Runner episodes through the catalog', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, { catalogDid });
  const home = await fetch(origin, { redirect: 'manual' });
  assert.equal(home.status, 200);
  assert.match(await home.text(), /href="\/shows\/blade-runner-2099"/);
  const season = await fetch(`${origin}/catalog/show/blade-runner-2099/season/1`);
  assert.equal(season.status, 200);
  const paths = Array.from((await season.text()).matchAll(/href="(\/shows\/blade-runner-2099\/episodes\/[^"]+)"/g), match => match[1]);
  assert.equal(new Set(paths).size, 8);
  for (const path of paths) {
    const episode = await fetch(origin + path);
    assert.equal(episode.status, 200);
    assert.match(await episode.text(), /href="https:\/\/www\.primevideo\.com\/detail\/[A-Z0-9]+"/);
  }
  const manifest = await fetch(`${origin}/api/catalog?scope=blade-runner-2099`).then(res => res.json());
  assert.equal(manifest.records.length, 10);
});

test('television fixtures are browsable and keep original, remake and crossover episode identities separate', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, { catalogDid });
  const get = path => fetch(origin + path);
  const { records } = await (await get('/api/catalog?scope=television-fixtures')).json();
  const byKey = new Map(records.map(row => [row.rkey, row.record]));

  const battlestar = await (await get('/catalog/franchise/battlestar-galactica')).text();
  for (const key of ['battlestar-galactica-1978', 'battlestar-galactica-2003-miniseries', 'battlestar-galactica-2004']) {
    assert.ok(battlestar.includes(`/shows/${key}`));
    assert.equal(byKey.get(key).$type, mediaCollections.series);
  }
  const power = await (await get('/catalog/franchise/power-rangers')).text();
  assert.match(power, /href="\/shows\/power-rangers-dino-fury"/);
  assert.doesNotMatch(power, /href="\/shows\/kishiryu-sentai-ryusoulger"/);
  assert.equal(byKey.get('power-rangers-dino-fury-season-1').number, 1);
  assert.equal(byKey.get('mighty-morphin-power-rangers-once-and-always').seasonUri, undefined);

  const conan = ['detective-conan-ytv-k19960408', 'detective-conan-ytv-k20210306', 'detective-conan-ytv-k20210313'];
  assert.deepEqual(conan.map(key => byKey.get(key).episodeNumber), [11, 1000, 1001]);
  assert.ok(conan.every(key => byKey.get(key).seasonUri === undefined));
  const original = await (await get(`/episodes/${conan[0]}`)).text();
  assert.match(original, /Episode 11/);
  const path = '/catalog/show/the-simpsons/season/36/episode/5';
  const alias = await fetch(origin + path, { redirect: 'manual' });
  assert.equal(alias.status, 308);
  const canonical = '/shows/the-simpsons/episodes/treehouse-of-horror-xxxv';
  assert.equal(alias.headers.get('location'), canonical);
  const resolved = await (await get('/api/resolve?' + new URLSearchParams({ url: origin + path }))).json();
  assert.equal(resolved.episode.canonicalPath, canonical);
  assert.equal(resolved.episode.path, '/episodes/the-simpsons-tvmaze-3034363');
  assert.equal(resolved.episode.episodeNumber, 5);
  const crossover = byKey.get('the-simpsons-disney-plus-3ffb8049-a23a-4251-b0f6-8a70386919e2');
  assert.ok(crossover.seriesUri.endsWith('/the-simpsons'));
  assert.equal(crossover.seasonUri, undefined);
});

test('signed-out crawlers receive canonical show metadata and the existing episode card', async t => {
  const { origin } = await pilot(t);
  const showPath = '/shows/doctor-who-2023';
  const headers = { 'User-Agent': 'PreviewFixture/1.0' };
  const response = await fetch(`${origin}${showPath}?source=fixture`, { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  const head = (await response.text()).split('</head>')[0];
  const meta = key => head.match(new RegExp(`(?:name|property)="${key}" content="([^"]*)"`))?.[1];
  assert.ok(head.includes(`<link rel="canonical" href="${origin}${showPath}">`));
  assert.equal(meta('og:url'), origin + showPath);
  assert.equal(meta('og:title'), 'Doctor Who (2023–)');
  assert.equal(meta('og:description'), 'Browse episodes and find discussions for Doctor Who (2023–).');
  assert.equal(meta('twitter:card'), 'summary_large_image');
  const expectedImage = `${origin}/og/episode.png`;
  assert.equal(meta('og:image'), expectedImage);
  assert.equal(meta('og:image:alt'), 'Episode threads over an abstract indigo landscape');
  for (const key of ['title', 'description', 'image', 'image:alt']) assert.equal(meta(`twitter:${key}`), meta(`og:${key}`));
  const image = await fetch(expectedImage, { headers });
  assert.equal(image.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.equal(bytes.readUInt32BE(16), 1200);
  assert.equal(bytes.readUInt32BE(20), 630);
  const episode = await fetch(`${origin}${showPath}/episodes/73-yards`, { headers }).then(result => result.text());
  assert.ok(episode.includes(`<meta property="og:image" content="${origin}/og/73-yards.png">`));
});

test('BBC links preserve subject scope and only exact episode PIDs enter the additive manifest', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const claims = buildBackfillRecords('bbc', { catalogDid, publicOrigin: 'https://media.example.com' })
    .map(({ record }) => ({ ...record, publisherDid: catalogDid }));
  const { origin } = await pilot(t, {
    catalogDid, mappingDirectory: { current: async () => ({ available: true, claims }) },
  });
  const key = 'doctor-who-1963-tvmaze-67360';
  const detail = await fetch(`${origin}/api/episodes/${key}`).then(res => res.json());
  const original = detail.episode.bbcProgrammes.find(({ pid }) => pid === 'b03jprm9');
  assert.equal(original.kind, 'episode');
  assert.equal(original.url, 'https://www.bbc.co.uk/programmes/b03jprm9');
  assert.ok(detail.series.bbcProgrammes.some(({ pid, kind }) => pid === 'p0ggwr8l' && kind === 'brand'));
  const { records } = await fetch(`${origin}/api/catalog?scope=bbc`).then(res => res.json());
  assert.ok(records.length >= 850);
  assert.ok(records.every(row => row.collection === mediaCollections.mapping && row.record.source === 'bbc'));
  assert.equal(records.find(row => row.record.externalId === original.pid).record.episodeUri, detail.episode.uri);
  assert.ok(!records.some(row => ['m001zpzs', 'p0ggwr8l', 'b00049w3'].includes(row.record.externalId)));
  const resolve = url => fetch(`${origin}/api/resolve?${new URLSearchParams({ url })}`);
  for (const url of [original.url, 'https://www.bbc.co.uk/iplayer/episode/b03jprm9']) {
    const lookup = await resolve(url);
    assert.equal(lookup.status, 200);
    assert.equal((await lookup.json()).episode.uri, detail.episode.uri);
  }
  assert.equal((await resolve('https://www.bbc.co.uk/programmes/b00049w3')).status, 404);
  const show = await fetch(`${origin}/series/doctor-who-1963`).then(res => res.text());
  assert.match(show, /https:\/\/www\.bbc\.co\.uk\/programmes\/p0ggwr8l/);
});

test('the demo can post a reply but protects a private watch state between viewers', async t => {
  const { origin } = await pilot(t);
  const alice = browser(origin);
  const bob = browser(origin);
  await alice.page();
  assert.equal((await alice.post('/login', { handle: 'alice.example.test' })).status, 303);
  await alice.page();
  assert.equal((await alice.post('/episode/reply', { text: 'An episode worth discussing.' })).status, 303);
  assert.equal((await alice.post('/episode/watch', { watched: 'true' })).status, 303);
  const alicePage = await alice.page();
  assert.match(alicePage.html, /An episode worth discussing\./);
  assert.match(alicePage.html, /name="watched" value="false"/);
  await bob.page();
  assert.equal((await bob.post('/login', { handle: 'bob.example.test' })).status, 303);
  const bobPage = await bob.page();
  assert.match(bobPage.html, /An episode worth discussing\./);
  assert.match(bobPage.html, /name="watched" value="true"/);
});

test('an approved external post disappears as soon as its public eligibility is lost', async t => {
  let eligible = true;
  const url = 'https://bsky.app/profile/demo.example.test/post/3abc';
  const key = 'at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/3abc';
  const { origin } = await pilot(t, {
    inspector: async () => eligible ? { status: 'eligible', post: { uri: key, url, author: '@demo.example.test' } } : { status: 'unavailable' },
  });
  const moderator = browser(origin);
  const guest = browser(origin);
  await moderator.page();
  assert.equal((await moderator.post('/login', { handle: 'admin.example.test' })).status, 303);
  await moderator.page();
  assert.equal((await moderator.post('/episode/mention', { url })).status, 303);
  assert.ok(!(await guest.page()).html.includes(url));
  assert.equal((await moderator.post('/episode/moderate', { key, action: 'list' })).status, 303);
  assert.ok((await guest.page()).html.includes(url));
  eligible = false;
  assert.ok(!(await guest.page()).html.includes(url));
});

test('public listing omits an entry removed while another post is being checked', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const entry = name => ({ key: `at://${did}/app.bsky.feed.post/${name}`,
    url: `https://bsky.app/profile/${did}/post/${name}`, status: 'listed' });
  const removed = entry('removed-during-listing');
  const remaining = entry('remaining');
  const checking = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { origin, store } = await pilot(t, {
    async inspector(url) {
      const post = url === removed.url ? removed : remaining;
      if (post === remaining) {
        checking.resolve();
        await release.promise;
      }
      return { status: 'eligible', post: { uri: post.key, url } };
    },
  });
  const moderator = browser(origin);
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  await moderator.page();
  for (const post of [removed, remaining]) store.set('mentions:73-yards', post.key, post);

  const listing = fetch(`${origin}/api/episodes/73-yards`, { signal: AbortSignal.timeout(5000) }).then(response => response.json());
  try {
    await Promise.race([checking.promise, listing.then(() => assert.fail('The listing did not inspect the held post'))]);
    const decision = await moderator.post('/episode/moderate', { key: removed.key, action: 'remove' });
    assert.match(decision.headers.get('location'), /notice=moderated/);
  } finally {
    release.resolve();
  }
  assert.deepEqual((await listing).discussions.map(({ uri }) => uri), [remaining.key]);
});

test('Directory review starts after watch availability and omits a pending entry removed before rendering', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const id = 'b'.repeat(64);
  const csrf = 'c'.repeat(64);
  const url = `https://bsky.app/profile/${did}/post/pending-post`;
  const key = `at://${did}/app.bsky.feed.post/pending-post`;
  const inspected = Promise.withResolvers();
  const checkingAvailability = Promise.withResolvers();
  const availability = Promise.withResolvers();
  const checkingWatch = Promise.withResolvers();
  const release = Promise.withResolvers();
  let inspections = 0;
  const { origin, store } = await pilot(t, {
    at: { watchSupport: { async get() { checkingWatch.resolve(); return release.promise; } } },
    moderators: [did], pilotTester: { did },
    async pilotKem() { checkingAvailability.resolve(); return availability.promise; },
    async inspector() {
      inspections++;
      inspected.resolve();
      return { status: 'eligible', post: { uri: key, url } };
    },
  });
  store.set('browser', id, { id, csrf, viewer: { did } });
  store.set('mentions:73-yards', key, { key, url, status: 'pending' });
  const cookie = `media_pilot=${id}`;
  const page = fetch(`${origin}/episodes/73-yards`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000) })
    .then(response => {
      assert.equal(response.status, 200);
      return response.text();
    });
  try {
    const earlyPage = page.then(() => assert.fail('The page finished before the review and watch checks ran'));
    await Promise.race([checkingAvailability.promise, earlyPage]);
    assert.equal(inspections, 0, 'The review starts after watch availability is known');
    availability.resolve({ hasKem: true });
    await Promise.race([Promise.all([inspected.promise, checkingWatch.promise]), earlyPage]);
    const decision = await fetch(`${origin}/episode/moderate`, { method: 'POST', redirect: 'manual',
      headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams({ _csrf: csrf, key, action: 'remove' }) });
    assert.match(decision.headers.get('location'), /notice=moderated/);
  } finally {
    availability.resolve({ hasKem: true });
    release.resolve(false);
  }
  assert.ok(!(await page).includes(url));
});

test('signed-out HTML omits a removed Directory entry after the last native reply lookup', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const post = { uri: `at://${did}/app.bsky.feed.post/directory-post`,
    url: `https://bsky.app/profile/${did}/post/directory-post` };
  const inspected = Promise.withResolvers();
  const checkingReply = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { origin, store } = await pilot(t, {
    catalogDid: did,
    async inspector(url) {
      assert.equal(url, post.url);
      inspected.resolve();
      return { status: 'eligible', post };
    },
    async fetchImpl(url) {
      assert.equal(new URL(url).pathname, '/xrpc/com.bad-example.identity.resolveMiniDoc');
      checkingReply.resolve();
      await release.promise;
      return new Response(null, { status: 404 });
    },
  });
  const moderator = browser(origin);
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  await moderator.page();
  store.set('mentions:73-yards', post.uri, { key: post.uri, url: post.url, status: 'listed' });
  const replyKey = '3knkx2ignmi2h';
  store.set('replies:73-yards', replyKey, { key: replyKey, did, status: 'listed',
    uri: `at://${did}/${mediaCollections.reply}/${replyKey}` });

  const page = fetch(`${origin}/episodes/73-yards`, { signal: AbortSignal.timeout(5000) }).then(async response => {
    assert.equal(response.status, 200);
    return response.text();
  });
  try {
    await Promise.race([Promise.all([inspected.promise, checkingReply.promise]),
      page.then(() => assert.fail('The page finished before both source checks ran'))]);
    const decision = await moderator.post('/episode/moderate', { key: post.uri, action: 'remove' });
    assert.match(decision.headers.get('location'), /notice=moderated/);
  } finally {
    release.resolve();
  }
  assert.ok(!(await page).includes(post.url));
});

test('public episode HTML and API share approved replies and independently visible roots', async t => {
  const collection = 'app.bsky.feed.post';
  const author = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const rootAuthor = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const uri = `at://${author}/${collection}/3n3x4d5wkyc22`;
  const url = `https://bsky.app/profile/${author}/post/3n3x4d5wkyc22`;
  const rootUri = `at://${rootAuthor}/${collection}/3n3x4d5wkyc23`;
  const rootUrl = `https://bsky.app/profile/${rootAuthor}/post/3n3x4d5wkyc23`;
  const createdAt = '2026-12-04T20:00:00Z';
  let replyRestricted = false;
  let rootRestricted = false;
  const { origin } = await pilot(t, {
    staticInspector: async entry => entry.source === 'FanFare',
    async fetchImpl(input, options) {
      assert.equal(options.credentials, 'omit');
      const request = new URL(input);
      assert.equal(request.origin, 'https://public.api.bsky.app');
      if (request.pathname.endsWith('getProfile')) {
        const did = request.searchParams.get('actor');
        const restricted = did === rootAuthor ? rootRestricted : replyRestricted;
        return Response.json({ did, handle: did === rootAuthor ? 'root.example' : 'reply.example',
          labels: restricted ? [{ val: '!no-unauthenticated' }] : [] });
      }
      assert.ok(request.pathname.endsWith('getPosts'));
      if (request.searchParams.get('uris') === rootUri) {
        return Response.json({ posts: [{ uri: rootUri, author: { did: rootAuthor }, record: { $type: collection, text: 'Thread opening', createdAt } }] });
      }
      assert.equal(request.searchParams.get('uris'), uri);
      return Response.json({ posts: [{ uri, author: { did: author }, record: {
        $type: collection, text: 'A reply with spoilers', createdAt,
        facets: [{ features: [{ $type: 'app.bsky.richtext.facet#link', uri: origin + '/episodes/73-yards' }] }],
        reply: { root: { uri: rootUri }, parent: { uri: rootUri } },
      } }] });
    },
  });
  const moderator = browser(origin);
  const guest = browser(origin);
  const discussions = async () => (await (await fetch(`${origin}/api/episodes/73-yards`)).json()).discussions;
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  await moderator.page();
  assert.match((await moderator.post('/episode/mention', { url })).headers.get('location'), /mention-added/);
  assert.deepEqual((await discussions()).map(entry => entry.source), ['FanFare']);
  assert.ok(!(await guest.page()).html.includes(url));
  assert.match((await moderator.post('/episode/moderate', { key: uri, action: 'list' })).headers.get('location'), /moderated/);

  const [staticEntry, reply] = await discussions();
  assert.equal(staticEntry.source, 'FanFare');
  assert.deepEqual(reply, {
    source: 'Bluesky', title: 'Bluesky reply', spoilers: 'Spoilers possible', phase: 'unclassified',
    uri, url, author: '@reply.example', createdAt, isReply: true, rootUri, rootUrl,
  });
  const withRoot = (await guest.page()).html;
  assert.ok(withRoot.includes(url));
  assert.ok(withRoot.includes(rootUrl));
  assert.doesNotMatch(withRoot, /A reply with spoilers|Thread opening/);

  rootRestricted = true;
  const [, withoutRoot] = await discussions();
  assert.equal(withoutRoot.uri, uri);
  assert.ok(!JSON.stringify(withoutRoot).includes(rootUri));
  assert.ok(!JSON.stringify(withoutRoot).includes(rootUrl));
  const replyOnly = (await guest.page()).html;
  assert.ok(replyOnly.includes(url));
  assert.ok(!replyOnly.includes(rootUrl));

  replyRestricted = true;
  assert.deepEqual((await discussions()).map(entry => entry.source), ['FanFare']);
  assert.ok(!(await guest.page()).html.includes(url));
});

test('opening review automatically queues public episode backlinks without reversing moderation decisions', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const restrictedDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const collection = 'app.bsky.feed.post';
  const rkey = '3n3x4d5wkyc22';
  const uri = `at://${did}/${collection}/${rkey}`;
  const postUrl = `https://bsky.app/profile/${did}/post/${rkey}`;
  const restrictedUrl = `https://bsky.app/profile/${restrictedDid}/post/${rkey}`;
  const alias = '/catalog/show/doctor-who-2023/season/1/episode/73-yards';
  const linkPath = 'facets[].features[app.bsky.richtext.facet#link].uri';
  let requests = 0;
  let hidden = false;
  let linkedEpisode = alias;
  const lookup = createBlueskyMentionDiscovery('https://backlinks.example', { async fetcher(input, options) {
    requests++;
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Authorization, undefined);
    const url = new URL(input);
    assert.equal(url.origin, 'https://backlinks.example');
    if (url.pathname === '/links/all') {
      const active = new URL(url.searchParams.get('target')).pathname === alias;
      return Response.json({ links: active ? { [collection]: { ['.' + linkPath]: { records: 2 } } } : {} });
    }
    assert.equal(url.searchParams.get('source'), collection + ':' + linkPath);
    return Response.json({ records: [
      { did, collection, rkey }, { did, collection, rkey }, { did: restrictedDid, collection, rkey },
      { did, collection: 'app.bsky.feed.repost', rkey },
    ] });
  } });
  const { origin } = await pilot(t, {
    mentionDiscovery: lookup,
    async fetchImpl(input, options) {
      assert.equal(options.credentials, 'omit');
      const url = new URL(input);
      if (url.pathname.endsWith('getProfile')) {
        const actor = url.searchParams.get('actor');
        return Response.json({ did: actor, handle: 'author.example', labels: actor === restrictedDid || hidden
          ? [{ val: '!no-unauthenticated' }] : [] });
      }
      assert.ok(url.pathname.endsWith('getPosts'));
      return Response.json({ posts: [{ uri, author: { did }, record: {
        $type: collection, text: 'A discussion', createdAt: '2026-12-05T20:00:00Z',
        facets: [{ features: [{ $type: 'app.bsky.richtext.facet#link', uri: origin + linkedEpisode }] }],
      } }] });
    },
  });
  const moderator = browser(origin);
  const guest = browser(origin);
  assert.doesNotMatch((await guest.page()).html, /Pending link/);
  assert.equal(requests, 0);
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  let { html } = await moderator.page();
  assert.equal(html.match(/Pending link/g)?.length, 1);
  assert.ok(html.includes(postUrl));
  assert.ok(!html.includes(restrictedUrl));
  assert.ok(!(await guest.page()).html.includes(postUrl));
  const cachedRequests = requests;
  await moderator.page();
  assert.equal(requests, cachedRequests);

  hidden = true;
  assert.ok(!(await moderator.page()).html.includes(postUrl));
  assert.match((await moderator.post('/episode/moderate', { key: uri, action: 'list' })).headers.get('location'), /invalid-mention/);
  hidden = false;
  assert.match((await moderator.post('/episode/moderate', { key: uri, action: 'list' })).headers.get('location'), /moderated/);
  assert.ok((await guest.page()).html.includes(postUrl));
  linkedEpisode = '/episodes/widows-bay-s01e01';
  assert.ok(!(await guest.page()).html.includes(postUrl));
  linkedEpisode = alias;
  assert.match((await moderator.post('/episode/moderate', { key: uri, action: 'remove' })).headers.get('location'), /moderated/);
  html = (await moderator.page()).html;
  assert.ok(!html.includes(postUrl));
  assert.ok(!(await guest.page()).html.includes(postUrl));
});

test('unavailable pending links leave room for discovery and recover on recheck', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const entry = name => ({ key: `at://${did}/app.bsky.feed.post/${name}`, url: `https://bsky.app/profile/${did}/post/${name}`, status: 'pending' });
  const older = entry('older-eligible');
  const fresh = entry('fresh-backlink');
  const second = entry('second-backlink');
  const lateArrival = entry('late-unavailable');
  const unavailable = Array.from({ length: 30 }, (_, index) => entry(`unavailable-${index}`));
  const recovered = unavailable.at(-1);
  const checks = new Map([older, fresh, second, lateArrival, ...unavailable].map(item => [item.url, item]));
  let recoveredAccess = false;
  const { origin, store } = await pilot(t, {
    mentionDiscovery: async () => (recoveredAccess ? [fresh, second] : [fresh]).map(({ key, url }) => ({ uri: key, url })),
    inspector: async url => {
      const candidate = checks.get(url);
      if (candidate === recovered && !recoveredAccess) throw new DOMException('Fixture timeout', 'TimeoutError');
      const eligible = [older, fresh, second, recovered].includes(candidate);
      return eligible ? { status: 'eligible', post: { uri: candidate.key, url } } : { status: 'unavailable' };
    },
  });
  const bucket = 'mentions:73-yards';
  for (const item of [older, ...unavailable]) store.set(bucket, item.key, item);
  const moderator = browser(origin);
  const guest = browser(origin);
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  const queue = await moderator.page();
  assert.ok(queue.html.includes(fresh.url));
  assert.match(queue.html, /30 pending links are unavailable/);
  assert.equal(store.get(bucket, recovered.key).status, 'pending');
  const recheck = /<form method="get" action="([^"]+#review-directory)">/.exec(queue.html)?.[1];
  assert.ok(recheck);
  assert.ok(!queue.html.includes(unavailable[0].url));
  assert.ok(!queue.html.includes(unavailable[0].key));
  assert.doesNotMatch((await guest.page()).html, /fresh-backlink|unavailable-0|Recheck pending links/);
  assert.doesNotMatch(await (await fetch(`${origin}/api/episodes/73-yards`)).text(), /fresh-backlink|unavailable-0/);

  store.set(bucket, lateArrival.key, lateArrival);
  const obsolete = await moderator.post('/episode/moderate', { action: 'clear-unavailable' });
  assert.equal(obsolete.status, 400);
  recoveredAccess = true;
  const refresh = new URL(recheck, origin);
  refresh.searchParams.set('review', '1');
  const next = await moderator.page(refresh.pathname + refresh.search + refresh.hash);
  assert.match(next.html, /<details class="disclosure" id="review-directory" open>/);
  assert.equal(store.get(bucket, recovered.key).status, 'pending');
  assert.equal(store.get(bucket, unavailable[0].key).status, 'pending');
  assert.equal(store.get(bucket, lateArrival.key).status, 'pending');
  assert.ok(next.html.includes(older.url));
  assert.ok(next.html.includes(recovered.url));
  assert.ok(next.html.includes(fresh.url));
  assert.ok(next.html.includes(second.url));
  assert.ok(!next.html.includes(lateArrival.url));
  assert.match((await moderator.post('/episode/moderate', { key: recovered.key, action: 'remove' })).headers.get('location'), /notice=moderated/);
  assert.equal(store.get(bucket, recovered.key).status, 'removed');
});

test('new mapping conflicts and edits withdraw a reviewed link without listing it under a different episode', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const reviewerDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const first = `at://${catalogDid}/${mediaCollections.episode}/doctor-who-2024-73-yards`;
  const second = `at://${catalogDid}/${mediaCollections.episode}/widows-bay-s01e01`;
  const source = 'https://www.imdb.com/title/tt28704625/';
  const post = { uri: `at://${reviewerDid}/app.bsky.feed.post/3abc`, url: 'https://bsky.app/profile/curator.example/post/3abc' };
  const claim = { source: 'imdb', externalId: 'tt28704625', url: source, publisherDid: catalogDid, episodeUri: first };
  let snapshot = { available: true, claims: [claim] };
  const { origin } = await pilot(t, {
    catalogDid, mappingPublisherDids: [catalogDid, reviewerDid], mappingDirectory: { current: async () => snapshot },
    inspector: async (url, { media }) => resolveEpisodeLink(source, media) ? { status: 'eligible', post } : { status: 'unavailable' },
  });
  const resolve = async () => fetch(`${origin}/api/resolve?${new URLSearchParams({ url: source })}`);
  const originalEpisode = await (await fetch(`${origin}/api/episodes/73-yards`)).json();
  assert.deepEqual(originalEpisode.mappings.filter(({ source }) => source === 'imdb'), [{ ...claim, episodeId: '73-yards' }]);
  assert.deepEqual((await (await resolve()).json()).mapping, originalEpisode.mappings[0]);
  const moderator = browser(origin);
  const guest = browser(origin);
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  await moderator.page();
  await moderator.post('/episode/mention', { url: post.url });
  assert.equal((await moderator.post('/episode/moderate', { key: post.uri, action: 'list' })).status, 303);
  assert.ok((await guest.page()).html.includes(post.url));

  snapshot = { available: true, claims: [claim, { ...claim, publisherDid: reviewerDid, episodeUri: second }] };
  assert.equal((await resolve()).status, 409);
  assert.ok(!(await guest.page()).html.includes(post.url));
  snapshot = { available: true, claims: [{ ...claim, episodeUri: second }] };
  assert.equal((await (await resolve()).json()).episode.uri, second);
  assert.ok(!(await guest.page()).html.includes(post.url));
  assert.ok(!(await guest.page('/episodes/widows-bay-s01e01')).html.includes(post.url));
  snapshot = { available: false, claims: [] };
  assert.equal((await resolve()).status, 503);
  snapshot = { available: true, claims: [] };
  assert.equal((await resolve()).status, 404);
});

test('withdrawing an episode removes its mappings and reviewed posts even with a separate browser catalog', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const browserDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const episodeUri = `at://${catalogDid}/${mediaCollections.episode}/doctor-who-2024-73-yards`;
  const source = 'https://www.imdb.com/title/tt28704625/';
  const postUri = `at://${browserDid}/app.bsky.feed.post/3abc`;
  const postUrl = `https://bsky.app/profile/${browserDid}/post/3abc`;
  let published = { did: catalogDid, records: [{ kind: 'episode', uri: episodeUri }] };
  let labels = [];
  let profileLookups = 0;
  const { origin } = await pilot(t, {
    catalogDid,
    catalogBrowser: { did: browserDid, current: async () => assert.fail('The browse catalog cannot verify this episode') },
    episodeCatalog: { did: catalogDid, current: async () => published },
    fetchImpl: async input => {
      const { pathname } = new URL(input);
      if (pathname.endsWith('getProfile')) {
        profileLookups++;
        return Response.json({ did: browserDid, handle: 'curator.example', labels });
      }
      assert.ok(pathname.endsWith('getPosts'));
      return Response.json({ posts: [{ uri: postUri, author: { did: browserDid }, record: {
        $type: 'app.bsky.feed.post', text: 'A discussion', createdAt: '2026-12-04T20:00:00Z',
        facets: [{ features: [{ $type: 'app.bsky.richtext.facet#link', uri: source }] }],
      } }] });
    },
  });
  const resolve = url => fetch(`${origin}/api/resolve?${new URLSearchParams({ url })}`);
  const moderator = browser(origin);
  const guest = browser(origin);
  await moderator.page();
  await moderator.post('/login', { handle: 'moderator.example' });
  await moderator.page();
  const submit = () => moderator.post('/episode/mention', { url: postUrl });
  const list = () => moderator.post('/episode/moderate', { key: postUri, action: 'list' });
  assert.match((await submit()).headers.get('location'), /notice=mention-added/);
  assert.match((await list()).headers.get('location'), /notice=moderated/);
  assert.ok((await guest.page()).html.includes(postUrl));
  assert.equal((await resolve(source)).status, 200);

  labels = [{ val: '!no-unauthenticated' }];
  assert.ok(!(await guest.page()).html.includes(postUrl));
  labels = [];
  const lastLookup = profileLookups;
  published = { did: catalogDid, records: [] };
  for (const url of [source, origin + '/episodes/73-yards']) {
    const response = await resolve(url);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: 'mapping-target-unavailable' });
  }
  const page = await guest.page();
  assert.equal(page.response.status, 200);
  assert.match(page.html, /73 Yards/);
  assert.ok(!page.html.includes(postUrl));
  const json = await fetch(origin + '/api/episodes/73-yards').then(response => response.json());
  assert.equal(json.episode.uri, episodeUri);
  assert.deepEqual(json.mappings, []);
  assert.match((await submit()).headers.get('location'), /notice=episode-unavailable/);
  assert.match((await list()).headers.get('location'), /notice=episode-unavailable/);
  assert.equal(profileLookups, lastLookup);

  published = null;
  assert.equal((await resolve(source)).status, 503);
  published = { did: catalogDid, records: [{ kind: 'episode', uri: episodeUri }] };
  assert.ok((await guest.page()).html.includes(postUrl));
});

test('mutations require the form token and an authenticated browser', async t => {
  const { origin } = await pilot(t);
  const guest = browser(origin);
  await guest.page();
  assert.equal((await guest.post('/episode/reply', { text: 'Hello' })).status, 401);
  assert.equal((await guest.post('/login', { _csrf: 'wrong', handle: 'guest.example.test' })).status, 403);
});

test('guests can discover the versioned public specification and download each checked-in schema', async t => {
  const { origin } = await pilot(t);
  const response = await fetch(`${origin}/docs`, { headers: { Origin: 'https://independent-client.example' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  const html = await response.text();
  assert.match(html, /Interoperability docs/);
  assert.match(html, /href="\/llms.txt"/);
  const health = await fetch(`${origin}/api/healthz`).then(result => result.json());
  assert.match(health.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/);
  assert.ok(html.includes(health.version));
  const index = await fetch(`${origin}/docs/lexicons`).then(result => result.json());
  assert.equal(index.version, health.version);
  assert.equal(index.lexicons.length, 8);
  for (const { id, href } of index.lexicons) {
    const schema = await fetch(`${origin}${href}`);
    assert.equal(schema.status, 200);
    assert.equal((await schema.json()).id, id);
  }
  const discovery = await fetch(`${origin}/llms.txt`).then(result => result.text());
  const resources = [
    ['/docs/project-aims.md', 'text/markdown'],
    ['/docs/agents.md', 'text/markdown'],
    ['/docs/evolution.md', 'text/markdown'],
    ['/docs/conformance/agents.md', 'text/markdown'],
    ['/docs/conformance/periodic-review.md', 'text/markdown'],
    ['/docs/conformance/run.py', 'text/x-python'],
    ['/docs/examples', 'text/html'],
    ['/docs/sdk/spec-and-roadmap.md', 'text/markdown'],
    ['/docs/skills/atproto-media/SKILL.md', 'text/markdown'],
    ['/docs/tools/openapi.json', 'application/json'],
  ];
  for (const [path, mime] of resources) {
    assert.ok(html.includes(`href="${path.replace(/\.md$/, '')}"`), path);
    assert.ok(discovery.includes(`${origin}${path}`), path);
    const resource = await fetch(`${origin}${path}`);
    assert.equal(resource.status, 200, path);
    assert.equal(resource.headers.get('content-type')?.split(';')[0], mime, path);
    assert.doesNotMatch(await resource.text(), /\{\{(?:ORIGIN|VERSION)\}\}/, path);
  }
  for (const filename of ['compose.png', 'feed.png']) {
    const image = await fetch(`${origin}/docs/examples/${filename}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(Buffer.from(await image.arrayBuffer()).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  }
  const agents = await fetch(`${origin}/docs/agents.md`);
  assert.ok((await agents.text()).includes(health.version));
  const unknown = await fetch(`${origin}/docs/lexicons/com.verylittlegravitas.media.missing.json`);
  assert.equal(unknown.status, 404);
});

test('public Markdown guides have rendered pages, section links, and source downloads', async t => {
  const { origin } = await pilot(t, { docsOnly: true, store: null, catalogDid: '' });
  const guides = [
    '/docs/project-aims', '/docs/agents', '/docs/evolution', '/docs/club', '/docs/events',
    '/docs/conformance/agents', '/docs/conformance/research', '/docs/conformance/periodic-review',
    '/docs/sdk/spec-and-roadmap', '/docs/skills/atproto-media/SKILL',
  ];
  for (const path of guides) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    const html = await response.text();
    assert.ok(html.includes(`href="${origin}${path}"`), path);
    assert.ok(html.includes(`href="${path}" aria-current="page"`), path);
    assert.ok(html.includes(`href="${path}.md"`), path);
    assert.match(html, /<h1[ >]/);
    assert.doesNotMatch(html, /\{\{(?:ORIGIN|VERSION)\}\}/);
  }
  const guide = await fetch(`${origin}/docs/conformance/agents`).then(result => result.text());
  assert.match(guide, /href="#1-load-the-contract-and-seed-the-pilot"/);
  assert.match(guide, /<h2 id="1-load-the-contract-and-seed-the-pilot">/);
  assert.match(guide, /<table>/);
  assert.match(guide, /href="\/docs\/evolution"/);
  assert.match(guide, /href="\/docs\/conformance\/run\.py"/);
  const skill = await fetch(`${origin}/docs/skills/atproto-media/SKILL`).then(result => result.text());
  assert.doesNotMatch(skill, /name: atproto-media/);
  const raw = await fetch(`${origin}/docs/conformance/agents.md`);
  assert.match(raw.headers.get('content-type'), /^text\/markdown/);
  assert.match(await raw.text(), /^# Build an independent/);
});

test('documentation-only mode serves public docs without creating a demo browser session', async t => {
  const { origin } = await pilot(t, { docsOnly: true, store: null, catalogDid: '' });
  const redirect = await fetch(`${origin}/`, { redirect: 'manual' });
  assert.equal(redirect.headers.get('location'), '/docs');
  const docs = await fetch(`${origin}/docs`);
  assert.equal(docs.status, 200);
  assert.equal(docs.headers.get('set-cookie'), null);
  assert.equal((await fetch(`${origin}/episodes/73-yards`)).status, 404);
  assert.equal((await fetch(`${origin}/login`, { method: 'POST' })).status, 404);
});

test('the second watch client has a separate browser session and rejects an anonymous clear', async t => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  let appState;
  const sdkNonce = 'sdk-watch-nonce';
  const watchCheck = {
    clientMetadata: { scope: 'watch-test' }, scope: 'watch-test',
    async matchesBrowserState(state, id) { return state === sdkNonce && appState === id; },
    client: {
      async authorize(handle, options) {
        assert.equal(handle, 'tester.example');
        appState = options.state;
        return new URL(`https://issuer.example/authorize?state=${sdkNonce}`);
      },
      async callback(params) {
        assert.equal(params.get('state'), sdkNonce);
        return { state: appState, session: { did } };
      },
    },
  };
  const { origin } = await pilot(t, { catalogDid: did, pilotTester: { did, handle: 'tester.example' }, watchCheck, pilotKem: async () => ({ hasKem: true }) });
  const response = await fetch(`${origin}/watch-check`);
  const html = await response.text();
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /^media_watch_check=/);
  assert.match(cookie, /Path=\/watch-check;/);
  assert.match(html, /Sign in as the PoC tester/);
  const csrf = /name="_csrf" value="([a-f0-9]+)"/.exec(html)[1];
  const clear = await fetch(`${origin}/watch-check/clear`, {
    method: 'POST', headers: { origin, cookie: cookie.split(';')[0] }, body: new URLSearchParams({ _csrf: csrf }),
  });
  assert.equal(clear.status, 403);
  const metadata = await fetch(`${origin}/watch-check/oauth-client-metadata.json`);
  assert.deepEqual(await metadata.json(), watchCheck.clientMetadata);
  const tester = browser(origin);
  await tester.page('/watch-check');
  const signIn = await tester.post('/watch-check/login', {});
  assert.equal(signIn.status, 303);
  const params = new URL(signIn.headers.get('location')).search;
  const signedIn = await tester.page('/watch-check/oauth/callback' + params, 'manual');
  assert.equal(signedIn.response.status, 303, signedIn.html);
  assert.equal(signedIn.response.headers.get('location'), '/watch-check');
});

test('SNL resolves both numbering conventions and keeps the NBC repeat on the premiere', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, { catalogDid });
  const json = path => fetch(origin + path).then(response => response.json());
  const { records } = await json('/api/catalog?scope=saturday-night-live');
  const episodes = records.filter(row => row.collection === mediaCollections.episode);
  const season = episodes.filter(({ record }) => record.seasonNumber === 50);
  assert.equal(episodes.length, 22);
  assert.equal(season.length, 21);
  assert.deepEqual(season.flatMap(({ record }) => record.episodeNumber ?? []), Array.from({ length: 20 }, (_, i) => i + 1));
  const claims = records.filter(row => row.collection === mediaCollections.mapping);
  assert.equal(new Set(claims.map(row => row.rkey)).size, 44);
  for (const { record } of claims) {
    const resolved = await json('/api/resolve?' + new URLSearchParams({ url: record.url }));
    assert.equal(resolved.episode.uri, record.episodeUri);
  }
  const special = season.find(row => row.rkey.endsWith('-3076855')).record;
  assert.equal(special.episodeNumber, undefined);
  assert.match(special.description, /Peacock lists it as episode 13/);
  const regular = season.find(row => row.rkey.endsWith('-3079460')).record;
  assert.equal(regular.episodeNumber, 13);
  assert.match(regular.description, /Peacock lists it as episode 14/);
  const { episode, events } = await json('/api/episodes/saturday-night-live-tvmaze-33128');
  assert.equal(episode.airDate, '1975-10-11');
  assert.deepEqual(events.map(event => event.record.startsAt), ['1975-10-11T23:30:00-04:00', '2025-02-15T23:30:00-05:00']);
  assert.equal(new Set(events.map(event => event.uri)).size, 2);
  assert.ok(events.every(event => event.episodeUri === episode.uri));
  assert.match(events[1].record.name, /rebroadcast/);
});

test('BBC guide days and PBS films keep programme and edition evidence separate', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, { catalogDid });
  const json = path => fetch(origin + path).then(response => response.json());
  const resolve = url => fetch(origin + '/api/resolve?' + new URLSearchParams({ url }));
  for (const [scope, count] of [['bbc-election-2024', 5], ['independent-lens', 4]]) {
    const { records } = await json('/api/catalog?scope=' + scope);
    const claims = records.filter(row => row.collection === mediaCollections.mapping);
    assert.equal(claims.length, count);
    for (const { record } of claims) {
      const { episode } = await (await resolve(record.url)).json();
      assert.equal(episode.uri, record.episodeUri);
    }
  }
  const part = await json('/api/episodes/bbc-election-2024-m0020rwh');
  assert.match(part.episode.description, /m0020vkw .Shortened, 1800 s/);
  assert.equal(part.episode.airDate, '2024-07-05');
  assert.equal(part.season, null);
  assert.equal(part.events[0].record.startsAt, '2024-07-05T02:00:00+01:00');
  assert.match(part.events[0].sourceUrl, /2024\/07\/04$/);
  const film = await json('/api/episodes/independent-lens-pbs-8mh6zo');
  assert.equal(film.episode.title, 'I Am Not Your Negro');
  assert.equal(film.episode.seasonNumber, 19);
  assert.equal(film.episode.episodeNumber, 6);
  assert.ok(film.episode.referenceSources.some(link => link.label === 'Standalone film distribution'));
  for (const url of [
    'https://www.bbc.co.uk/programmes/m001zzb0',
    'https://www.bbc.co.uk/programmes/m0020vkw',
    'https://www.pbs.org/video/new-season-independent-lens-trailer-wdc03d/',
    'https://www.magpictures.com/iamnotyournegro/share/watch-at-home/',
  ]) assert.equal((await resolve(url)).status, 404);
});

test('a withdrawn SNL mapping stays absent when the publisher supplies live claims', async t => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const { origin } = await pilot(t, {
    catalogDid, mappingPublisherDids: [catalogDid],
    mappingDirectory: { current: async () => ({ available: true, claims: [] }) },
  });
  const url = 'https://www.tvmaze.com/episodes/33128/saturday-night-live-1x01-george-carlin-billy-preston-janis-ian';
  assert.equal((await fetch(origin + '/api/resolve?' + new URLSearchParams({ url }))).status, 404);
});

test('SNL numbering preview keeps both S50E13 candidates and checks current published evidence', async t => {
  const catalogDid = 'did:web:catalog.example';
  const entries = buildBackfillRecords('saturday-night-live', { catalogDid, publicOrigin: 'https://media.example' });
  let snapshot = { did: catalogDid, records: entries.map(({ collection, rkey, record }) =>
    ({ uri: `at://${catalogDid}/${collection}/${rkey}`, value: record })) };
  const { origin } = await pilot(t, { catalogDid, episodeCatalog: { current: async () => snapshot } });
  const base = origin + '/api/catalog/numbering?series=saturday-night-live';
  const slot = base + '&season=50&episode=13';
  const all = await (await fetch(base)).json();
  assert.equal(all.preview, true);
  assert.equal(all.evidence, 'published-catalog');
  assert.equal(all.candidates.length, 22);
  const response = await fetch(slot);
  assert.equal(response.status, 409);
  const result = await response.json();
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.candidates.length, 2);
  for (const [provider, title] of [['peacock', 'SNL50: The Anniversary Special'], ['tvmaze', 'Shane Gillis / Tate McRae']]) {
    const one = await (await fetch(slot + '&provider=' + provider)).json();
    assert.equal(one.status, 'matched');
    assert.equal(one.candidates[0].title, title);
    assert.ok(result.candidates.some(item => item.episodeUri === one.candidates[0].episodeUri));
  }
  assert.equal((await fetch(base + '&season=50&episode=22')).status, 404);
  for (const bad of ['&episode=13', '&season=-1', '&season=50&episode=1.5', '&provider=other', '&season=50&season=1', '&extra=x']) {
    assert.equal((await fetch(base + bad)).status, 400);
  }
  const season = snapshot.records.find(row => row.uri.endsWith('/saturday-night-live-season-50'));
  const original = season.value;
  season.value = { ...original, number: 99 };
  assert.equal((await fetch(slot)).status, 503);
  snapshot.records = snapshot.records.filter(row => row !== season);
  assert.equal((await fetch(slot)).status, 503);
  snapshot.records.push({ ...season, value: original });
  assert.equal((await fetch(slot)).status, 409);
  const missing = result.candidates[0].claims[0].record.mappingUri;
  snapshot.records = snapshot.records.filter(item => item.uri !== missing);
  assert.equal((await fetch(slot)).status, 503);
  snapshot = null;
  assert.equal((await fetch(slot)).status, 503);
});
