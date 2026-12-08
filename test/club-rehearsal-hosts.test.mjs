import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { JoseKey } from '@atproto/oauth-client-node';
import { isStringFormat } from '@atproto/lex';
import { request } from 'playwright';
import { buildAtproto } from '../src/atproto.mjs';
import { startTvClubFixture } from '../scripts/tv-club-browser-fixture.mjs';
import { pilotClubPath } from '../src/club-address.mjs';
import { renderMyClubs } from '../src/club-home.mjs';
import { clubForSpace, rehearsalClub, rehearsalHostDids } from '../src/club-onboarding.mjs';
import { createClubPublication } from '../src/club-publication.mjs';
import { createMyClubs } from '../src/my-clubs.mjs';
import { openStore } from '../src/store.mjs';
import { start } from '../src/server.mjs';

const did = 'did:plc:' + 'a'.repeat(24);

test('documentation-only startup ignores disabled club hosting settings', async t => {
  const server = await start({ DOCS_ONLY: '1', PORT: '0', BIND_HOST: '127.0.0.1',
    TV_CLUB_REHEARSAL_HOST_DIDS: 'unused-placeholder' });
  t.after(() => new Promise(resolve => server.close(resolve)));
  if (!server.listening) await once(server, 'listening');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/healthz`);
  assert.equal(response.status, 200);
});

test('host enrollment accepts explicit DIDs and addresses distinguish both authority and Space key', () => {
  const other = 'did:plc:' + 'b'.repeat(24);
  assert.deepEqual(rehearsalHostDids(), []);
  assert.deepEqual(rehearsalHostDids(`${did}, ${other},${did}`), [did, other]);
  assert.throws(() => rehearsalHostDids('guest.example'), /valid account DIDs/);
  assert.notEqual(clubForSpace(did, 'key').path, clubForSpace(other, 'key').path);
  assert.notEqual(clubForSpace(did, 'key').path, clubForSpace(did, 'other').path);
});

test('re-enrolling an earlier tester resumes the original pending Space and callback path', t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const old = rehearsalClub({ did, handle: 'old.example' });
  const designated = rehearsalClub({ did: 'did:plc:' + 'c'.repeat(24), handle: 'designated.example' });
  store.set('hosted-club', old.path, { ...old, status: 'pending', title: 'Proposed title' });
  const publication = createClubPublication({ store, hosting: true, rehearsal: designated, hostDids: [did], draftTtl: 1000 });
  assert.equal(publication.start().kind, 'sign-in');
  assert.equal(publication.start(designated.authority).path, designated.path + '/setup');
  assert.equal(publication.start(did).path, old.path + '/setup');
  assert.equal(publication.lookup(old.path, 'oauth/callback').club.key, old.key);
  assert.equal(publication.lookup(clubForSpace(did, old.key).path, 'setup'), undefined);
});

test('an enrolled host keeps the same registration across a role change before the first submission', t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const old = rehearsalClub({ did });
  const other = rehearsalClub({ did: 'did:plc:' + 'b'.repeat(24) });
  const before = createClubPublication({ store, hosting: true, rehearsal: old, hostDids: [other.authority] });
  const after = createClubPublication({ store, hosting: true, rehearsal: other, hostDids: [did] });
  for (const actor of [did, other.authority]) {
    const setup = before.start(actor).path;
    assert.equal(after.start(actor).path, setup);
    assert.equal(after.lookup(setup.slice(0, -'/setup'.length), 'oauth/callback').club.authority, actor);
  }
});

test('an old client with an outstanding OAuth attempt retains its callback across upgrade', t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const old = rehearsalClub({ did });
  store.set(`hosted-club-oauth:${old.key}-state`, 'nonce', { appState: 'browser' });
  const after = createClubPublication({ store, hosting: true, hostDids: [did] });
  assert.equal(after.start(did).path, old.path + '/setup');
  assert.equal(after.lookup(old.path, 'oauth/callback').kind, 'setup');
});

test('launch clubs with equal Space keys use independent OAuth clients and browser state', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'fixture-key');
  const settings = { origin: 'https://tvclub.example', privateJwk: JSON.stringify(key.privateJwk), store };
  const a = clubForSpace(did, 'same-key');
  const b = clubForSpace('did:plc:' + 'b'.repeat(24), 'same-key');
  const first = await buildAtproto({ ...settings, hostedClub: a, clubAuthority: a.authority });
  const second = await buildAtproto({ ...settings, hostedClub: b, clubAuthority: b.authority });
  assert.deepEqual(first.clientMetadata.redirect_uris, [settings.origin + a.path + '/oauth/callback']);
  assert.deepEqual(second.clientMetadata.redirect_uris, [settings.origin + b.path + '/oauth/callback']);
  store.set(`hosted-club-oauth:${a.spaceUri}-state`, 'nonce', { appState: 'browser' });
  assert.equal(await first.matchesBrowserState('nonce', 'browser'), true);
  assert.equal(await second.matchesBrowserState('nonce', 'browser'), false);
});

test('an adapter opened on another Space cannot publish a legacy or launch reservation', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const legacy = rehearsalClub({ did: 'did:plc:' + 'b'.repeat(24) });
  store.set('hosted-club', legacy.path, { ...legacy, status: 'pending' });
  const publication = createClubPublication({ store, hosting: true, hostDids: [did, legacy.authority], draftTtl: 1000 });
  for (const viewer of [did, legacy.authority]) {
    const setup = publication.start(viewer).path;
    const path = setup.slice(0, -'/setup'.length);
    const wrong = { uri: clubForSpace(viewer, 'elsewhere').spaceUri, create: t.mock.fn() };
    assert.equal(await publication.publish({ path, viewer, space: wrong, title: 'Orbit Club',
      accountId: 'session', isCurrent: () => true }), 'conflict');
    assert.equal(wrong.create.mock.callCount(), 0);
    assert.equal(publication.lookup(path), undefined);
  }
});

async function session(t, origin) {
  const client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  t.after(() => client.dispose());
  const get = path => client.get(path, { maxRedirects: 0 });
  let csrf;
  async function page(path) {
    const response = await get(path);
    assert.equal(response.status(), 200, path);
    const html = await response.text();
    csrf = /name="_csrf" value="([^"]+)"/.exec(html)?.[1] ?? csrf;
    return html;
  }
  function post(path, form = {}, encoding = 'form') {
    return client.post(path, { [encoding]: { ...form, _csrf: csrf }, maxRedirects: 0 });
  }
  async function location(response) {
    assert.equal(response.status(), 303, await response.text());
    return response.headers().location;
  }
  async function approve(endpoint, fields) {
    const provider = await location(await post(endpoint, fields));
    const callback = await location(await client.post(provider, { maxRedirects: 0 }));
    return location(await get(callback));
  }
  async function signIn(actor, next = '/clubs/start') {
    await page('/account?' + new URLSearchParams({ next }));
    assert.equal(await approve('/account/login', { handle: actor.handle, next }), next);
  }
  return { get, page, post, approve, location, signIn };
}

test('My clubs remembers an active member club after the return shortcut expires', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: false });
  const pilotSpace = { authority: 'did:plc:' + 'b'.repeat(24),
    oauth: { async clubGrant() { return 'member'; } }, async read() { return { state: 'ready' }; } };
  const myClubs = createMyClubs({ store, publication, pilotSpace });
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  myClubs.recordVisit(did, pilotClubPath, now);
  assert.deepEqual(store.get('club-known-visit', did), [pilotClubPath]);
  assert.equal((await myClubs.forAccount(did)).lastClub.path, pilotClubPath);

  now += 31 * 24 * 60 * 60 * 1000;
  assert.equal(store.get('club-recent-visit', did), undefined);
  assert.equal(store.get('club-recent-visit-by-path', did + pilotClubPath), undefined);
  const dashboard = await myClubs.forAccount(did);
  assert.deepEqual(dashboard.memberClubs.map(club => club.path), [pilotClubPath]);
  assert.equal(dashboard.lastClub, undefined);
  assert.equal(myClubs.lastVisit(did), undefined);
});

test('My clubs imports a verified legacy address without resetting its visit expiry', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: false });
  const pilotSpace = { authority: 'did:plc:' + 'b'.repeat(24),
    oauth: { async clubGrant() { return 'member'; } }, async read() { return { state: 'ready' }; } };
  const myClubs = createMyClubs({ store, publication, pilotSpace });
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const legacyVisit = { path: pilotClubPath, startedAt: now - 30 * 24 * 60 * 60 * 1000 + 1_000 };
  store.set('club-recent-visit', did, legacyVisit, now + 1_000);
  await myClubs.forAccount(did, () => false);
  assert.equal(store.get('club-known-visit', did), undefined);
  assert.equal((await myClubs.forAccount(did, () => true)).lastClub.path, pilotClubPath);
  assert.deepEqual(store.get('club-known-visit', did), [pilotClubPath]);
  assert.deepEqual(store.get('club-recent-visit', did), legacyVisit);

  now += 1_001;
  const dashboard = await myClubs.forAccount(did, () => true);
  assert.deepEqual(dashboard.memberClubs.map(club => club.path), [pilotClubPath]);
  assert.equal(dashboard.lastClub, undefined);
  assert.equal(myClubs.lastVisit(did), undefined);
});

test('My clubs checks and remembers a later visit written during rollback', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: true });
  const authority = 'did:plc:' + 'b'.repeat(24);
  const hosted = clubForSpace(authority, 'fixture');
  store.set('hosted-club', hosted.path, { ...hosted, status: 'ready', title: 'Second Club' });
  const oauth = { async clubGrant() { return 'member'; } };
  const pilotSpace = { authority, oauth, async read() { return { state: 'ready' }; } };
  const hostedClubSpace = () => ({ ...pilotSpace, uri: hosted.spaceUri });
  const myClubs = createMyClubs({ store, publication, pilotSpace, hostedClubSpace });
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  myClubs.recordVisit(did, pilotClubPath, now - 2_000);
  const expiry = now + 1_000;
  store.set('club-recent-visit', did, { path: hosted.path, startedAt: now }, expiry);
  assert.equal((await myClubs.forAccount(did, () => false)).lastClub.path, hosted.path);
  assert.deepEqual(store.get('club-known-visit', did), [pilotClubPath]);
  assert.equal((await myClubs.forAccount(did, () => true)).lastClub.path, hosted.path);
  assert.deepEqual(store.get('club-known-visit', did), [hosted.path, pilotClubPath]);

  now = expiry;
  const dashboard = await myClubs.forAccount(did, () => true);
  assert.equal(dashboard.lastClub.path, pilotClubPath);
  assert.deepEqual(dashboard.memberClubs.map(club => club.path), [hosted.path, pilotClubPath]);
});

test('My clubs uses the newest verified visit even during overlapping visits', async t => {
  for (const overlap of ['previously known', 'first-time', 'newly revoked']) {
    await t.test(overlap, async child => {
      const store = openStore(':memory:');
      child.after(() => store.close());
      const publication = createClubPublication({ store, hosting: true });
      const authority = 'did:plc:' + 'b'.repeat(24);
      const second = clubForSpace(authority, 'fixture');
      store.set('hosted-club', second.path, { ...second, status: 'ready', title: 'Second Club' });
      const started = Promise.withResolvers();
      const release = Promise.withResolvers();
      const oauth = { async clubGrant() { return 'member'; } };
      const pilotSpace = { authority, oauth, async read() {
        started.resolve();
        await release.promise;
        return { state: 'ready' };
      } };
      const privateSpace = { ...pilotSpace, uri: second.spaceUri, async read() {
        return { state: overlap === 'newly revoked' ? 'invitation' : 'ready' };
      } };
      const myClubs = createMyClubs({ store, publication, pilotSpace, hostedClubSpace: () => privateSpace });
      const now = Date.now();
      if (overlap === 'previously known') myClubs.recordVisit(did, second.path, now - 2_000);
      myClubs.recordVisit(did, pilotClubPath, now - 1_000);
      const loading = myClubs.forAccount(did, () => true);
      await started.promise;
      myClubs.recordVisit(did, second.path, now);
      release.resolve();
      assert.equal(myClubs.lastVisit(did), second.path);
      const dashboard = await loading;
      assert.equal(dashboard.lastClub.path, overlap === 'newly revoked' ? pilotClubPath : second.path);
      assert.equal(dashboard.memberClubs.some(club => club.path === second.path), overlap !== 'newly revoked');
    });
  }
});

test('same-name host entries have distinct names on both club and management links', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: true });
  const myClubs = createMyClubs({ store, publication, pilotSpace: { authority: did } });
  const { hostClubs: [pilot] } = await myClubs.forAccount(did);
  const second = clubForSpace(did, 'fixture');
  store.set('hosted-club', second.path, { ...second, status: 'ready', title: pilot.title.replace(' ', '  ') });
  store.claimClubAlias(second.path, '/@host.example/another-club');
  const dashboard = await myClubs.forAccount(did);
  const html = renderMyClubs({ ...dashboard, accountLink: '/account' });
  assert.equal(dashboard.hostClubs.length, 2);
  for (const { path, title, detail } of dashboard.hostClubs) {
    assert.ok(detail);
    assert.ok(html.includes(`href="${path}">${title}<span class="my-clubs-detail"> ${detail}</span></a>`));
    assert.ok(html.includes(`href="${path}/manage" aria-label="Manage club ${title} · ${detail}"`));
  }
  assert.notEqual(dashboard.hostClubs[0].detail, dashboard.hostClubs[1].detail);
});

test('My clubs classifies a club published during verification under its new host', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: true });
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const oauth = { async clubGrant() { return 'member'; } };
  const pilotSpace = { authority: 'did:plc:' + 'b'.repeat(24), oauth, async read() {
    entered.resolve();
    await release.promise;
    return { state: 'ready' };
  } };
  const club = clubForSpace(did, 'new-club');
  const hostedClubSpace = () => ({ uri: club.spaceUri, oauth, async read() { return { state: 'ready' }; } });
  const myClubs = createMyClubs({ store, publication, pilotSpace, hostedClubSpace });
  const now = Date.now();
  myClubs.recordVisit(did, pilotClubPath, now - 100);
  const loading = myClubs.forAccount(did);
  await entered.promise;
  store.set('hosted-club', club.path, { ...club, status: 'ready', title: 'New Club' });
  myClubs.recordVisit(did, club.path, now);
  release.resolve();
  const dashboard = await loading;
  assert.equal(dashboard.lastClub?.path, club.path);
  assert.deepEqual(dashboard.hostClubs.map(club => club.path), [club.path]);
  assert.deepEqual(dashboard.memberClubs.map(club => club.path), [pilotClubPath]);
});

test('My clubs uses edited titles and publication fallbacks without reading complete appearances', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: true });
  const club = clubForSpace(did, 'fixture');
  store.set('hosted-club', club.path, { ...club, status: 'ready', title: 'Published Title' });
  const myClubs = createMyClubs({ store, publication, pilotSpace: { authority: did } });
  const get = store.get;
  t.mock.method(store, 'get', (namespace, key) => {
    assert.notEqual(namespace, 'club-appearance');
    return get(namespace, key);
  });
  assert.deepEqual((await myClubs.forAccount(did)).hostClubs.map(club => club.title),
    ['Neuromancer TV Club', 'Published Title']);
  store.set('club-appearance', club.path, { title: 'Edited Title', cover: { bytes: 'fixture-cover-data' } });
  assert.deepEqual((await myClubs.forAccount(did)).hostClubs.map(club => club.title),
    ['Neuromancer TV Club', 'Edited Title']);
});

test('My clubs keeps a legacy fallback visit until its original expiry after opening another club', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: true });
  const authority = 'did:plc:' + 'b'.repeat(24);
  const second = clubForSpace(authority, 'fixture');
  store.set('hosted-club', second.path, { ...second, status: 'ready', title: 'Second Club' });
  const oauth = { async clubGrant() { return 'member'; } };
  const pilotSpace = { authority, oauth, async read() { return { state: 'ready' }; } };
  const privateSpace = { ...pilotSpace, uri: second.spaceUri };
  const myClubs = createMyClubs({ store, publication, pilotSpace, hostedClubSpace: () => privateSpace });
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  // Alpha.44 started the visit when the request opened and set expiry when it completed.
  const startedAt = now - 30 * 24 * 60 * 60 * 1000 - 1_000;
  const originalExpiry = now + 1_000;
  store.set('club-recent-visit', did, { path: pilotClubPath, startedAt }, originalExpiry);
  myClubs.recordVisit(did, second.path, now);
  assert.equal((await myClubs.forAccount(did, () => true)).lastClub.path, second.path);

  privateSpace.read = async () => ({ state: 'invitation' });
  assert.equal((await myClubs.forAccount(did, () => true)).lastClub?.path, pilotClubPath);
  now = originalExpiry;
  const dashboard = await myClubs.forAccount(did, () => true);
  assert.equal(dashboard.lastClub, undefined);
  assert.deepEqual(dashboard.memberClubs.map(club => club.path), [pilotClubPath]);
});

test('My clubs returns only the signed-in account’s hosted and verified member clubs', async t => {
  const { origin, accounts, pilot, second } = await startTvClubFixture(t);
  const browser = await session(t, origin);
  const signedOut = await browser.get('/my-clubs');
  assert.equal(await browser.location(signedOut), '/account?next=%2Fmy-clubs');
  assert.equal(signedOut.headers()['cache-control'], 'private, no-store');

  await browser.signIn(accounts.host, '/my-clubs');
  assert.match(await browser.page('/'), /href="\/my-clubs">My clubs</);
  const owned = await browser.page('/my-clubs');
  assert.match(owned, /Clubs I host/);
  assert.ok(owned.includes(`href="${pilot.path}/manage"`));
  assert.doesNotMatch(owned, /Second Club/);

  assert.match(await browser.page(second.path + '/episodes/1'), /href="\/my-clubs">My clubs</);
  assert.equal(await browser.approve(second.path + '/login', { topic: 'episode-1' }), second.path + '/episodes/1');
  await browser.page(second.path + '/episodes/1');
  const dashboard = await browser.get('/my-clubs');
  assert.equal(dashboard.headers()['cache-control'], 'private, no-store');
  const both = await dashboard.text();
  assert.match(both, /Clubs I’ve joined/);
  assert.ok(both.includes(`href="${second.path}">Return to last club`));
  assert.ok(both.includes(`href="${second.path}">Second Club`));
  assert.ok(!both.includes(`href="${second.path}/manage"`));
  assert.ok(!both.includes(second.post.text));

  const verifyMember = second.read;
  function pauseMemberCheck() {
    const checked = Promise.withResolvers();
    const release = Promise.withResolvers();
    second.read = async (viewer, topic) => {
      assert.equal(topic, undefined);
      const allowed = await verifyMember(viewer);
      checked.resolve();
      await release.promise;
      return allowed;
    };
    return { checked: checked.promise, resume() {
      second.read = verifyMember;
      release.resolve();
    } };
  }

  second.revokedAtProvider.add(accounts.host.did);
  assert.equal(await second.oauth.clubGrant(accounts.host.did), 'member');
  assert.equal(second.roster.has(accounts.host.did), true);
  assert.doesNotMatch(await browser.page('/my-clubs'), /Second Club|Return to last club/);
  second.revokedAtProvider.delete(accounts.host.did);

  const grant = second.oauth.clubGrant;
  const grantCheck = pauseMemberCheck();
  const inFlightGrant = browser.get('/my-clubs');
  await grantCheck.checked;
  second.oauth.clubGrant = async () => undefined;
  grantCheck.resume();
  assert.doesNotMatch(await (await inFlightGrant).text(), /Second Club/);
  second.oauth.clubGrant = grant;

  second.read = async () => ({ state: 'unavailable' });
  const unavailable = await browser.page('/my-clubs');
  assert.doesNotMatch(unavailable, /Second Club/);
  assert.ok(unavailable.includes(`href="${pilot.path}/manage"`));
  assert.match(unavailable, /Some clubs could not be checked/);
  assert.doesNotMatch(unavailable, /open the invitation link/);
  second.read = verifyMember;

  second.roster.delete(accounts.host.did);
  const revoked = await browser.page('/my-clubs');
  assert.doesNotMatch(revoked, /Second Club/);
  assert.ok(revoked.includes(`href="${pilot.path}/manage"`));

  second.roster.add(accounts.host.did);
  await browser.page('/account?next=%2Fmy-clubs');
  const sessionCheck = pauseMemberCheck();
  const inFlightSession = browser.get('/my-clubs');
  await sessionCheck.checked;
  const logout = await browser.post('/account/logout', { next: '/my-clubs' });
  sessionCheck.resume();
  assert.equal(await browser.location(logout), '/my-clubs');
  assert.equal(await browser.location(await inFlightSession), '/account?next=%2Fmy-clubs');
  await browser.signIn(accounts.kai, '/my-clubs');
  const empty = await browser.page('/my-clubs');
  assert.match(empty, /open (?:the|your) invitation link/i);
  assert.doesNotMatch(empty, /Second Club|Neuromancer TV Club/);
});

test('two enrolled hosts publish clubs with the same name and independently authorize their discussions', async t => {
  const catalogDid = 'did:plc:' + 'z'.repeat(24);
  const { origin, accounts, rehearsalSpaces } = await startTvClubFixture(t, { rehearseHosts: true, catalogDid });
  const name = 'Friday Night Neuromancer';
  const kai = await session(t, origin);
  const rowan = await session(t, origin);
  const guest = await session(t, origin);
  assert.equal(await guest.location(await guest.get('/clubs/start')), '/account?next=%2Fclubs%2Fstart');
  await guest.signIn(accounts.sam);
  const ineligible = await guest.get('/clubs/start');
  assert.equal(ineligible.status(), 403);
  const denial = await ineligible.text();
  assert.match(denial, /Sign out to switch accounts/);
  assert.match(denial, /href="\/">Back to TV Club/);

  async function create(browser, actor) {
    await browser.signIn(actor);
    assert.match(await browser.page('/my-clubs'), /Start a Neuromancer club/);
    const setup = await browser.location(await browser.get('/clubs/start'));
    const path = setup.slice(0, -'/setup'.length);
    await browser.page(setup);
    assert.equal(await browser.approve(path + '/login'), setup);
    assert.match(await browser.page(setup), new RegExp(actor.handle));
    assert.equal(await browser.location(await browser.post(setup, { title: name })), path);
    assert.equal(await browser.location(await browser.post(setup, { title: name })), path);
    const home = await browser.page(path);
    assert.ok(home.includes(name) && home.includes(origin + path));
    const space = rehearsalSpaces.get(path);
    assert.equal(space.creates, 1);
    assert.equal(space.authority, actor.did);
    return { path, space };
  }
  const a = await create(kai, accounts.kai);
  const b = await create(rowan, accounts.rowan);
  assert.notEqual(a.path, b.path);
  assert.notEqual(a.space.uri, b.space.uri);
  const schedules = [];
  for (const [browser, { path }] of [[kai, a], [rowan, b]]) {
    const feed = await browser.get(path + '/events.json');
    const calendar = await browser.get(path + '/releases.ics');
    assert.equal(feed.status(), 200);
    assert.equal(calendar.status(), 200);
    schedules.push({ events: (await feed.json()).events, calendar: await calendar.text() });
  }
  const [schedule, otherSchedule] = schedules;
  assert.deepEqual(schedule, otherSchedule);
  const eventKeys = [
    '3n3v4k34hvc6b', '3n3v4k34hvd6b', '3n3v4k34hve6b', '3n3v4k34hvf6b', '3n3v4k34hvg6b',
    '3n3v4k34hvh6b', '3n3v4k34hvi6b', '3n3v4k34hvj6b', '3n3v4k34hvk6b', '3n3v4k34hvl6b',
  ];
  const entries = [...schedule.calendar.replaceAll('\r\n ', '').matchAll(/BEGIN:VEVENT\r\n([\s\S]*?)\r\nEND:VEVENT/g)]
    .map(([, entry]) => entry.split('\r\n'));
  assert.equal(schedule.events.length, 10);
  assert.equal(entries.length, 10);
  for (const [index, event] of schedule.events.entries()) {
    const episodePage = `https://media.example/shows/neuromancer/episodes/episode-${index + 1}`;
    const eventUri = `at://${catalogDid}/community.lexicon.calendar.event/${eventKeys[index]}`;
    const release = index === 1 ? 'episode-2' : `release-${Math.max(1, index)}`;
    assert.equal(event.episodePage, episodePage);
    assert.equal(event.uri, eventUri);
    assert.ok(entries[index].includes(`URL:${episodePage}`));
    assert.ok(entries[index].includes(`X-ATPROTO-URI:${eventUri}`));
    assert.ok(entries[index].includes(`UID:neuromancer-${release}@media.example`));
  }
  assert.deepEqual(schedule.events.filter(event => event.date === '2027-01-22'), schedule.events.slice(0, 2));
  assert.deepEqual(entries.filter(entry => entry.includes('DTSTART;VALUE=DATE:20270122')), entries.slice(0, 2));
  assert.equal((await kai.get(b.path + '/manage')).status(), 403);
  await rowan.page(b.path + '/manage');
  assert.match(await rowan.location(await rowan.post(b.path + '/member',
    { member: accounts.kai.handle, action: 'invite' })), /notice=invited$/);
  await kai.page(b.path);
  assert.equal(await kai.approve(b.path + '/login'), b.path);
  await kai.page(b.path);
  const dashboard = await kai.page('/my-clubs');
  for (const club of [a, b]) assert.ok(dashboard.includes(`href="${club.path}">${name}<span class="my-clubs-detail">`));
  assert.ok(dashboard.includes(`Last visited: ${name}<span class="my-clubs-detail"> ${accounts.rowan.did} · ${b.path.split('/').at(-1)}</span>`));
  assert.ok(dashboard.includes(`href="${a.path}/manage"`));
  assert.ok(!dashboard.includes(`href="${b.path}/manage"`));
  assert.doesNotMatch(dashboard, /Start a Neuromancer club/);

  const reader = await session(t, origin);
  await reader.signIn(accounts.morgan);
  await kai.page(a.path + '/appearance');
  assert.match(await kai.location(await kai.post(a.path + '/alias', { slug: 'friday-night' })), /alias=saved$/);
  for (const [host, club] of [[kai, a], [rowan, b]]) {
    await host.page(club.path + '/manage');
    assert.match(await host.location(await host.post(club.path + '/member',
      { member: accounts.morgan.handle, action: 'invite' })), /notice=invited$/);
    await reader.page(club.path);
    assert.equal(await reader.approve(club.path + '/login'), club.path);
    await reader.page(club.path);
  }
  const joined = await reader.page('/my-clubs');
  assert.ok(joined.includes(`href="${a.path}">${name}<span class="my-clubs-detail"> @${accounts.kai.handle}/friday-night</span></a>`));
  assert.ok(joined.includes(`href="${b.path}">${name}<span class="my-clubs-detail"> ${accounts.rowan.did} · ${b.path.split('/').at(-1)}</span></a>`));

  await kai.page(a.path + '/appearance');
  const appearance = await kai.post(a.path + '/appearance', { revision: '', title: 'New Friday name',
    invitation: 'Watch together', coverMode: 'none' }, 'multipart');
  assert.equal(appearance.status(), 303);
  assert.match(await kai.page(a.path), /New Friday name/);
  assert.doesNotMatch(await rowan.page(b.path), /New Friday name/);
  accounts.kai.handle = 'renamed-kai.example';
  const renamedHost = await session(t, origin);
  await renamedHost.signIn(accounts.kai);
  assert.equal(await renamedHost.location(await renamedHost.get('/clubs/start')), a.path + '/setup');
  assert.equal(await renamedHost.location(await renamedHost.get(a.path + '/setup')), a.path);

  async function startThread(browser, club, subject) {
    await browser.page(club.path + '/episodes/1');
    const target = await browser.location(await browser.post(club.path + '/post',
      { topic: 'episode-1', text: subject, subject }));
    const thread = new URL(target, origin).searchParams.get('thread');
    assert.ok(thread);
    return thread;
  }
  const first = await startThread(kai, a, 'Kai private thread');
  const second = await startThread(rowan, b, 'Rowan private thread');
  await rowan.page(b.path + '/manage');
  assert.match(await rowan.location(await rowan.post(b.path + '/member',
    { member: accounts.sam.handle, action: 'invite' })), /notice=invited$/);
  async function openThread(club, thread) {
    const link = `${club.path}/episodes/1?thread=${thread}&message=${thread}#message-${thread}`;
    const before = await guest.page(link);
    assert.doesNotMatch(before, /Kai private thread|Rowan private thread/);
    assert.equal(await guest.approve(club.path + '/login', { topic: 'episode-1', thread, message: thread }), link);
    return guest.page(link);
  }
  assert.match(await openThread(a, first), /Invitation required/i);
  const accepted = await openThread(b, second);
  assert.match(accepted, /Rowan private thread/);
  assert.doesNotMatch(accepted, /Kai private thread/);
  const root = /name="root" value="([^"]+)"/.exec(accepted)[1];
  const reply = await guest.location(await guest.post(b.path + '/post', { topic: 'episode-1',
    root, parent: root, text: 'Sam replies in Rowan’s club' }));
  assert.match(await guest.page(reply), /Sam replies in Rowan’s club/);
  const replyKey = new URL(reply, origin).searchParams.get('message');
  assert.ok(replyKey && replyKey !== second);
  const sharedReply = `${b.path}/episodes/1?thread=${second}&message=${replyKey}&sort=oldest#message-${replyKey}`;
  const cold = await session(t, origin);
  assert.doesNotMatch(await cold.page(sharedReply), /Sam replies|Rowan private thread/);
  assert.equal(await cold.approve(b.path + '/login', { handle: accounts.sam.handle,
    topic: 'episode-1', thread: second, message: replyKey, sort: 'oldest' }), sharedReply);
  assert.match(await cold.page(sharedReply), /Sam replies in Rowan’s club/);
  assert.doesNotMatch(await kai.page(a.path + '/episodes/1'), /Sam replies|Rowan private thread/);
  await rowan.page(b.path + '/manage');
  assert.match(await rowan.location(await rowan.post(b.path + '/member',
    { member: accounts.sam.handle, action: 'revoke' })), /notice=revoked$/);
  const revoked = await guest.page(reply);
  assert.match(revoked, /Invitation required/i);
  assert.doesNotMatch(revoked, /Sam replies|Rowan private thread/);

  const keys = new Set();
  for (let i = 0; i < 32; i++) {
    const uri = await b.space.post(accounts.rowan.did, 'kickoff', 'Fixture message', {});
    const key = uri.split('/').at(-1);
    assert.ok(isStringFormat(key, 'tid'));
    keys.add(key);
  }
  assert.equal(keys.size, 32);
});
