import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { pilotClubPath } from '../src/club-address.mjs';
import { createEpisodeServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { createCopyReader } from '../src/copy.mjs';

const secondClubPath = '/clubs/c-' + 'b'.repeat(32);
const secondClubAlias = '/@secondhost.example/second-club';
const profile = (letter, handle, displayName) => ({
  did: 'did:plc:' + letter.repeat(24), handle: handle + '.example', displayName, labels: [],
});

function fixtureTid(index) {
  const alphabet = '234567abcdefghijklmnopqrstuvwxyz';
  const digits = Array.from(index.toString(32), digit => alphabet[Number.parseInt(digit, 32)]);
  return digits.join('').padStart(13, '2');
}

export function installFixtureCovers(space) {
  const cid = 'bafkreiegqvxwt5fpn4l5m274bdfx5c4q6bozeoly43523n7shg25xaczly';
  const state = { withdrawals: [], deletionBlocked: false };
  space.covers = {
    async write({ bytes, version, alt, isCurrent, beforeCreate }) {
      assert.ok(isCurrent());
      state.jpeg = bytes;
      state.members = { version, alt, cid, recordCid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' };
      beforeCreate(state.members);
      return state.members;
    },
    async read(viewer, ref) {
      assert.ok(viewer === space.authority || space.roster.has(viewer));
      assert.equal(ref.version, state.members.version);
      return state.jpeg;
    },
    async publish({ bytes, version, alt, isCurrent, beforeCreate }) {
      assert.ok(isCurrent());
      assert.deepEqual(bytes, state.jpeg);
      assert.equal(alt, state.members.alt);
      state.approved = { version, alt, cid, recordCid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaai' };
      beforeCreate(state.approved);
      return state.approved;
    },
    async readPublic(ref) {
      assert.equal(ref.version, state.approved.version);
      return state.jpeg;
    },
    async withdraw(ref) {
      state.withdrawals.push(ref.version);
      if (state.deletionBlocked) throw new Error('Fixture PDS unavailable');
      assert.equal(ref.version, state.approved.version);
      state.approved = undefined;
    },
  };
  return state;
}

export async function startTvClubFixture(t, { unconfirmedOnce, passiveControl = false, rehearseHosts = false, singleRehearsal = false, catalogDid,
  episodeCatalog, copyFile, resolveInviteAccount,
  clubHostWaitlist, clubWaitlistContact = clubHostWaitlist ? 'hosts+withdraw@example.org' : undefined, log,
  clubCleanup, registrationAvailable = true, signupSpacesAvailable = true, clubProviderSignup = true } = {}) {
  const accounts = {
    host: profile('a', 'host', 'Host Account'),
    kai: profile('b', 'kai', 'Kai Ortiz'),
    morgan: profile('c', 'morgan', 'Morgan Chen'),
    ari: profile('d', 'ari', 'Ari Bennett'),
    inez: profile('e', 'inez', 'Inez Brooks'),
    rowan: profile('f', 'rowan', 'Rowan Diaz'),
    sam: profile('g', 'sam', 'Sam Nash'),
    harper: profile('h', 'harper', 'Harper Tran'),
    secondHost: profile('i', 'secondhost', 'Second Host'),
    restricted: { ...profile('j', 'jules', 'Jules Park'), labels: [{ val: '!no-unauthenticated' }] },
  };
  const { host, kai, inez, rowan, sam, harper, secondHost, restricted } = accounts;
  const actors = Object.values(accounts);
  const findActor = input => actors.find(actor => actor.handle === input || actor.did === input);
  const store = openStore(':memory:');
  const authorizations = [];
  const inviteAttempts = [];
  const membershipWrites = [];
  const rehearsalSpaces = new Map();
  const pwaRequests = [];
  const pending = new Map();
  let sequence = 0;
  let app;

  // Bind before constructing the app so its configured origin uses the port actually reserved by this listener.
  const listener = createServer((req, res) => {
    if (passiveControl && req.url === '/fixture-passive-control') {
      // Intentionally omit X-Content-Type-Options on this synthetic response.
      return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end('<!doctype html><title>Fixture observation control</title>');
    }
    if (/^\/tvclub\/v1\/[a-z0-9.-]+$/.test(req.url)) {
      pwaRequests.push({ path: req.url, destination: req.headers['sec-fetch-dest'], hasCookie: Boolean(req.headers.cookie) });
    }
    const nonce = /^\/fixture-consent\/(\d+)$/.exec(req.url)?.[1];
    if (!nonce) return app.emit('request', req, res);
    const attempt = pending.get(nonce);
    if (!attempt) return res.writeHead(404).end();
    if (req.method === 'GET') {
      return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html>
        <title>Fixture OAuth provider</title>
        <h1>Fixture OAuth provider</h1>
        <p>${attempt.actor.handle} requesting ${attempt.scope}</p>
        <form method="post"><button>Approve fixture authorization</button></form>`);
    }
    if (req.method !== 'POST') return res.writeHead(405).end();
    attempt.approved = true;
    const params = new URLSearchParams({ state: nonce });
    if (attempt.issuer) params.set('iss', attempt.issuer);
    return res.writeHead(303, { location: `${attempt.callback}?${params}` }).end();
  });
  listener.listen(0, '127.0.0.1');
  t.after(async () => {
    try {
      await new Promise((resolve, reject) => {
        listener.close(error => error ? reject(error) : resolve());
        // Chromium can leave a preconnected socket open until its later context cleanup.
        listener.closeAllConnections();
      });
    } finally {
      store.close();
    }
  });
  await once(listener, 'listening');
  const origin = `http://127.0.0.1:${listener.address().port}`;

  function oauth(callback, key, authority) {
    const grants = new Map();
    const memberScope = `${key}:member`;
    const hostScope = `${key}:host`;
    function approvedCallback(params) {
      const nonce = params.get('state');
      const attempt = pending.get(nonce);
      assert.equal(attempt?.callback, callback);
      assert.equal(attempt.approved, true);
      pending.delete(nonce);
      return attempt;
    }
    return {
      clientMetadata: { client_name: 'TV Club', redirect_uris: [origin + callback] },
      memberScope, hostScope,
      async clubGrant(did) { return grants.get(did); },
      async matchesBrowserState(nonce, state, issuer) {
        const attempt = pending.get(nonce);
        return attempt?.callback === callback && attempt.state === state && (!issuer || issuer === attempt.issuer);
      },
      ...(authority ? {} : {
        async startAccountSignup(state) {
          if (!registrationAvailable) throw new Error('Fixture provider disabled registration');
          const nonce = String(++sequence);
          const issuer = 'https://bsky.social';
          pending.set(nonce, { actor: accounts.morgan, state, scope: 'atproto', callback, issuer });
          authorizations.push({ scope: 'atproto', issuer, did: accounts.morgan.did });
          return new URL(`/fixture-consent/${nonce}`, origin);
        },
      }),
      async completeClubCallback(params, { expectedDid, intent, commit }) {
        if (params.has('error')) {
          pending.delete(params.get('state'));
          throw new Error('Fixture club authorization declined');
        }
        const attempt = approvedCallback(params);
        assert.equal(attempt.actor.did, expectedDid);
        assert.equal(attempt.scope, intent === 'host' ? hostScope : memberScope);
        const result = { state: attempt.state, session: { did: expectedDid } };
        return commit(result, () => grants.set(expectedDid, intent)) ? result : undefined;
      },
      client: {
        identityResolver: { async resolve(handle) {
          const actor = findActor(handle);
          assert.ok(actor, 'Expected fictional account');
          return { did: actor.did };
        } },
        async authorize(did, { state, scope }) {
          const actor = findActor(did);
          assert.ok(actor, 'Expected fictional account');
          if (authority && actor === accounts.morgan && !signupSpacesAvailable) throw new Error('Fixture account lacks Space permissions');
          assert.equal(scope, authority ? (actor.did === authority ? hostScope : memberScope) : 'atproto');
          const nonce = String(++sequence);
          pending.set(nonce, { actor, state, scope, callback });
          authorizations.push({ scope, did });
          return new URL(`/fixture-consent/${nonce}`, origin);
        },
        async callback(params) {
          if (params.has('error')) {
            pending.delete(params.get('state'));
            throw new Error('Fixture authorization declined');
          }
          const attempt = approvedCallback(params);
          assert.equal(attempt.scope, 'atproto');
          return { state: attempt.state, session: { did: attempt.actor.did } };
        },
      },
    };
  }

  function space(path, key, authority, members, callback) {
    const uri = `at:space/${authority.did}/com.verylittlegravitas.media.clubspace/${key}`;
    const post = {
      author: authority.did, uri: `${uri}/com.verylittlegravitas.media.clubpost/welcome`,
      text: `Welcome to the ${key} fixture discussion.`, subject: 'Premiere plans', createdAt: '2026-06-01T08:00:00Z',
    };
    const reply = { ...post, uri: post.uri + '-reply', root: post.uri, parent: post.uri,
      subject: undefined, text: 'A private reply to the opening post.' };
    const episodeReplies = [];
    const introduction = { author: authority.did, text: `Welcome to the original ${key} introductions.`, createdAt: post.createdAt };
    const roster = new Set(members.map(actor => actor.did));
    const revokedAtProvider = new Set();
    return {
      path, uri, authority: authority.did, oauth: oauth(callback, key, authority.did), post, reply, episodeReplies, introduction, roster, revokedAtProvider,
      async canReadClubProfiles(viewer) { return viewer === authority.did || roster.has(viewer); },
      async read(viewer, topic) {
        if (viewer !== authority.did && !roster.has(viewer)) return { state: 'invitation' };
        if (revokedAtProvider.has(viewer)) return { state: 'reauthorize' };
        if (topic === 'kickoff') return { state: 'ready', canPost: true, posts: [], legacyPosts: [introduction] };
        return { state: 'ready', canPost: true, posts: !topic ? undefined : topic === 'episode-1' ? [post, ...episodeReplies] : [] };
      },
      async inviteRoster(viewer) {
        assert.equal(viewer, authority.did);
        return new Map([...roster].map(did => [did, { read: true, write: true }]));
      },
      async inviteMembers(viewer, dids, isCurrent) {
        assert.equal(viewer, authority.did);
        assert.ok(isCurrent());
        inviteAttempts.push({ path, dids });
        const result = { invited: [], existing: [], unconfirmed: [] };
        for (const did of dids) {
          if (roster.has(did)) result.existing.push(did);
          else if (did === accounts[unconfirmedOnce]?.did) {
            unconfirmedOnce = undefined;
            result.unconfirmed.push(did);
          } else {
            roster.add(did);
            result.invited.push(did);
            membershipWrites.push({ path, did, action: 'invite' });
          }
        }
        return result;
      },
      async member(viewer, identifier, invite, isCurrent) {
        assert.equal(viewer, authority.did);
        assert.ok(isCurrent());
        const actor = findActor(identifier);
        assert.ok(actor, 'Expected fictional account');
        if (invite) roster.add(actor.did);
        else roster.delete(actor.did);
        membershipWrites.push({ path, did: actor.did, action: invite ? 'invite' : 'revoke' });
      },
    };
  }

  const pilot = space(pilotClubPath, 'neuromancer', host, [sam], '/clubs/neuromancer/oauth/callback');
  const second = space(secondClubPath, 'second', secondHost, [host], secondClubPath + '/oauth/callback');
  const privateOAuth = new Map();
  store.set('hosted-club', second.path, { path: second.path, key: 'second', title: 'Second Club', authority: second.authority, status: 'ready' });
  const pendingClubPath = '/clubs/c-' + 'c'.repeat(32);
  store.set('hosted-club', pendingClubPath, { path: pendingClubPath, key: 'pending', title: 'Pending Club', authority: host.did, status: 'pending' });
  assert.equal(store.claimClubAlias(second.path, secondClubAlias), true);

  function rehearsalSpace(club) {
    if (rehearsalSpaces.has(club.path)) return rehearsalSpaces.get(club.path);
    const actor = findActor(club.authority);
    const result = space(club.path, club.key, actor, [], club.path + '/oauth/callback');
    const posts = [];
    const allowed = viewer => viewer === actor.did || result.roster.has(viewer);
    result.creates = 0;
    result.create = async viewer => {
      assert.equal(viewer, actor.did);
      result.creates++;
    };
    result.read = async (viewer, topic) => allowed(viewer)
      ? { state: 'ready', canPost: true, posts: posts.filter(post => post.topic === topic) } : { state: 'invitation' };
    result.post = async (viewer, topic, text, fields) => {
      if (!allowed(viewer)) throw new Error('Invitation required');
      const uri = `${result.uri}/${viewer}/com.verylittlegravitas.media.clubpost/${fixtureTid(posts.length + 1)}`;
      posts.push({ uri, author: viewer, createdAt: '2026-12-01T10:00:00Z', topic, text, ...fields });
      return uri;
    };
    rehearsalSpaces.set(club.path, result);
    return result;
  }

  const listUri = key => `at://${host.did}/app.bsky.graph.list/${key}`;
  function fakeBluesky(input) {
    const url = new URL(input);
    const { pathname, searchParams } = url;
    if (url.origin === 'https://go.bsky.app' && pathname === '/FixturePack') {
      return Response.json({ url: `https://bsky.app/start/${host.did}/rehearsal-pack` });
    }
    if (url.origin !== 'https://public.api.bsky.app') return new Response(null, { status: 404 });
    switch (pathname) {
      case '/xrpc/app.bsky.actor.searchActorsTypeahead': {
        const query = searchParams.get('q').toLowerCase();
        return Response.json({ actors: actors.filter(actor => actor.displayName.toLowerCase().includes(query)) });
      }
      case '/xrpc/app.bsky.graph.getFollows':
        if (searchParams.get('actor') !== host.did) return new Response(null, { status: 403 });
        return Response.json(searchParams.get('cursor') === 'second'
          ? { subject: host, follows: [kai, harper, rowan] }
          : { subject: host, follows: [kai, inez, sam, restricted], cursor: 'second' });
      case '/xrpc/app.bsky.actor.getProfile': {
        const actor = findActor(searchParams.get('actor'));
        return actor ? Response.json(actor) : new Response(null, { status: 404 });
      }
      case '/xrpc/app.bsky.graph.getStarterPack':
        return Response.json({ starterPack: {
          uri: `at://${host.did}/app.bsky.graph.starterpack/rehearsal-pack`, creator: host,
          record: { list: listUri('pack-account-list'), name: 'Premiere recommendations' },
        } });
      case '/xrpc/app.bsky.graph.getList': {
        const key = searchParams.get('list') === listUri('pack-account-list') ? 'pack-account-list' : 'television-friends';
        if (searchParams.get('list') !== listUri(key)) return new Response(null, { status: 404 });
        return Response.json({
          list: { uri: listUri(key), name: 'Television friends', creator: host, purpose: 'app.bsky.graph.defs#curatelist' },
          items: (key === 'pack-account-list' ? [rowan, kai] : [kai, inez, sam, host]).map(subject => ({ subject })),
        });
      }
      default:
        return new Response(null, { status: 404 });
    }
  }

  const options = {
    origin: 'https://media.example', clubOrigin: origin, store, catalogDid,
    episodeCatalog, clubCopy: createCopyReader({ file: copyFile, reload: true }),
    clubAccountOAuth: oauth('/account/oauth/callback', 'account'),
    clubProviderSignup, clubCleanup,
    clubHostWaitlist, clubWaitlistContact, log,
    clubRehearsalHostDids: rehearseHosts ? [kai.did, rowan.did] : [],
    pilotTester: singleRehearsal ? secondHost : undefined,
    clubSpace: pilot, tvClubSpace: pilot,
    async hostedClubSpace(club) {
      if (!rehearseHosts) assert.equal(club.path, second.path);
      const hosted = club.path === second.path ? second : rehearsalSpace(club);
      if (!club.oauthPath) return hosted;
      if (!privateOAuth.has(club.oauthPath)) privateOAuth.set(club.oauthPath, oauth(club.oauthPath + '/oauth/callback', club.key, club.authority));
      return { ...hosted, oauth: privateOAuth.get(club.oauthPath) };
    },
    async clubHandleFor(did) { return findActor(did)?.handle; },
    async clubSignupKem() { return { hasKem: signupSpacesAvailable }; },
    clubInviteAccount: resolveInviteAccount ?? (async input => findActor(input)?.did),
    staticInspector: async () => false,
    fetchImpl: fakeBluesky,
  };
  app = createEpisodeServer(options);

  // Model an operator adding the signup account's DID and restarting the
  // app. Keep the same origin, in-memory database and fictional provider.
  function enrollApplicant() {
    assert.ok(rehearseHosts);
    app = createEpisodeServer({
      ...options, clubRehearsalHostDids: [...options.clubRehearsalHostDids, accounts.morgan.did],
    });
  }

  return { origin, store, pilot, second, secondClubAlias, pendingClubPath, accounts, authorizations, inviteAttempts, membershipWrites, pwaRequests, rehearsalSpaces, enrollApplicant };
}
