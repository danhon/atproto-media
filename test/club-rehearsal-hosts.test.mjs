import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { JoseKey } from '@atproto/oauth-client-node';
import { isStringFormat } from '@atproto/lex';
import { request } from 'playwright';
import { buildAtproto } from '../src/atproto.mjs';
import { startTvClubFixture } from '../scripts/tv-club-browser-fixture.mjs';
import { clubForSpace, rehearsalClub, rehearsalHostDids } from '../src/club-onboarding.mjs';
import { createClubPublication } from '../src/club-publication.mjs';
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
  async function signIn(actor) {
    await page('/account?next=%2Fclubs%2Fstart');
    assert.equal(await approve('/account/login', { handle: actor.handle, next: '/clubs/start' }), '/clubs/start');
  }
  return { get, page, post, approve, location, signIn };
}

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
