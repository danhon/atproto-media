import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JoseKey } from '@atproto/oauth-client-node';
import { isStringFormat, XrpcResponseError } from '@atproto/lex';
import { request } from 'playwright';
import { buildAtproto } from '../src/atproto.mjs';
import { installFixtureCovers, startTvClubFixture } from '../scripts/tv-club-browser-fixture.mjs';
import { pilotClubPath } from '../src/club-address.mjs';
import { renderMyClubs } from '../src/club-home.mjs';
import { createClubConsent } from '../src/club-consent.mjs';
import { clubForSpace, rehearsalClub, rehearsalHostDids } from '../src/club-onboarding.mjs';
import { createClubPublication } from '../src/club-publication.mjs';
import { createClubVisibility } from '../src/club-visibility.mjs';
import { clubPostKey } from '../src/club-threads.mjs';
import { createMyClubs } from '../src/my-clubs.mjs';
import { buildBackfillRecords } from '../src/media.mjs';
import { openStore } from '../src/store.mjs';
import { start } from '../src/server.mjs';

const did = 'did:plc:' + 'a'.repeat(24);

test('documentation-only startup ignores disabled club hosting settings', async t => {
  const server = await start({ DOCS_ONLY: '1', PORT: '0', BIND_HOST: '127.0.0.1',
    TV_CLUB_HOST_WAITLIST: '1', TV_CLUB_WAITLIST_CONTACT: 'unused-placeholder',
    TV_CLUB_REHEARSAL_HOST_DIDS: 'unused-placeholder' });
  t.after(() => new Promise(resolve => server.close(resolve)));
  if (!server.listening) await once(server, 'listening');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/healthz`);
  assert.equal(response.status, 200);
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/host-waitlist`)).status, 404);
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

test('the signup deadline also reaches the SDK pushed authorization request', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'fixture-key');
  const issuer = 'https://bsky.social';
  const deadline = new AbortController();
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', ms => ms === 5000 ? deadline.signal : timeout(ms));
  let parForm;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input.url ?? input);
    assert.equal(url.origin, issuer);
    if (url.pathname === '/.well-known/oauth-protected-resource') return new Response(null, { status: 404 });
    if (url.pathname === '/.well-known/oauth-authorization-server') return Response.json({
      issuer, authorization_endpoint: `${issuer}/oauth/authorize`, token_endpoint: `${issuer}/oauth/token`,
      pushed_authorization_request_endpoint: `${issuer}/oauth/par`, require_pushed_authorization_requests: true,
      client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['private_key_jwt'], token_endpoint_auth_signing_alg_values_supported: ['ES256'],
      dpop_signing_alg_values_supported: ['ES256'], code_challenge_methods_supported: ['S256'],
      scopes_supported: ['atproto'], prompt_values_supported: ['create'],
    });
    assert.equal(url.pathname, '/oauth/par');
    parForm = await input.formData();
    deadline.abort(new DOMException('Fixture signup deadline', 'TimeoutError'));
    (init?.signal ?? input.signal)?.throwIfAborted();
    return Response.json({ request_uri: 'urn:ietf:params:oauth:request_uri:fixture', expires_in: 60 });
  });
  const account = await buildAtproto({ origin: 'https://tvclub.example', privateJwk: JSON.stringify(key.privateJwk), store, clubAccount: true });
  await assert.rejects(() => account.startAccountSignup('fixture-state'));
  assert.equal(parForm?.get('prompt'), 'create');
  assert.equal(parForm?.get('scope'), 'atproto');
});

test('signup callback checks eligibility before exchange and before establishing a session', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const next = pilotClubPath + '/kickoff';
  let allowed = true;
  let browserId;
  let attempts = 0;
  let exchanges = 0;
  const consent = createClubConsent({ store, browserTtl: 60_000, signupAllowed: () => allowed,
    async handleFor() { return 'new.example'; },
    persistBrowser(viewer, { bucket }, fields) {
      const session = { ...fields, viewer, id: `browser-${++attempts}` };
      store.set(bucket, session.id, session);
      return session;
    },
    accountOAuth: {
      async startAccountSignup(state) {
        browserId = state;
        return new URL('https://bsky.social/oauth/authorize');
      },
      async matchesBrowserState(nonce, state) { return nonce === 'fixture-nonce' && state === browserId; },
      async completeAccountCallback() {
        exchanges++;
        allowed = false;
        return { state: browserId, did };
      },
    },
  });
  const started = await consent.site().startSignup(next);
  const params = new URLSearchParams({ state: 'fixture-nonce', iss: 'https://bsky.social' });
  const retry = '/account?' + new URLSearchParams({ next });
  allowed = false;
  assert.deepEqual(await consent.site(started.browser.id).complete(params), { status: 'invalid-state', retry });
  assert.equal(exchanges, 0);
  allowed = true;
  assert.deepEqual(await consent.site(started.browser.id).complete(params), { status: 'changed', retry });
  assert.equal(exchanges, 1);
  assert.equal(consent.site(started.browser.id).browser?.viewer, null);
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
    assert.equal(await publication.publish({ path, viewer, space: wrong, title: 'Orbit Club', visibility: 'private',
      accountId: 'session', isCurrent: () => true }), 'conflict');
    assert.equal(wrong.create.mock.callCount(), 0);
    assert.equal(publication.lookup(path), undefined);
  }
});

async function session(t, origin) {
  const client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  t.after(() => client.dispose());
  const get = path => client.get(path, { maxRedirects: 0 });
  const head = path => client.head(path, { maxRedirects: 0 });
  let csrf;
  async function page(path, status = 200) {
    const response = await get(path);
    assert.equal(response.status(), status, path);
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
  function providerCallback(provider) {
    return client.post(provider, { maxRedirects: 0 }).then(location);
  }
  async function approve(endpoint, fields) {
    const provider = await location(await post(endpoint, fields));
    return location(await get(await providerCallback(provider)));
  }
  async function signIn(actor, next = '/clubs/start') {
    await page('/account?' + new URLSearchParams({ next }));
    assert.equal(await approve('/account/login', { handle: actor.handle, next }), next);
  }
  return { get, head, page, post, approve, location, signIn, providerCallback };
}

test('a PDS cover stays members-only until approved and goes private even if public deletion fails', async t => {
  const { origin, second, accounts, store } = await startTvClubFixture(t);
  const { path } = second;
  const editor = path + '/appearance';
  const episode = path + '/episodes/1';
  const owner = await session(t, origin);
  const member = await session(t, origin);
  const guest = await session(t, origin);
  const alt = 'A silver moon over the fixture skyline';
  const covers = installFixtureCovers(second);
  covers.deletionBlocked = true;
  const revision = html => /name="revision" value="([^"]*)"/.exec(html)[1];
  const visibilityRevision = html => /name="visibilityRevision" value="([^"]*)"/.exec(html)[1];
  const coverUrl = html => /class="club-hero-cover" src="([^"]+)"/.exec(html)[1].replaceAll('&amp;', '&');
  const noCover = html => {
    assert.doesNotMatch(html, /cover\.jpg|og:image/);
    assert.ok(!html.includes(alt));
  };
  await owner.signIn(accounts.secondHost, path);
  await owner.page(path + '/manage');
  await owner.approve(path + '/manage');
  const before = await owner.page(editor);
  const image = { name: 'club.png', mimeType: 'image/png',
    buffer: await readFile(new URL('../public/docs/examples/compose.png', import.meta.url)) };
  assert.match(before, /name="coverStorage" value="pds"/);
  const upload = { revision: revision(before), coverStorage: 'pds', title: 'Second Club', invitation: 'Watch together',
    skin: 'standard', coverMode: 'keep', alt, image };
  assert.equal((await owner.post(editor, { ...upload, coverStorage: 'local' }, 'multipart')).status(), 409);
  assert.equal(await owner.location(await owner.post(editor, upload, 'multipart')), editor);
  const { jpeg } = covers;
  assert.equal(jpeg.subarray(0, 2).toString('hex'), 'ffd8');
  assert.ok(!JSON.stringify(store.get('club-appearance', path)).includes(jpeg.toString('base64')));
  assert.equal(covers.approved, undefined);
  noCover(await guest.page(path));
  noCover(await guest.page(episode));

  await member.signIn(accounts.host, episode);
  noCover(await member.page(episode));
  await member.approve(path + '/login', { topic: 'episode-1' });
  const landing = await member.page(path);
  const privateUrl = coverUrl(landing);
  assert.ok(landing.includes(`alt="${alt}"`));
  assert.doesNotMatch(landing, /og:image/);
  const discussion = await member.page(episode);
  assert.ok(discussion.includes(privateUrl));
  assert.ok(discussion.includes(`alt="${alt}"`));
  assert.doesNotMatch(discussion, /og:image/);
  const privateImage = await member.get(privateUrl);
  assert.match(privateImage.headers()['cache-control'], /no-store/);
  assert.deepEqual(await privateImage.body(), jpeg);
  assert.equal((await member.head(privateUrl)).status(), 200);
  assert.equal((await guest.get(privateUrl)).status(), 404);
  assert.equal((await guest.head(privateUrl)).status(), 404);

  const preview = await owner.page(editor);
  assert.ok(preview.includes(`data-saved-cover src="${privateUrl}" alt="${alt}"`));
  assert.match(preview, /name="coverAction" value="publish"/);
  const approval = { revision: revision(preview), visibilityRevision: visibilityRevision(preview), coverAction: 'publish' };
  assert.equal(await owner.location(await owner.post(editor, approval, 'multipart')), editor);
  const visible = await guest.page(path);
  const publicUrl = coverUrl(visible);
  assert.notEqual(publicUrl, privateUrl);
  assert.ok(visible.includes(`alt="${alt}"`));
  assert.ok(visible.includes(`property="og:image" content="${origin}${publicUrl}"`));
  assert.ok(visible.includes(`property="og:image:alt" content="${alt}"`));
  assert.deepEqual(await (await guest.get(publicUrl)).body(), jpeg);
  assert.equal((await guest.head(publicUrl)).status(), 200);
  assert.equal((await guest.get(privateUrl)).status(), 404);
  second.roster.delete(accounts.host.did);
  assert.equal((await member.get(privateUrl)).status(), 404);
  assert.equal((await member.head(privateUrl)).status(), 404);

  async function changeVisibility(visibility) {
    const edit = await owner.page(editor);
    const result = await owner.post(path + '/visibility', { visibility, visibilityRevision: visibilityRevision(edit) });
    assert.equal(await owner.location(result), path + '/manage');
  }
  await changeVisibility('private');
  assert.ok(covers.withdrawals.includes(covers.approved.version));
  noCover(await guest.page(path, 404));
  assert.equal((await guest.get(publicUrl)).status(), 404);
  assert.equal((await guest.head(publicUrl)).status(), 404);
  assert.match(await owner.page(path + '/manage'), /public cover may still be on your PDS/);
  await owner.approve(path + '/manage');
  const warning = await owner.page(editor);
  assert.match(warning, /public cover may still be on your PDS/);
  assert.doesNotMatch(warning, /name="coverAction" value="publish"/);
  covers.deletionBlocked = false;
  const retry = { revision: revision(warning), visibilityRevision: visibilityRevision(warning), coverAction: 'retry' };
  assert.equal(await owner.location(await owner.post(editor, retry, 'multipart')), editor);
  assert.equal(covers.approved, undefined);
  assert.match(await owner.page(editor), /PDS confirmed removal/);
  await changeVisibility('unlisted');
  noCover(await guest.page(path));
  assert.equal((await guest.get(publicUrl)).status(), 404);
});

test('private setup stays hidden during renewal, an interrupted save and the first guest request', async t => {
  const { origin, accounts, rehearsalSpaces, store } = await startTvClubFixture(t, { rehearseHosts: true });
  const owner = await session(t, origin);
  const guest = await session(t, origin);
  await owner.signIn(accounts.kai);
  const setup = await owner.location(await owner.get('/clubs/start'));
  const path = setup.slice(0, -'/setup'.length);
  await owner.page(setup);
  await owner.approve(path + '/login');
  const form = await owner.page(setup);
  assert.doesNotMatch(form, /name="visibility"[^>]*checked/);
  assert.match(form, /Invited members only[\s\S]+Anyone with the link/);
  assert.match(form, /data-preview="private"[\s\S]+Page unavailable \| TV Club/);
  assert.match(form, /data-preview="unlisted"[\s\S]+Watch schedule[\s\S]+Shared link[\s\S]+Create club/);
  const input = { title: 'Friday Night', visibility: 'private' };
  const space = rehearsalSpaces.get(path);
  const other = await session(t, origin);
  await other.signIn(accounts.sam, setup);
  async function anonymousSetup() {
    for (const browser of [guest, other]) {
      const html = await browser.page(setup);
      for (const value of [input.title, accounts.kai.did, accounts.kai.handle, 'data-preview=']) {
        assert.ok(!html.includes(value));
      }
    }
  }
  await anonymousSetup();
  const alias = '/@kai.example/friday';
  store.claimClubAlias(path, alias);
  async function hidden() {
    for (const address of [path, path + '/events.json', path + '/releases.ics', path + '/cover.jpg?v=test', alias]) {
      const response = await guest.get(address);
      assert.equal(response.status(), 404, address);
      assert.doesNotMatch(await response.text(), /Friday Night|og:|Watch schedule|data-skin|kai\.example/);
    }
  }
  for (const fields of [{ title: input.title }, { ...input, visibility: 'public' }]) {
    assert.equal((await owner.post(setup, fields)).status(), 400);
    assert.equal(store.get('hosted-club', path), undefined);
    assert.equal(space.creates, 0);
  }
  const create = space.create;
  space.create = async () => { throw Object.assign(new Error('Denied'), { status: 403 }); };
  assert.equal((await owner.post(setup, input)).status(), 403);
  await hidden();
  assert.equal(await owner.approve(path + '/login'), setup);
  const resumed = await owner.page(setup);
  assert.match(resumed, /name="title"[^>]*value="Friday Night"/);
  assert.match(resumed, /name="visibility" value="private"[^>]*checked/);
  space.create = async viewer => { await create(viewer); throw new Error('Response lost'); };
  assert.equal((await owner.post(setup, input)).status(), 503);
  await hidden();
  await anonymousSetup();
  assert.equal((await owner.post(setup, { ...input, visibility: 'unlisted' })).status(), 409);
  assert.equal(space.creates, 1);
  space.create = create;
  assert.equal(await owner.location(await owner.post(setup, input)), path);
  await hidden();
  assert.equal(await owner.location(await owner.get(setup)), path);
  assert.equal((await guest.get(setup)).status(), 404);
  assert.equal((await other.get(setup)).status(), 404);
  assert.equal((await guest.get(path + '/oauth-client-metadata.json')).status(), 404);
  assert.equal(await owner.location(await owner.post(setup, input)), path);
  assert.equal((await owner.post(setup, { ...input, visibility: 'unlisted' })).status(), 409);
  assert.equal(space.creates, 2);
  const consent = await owner.page(path);
  assert.match(consent, /Allow Space management/);
  assert.doesNotMatch(consent, /Friday Night/);
  assert.equal(await owner.approve(path + '/manage', { inviteReturn: path }), path);
  assert.match(await owner.page(path), /Friday Night/);
  await hidden();
});

test('a newly created rehearsal club keeps its invitees when switching to private consent', async t => {
  const { origin, accounts } = await startTvClubFixture(t, { rehearseHosts: true });
  const owner = await session(t, origin);
  await owner.signIn(accounts.kai);
  const setup = await owner.location(await owner.get('/clubs/start'));
  const path = setup.slice(0, -'/setup'.length);
  await owner.page(setup);
  await owner.approve(path + '/login');
  await owner.page(setup);
  assert.equal(await owner.location(await owner.post(setup, { title: 'Friday Club', visibility: 'unlisted' })), path);
  const guest = await session(t, origin);
  const first = await guest.page(path);
  assert.match(first, /property="og:title" content="Friday Club"/);
  assert.match(first, /property="og:description" content="Watch on your own time/);
  assert.match(first, /Watch schedule/);
  assert.doesNotMatch(first, /Start a thread|Invite member/);
  await owner.page(path + '/manage');
  assert.match(await owner.location(await owner.post(path + '/member',
    { member: accounts.sam.handle, action: 'invite' })), /notice=invited$/);
  const edit = await owner.page(path + '/appearance');
  const visibilityRevision = /name="visibilityRevision" value="([^"]*)"/.exec(edit)[1];
  assert.equal(await owner.location(await owner.post(path + '/visibility',
    { visibility: 'private', visibilityRevision })), path + '/manage');
  await owner.page(path + '/manage');
  assert.equal(await owner.approve(path + '/manage'), path + '/manage');

  const member = await session(t, origin);
  const invite = path + '/episodes/1';
  assert.equal((await member.get(invite)).status(), 404);
  await member.signIn(accounts.sam, invite);
  assert.match(await member.page(invite), /Allow club access/);
  assert.equal(await member.approve(path + '/login', { topic: 'episode-1', inviteReturn: invite }), invite);
  assert.match(await member.page(invite), /Start a thread/);
});

test('a private rehearsal club is indistinguishable from an unavailable club to guests', async t => {
  const { origin, store, second, secondClubAlias, accounts } = await startTvClubFixture(t);
  const owner = await session(t, origin);
  const member = await session(t, origin);
  const stranger = await session(t, origin);
  const unknown = '/clubs/c-' + 'f'.repeat(32);
  const episode = '/episodes/1?thread=' + clubPostKey(second.post.uri);
  const invite = second.path + episode;
  const pendingMember = await session(t, origin);
  await pendingMember.signIn(accounts.host, invite);
  await pendingMember.page(invite);
  const oldAuthorization = await pendingMember.location(await pendingMember.post(second.path + '/login', { topic: 'episode-1' }));
  const oldCallback = await pendingMember.providerCallback(oldAuthorization);
  await owner.signIn(accounts.secondHost, second.path);
  await owner.page(second.path + '/manage');
  await owner.approve(second.path + '/manage');
  const edit = await owner.page(second.path + '/appearance');
  const revision = /name="visibilityRevision" value="([^"]*)"/.exec(edit)?.[1] ?? '';
  const changed = await owner.post(second.path + '/visibility', { visibility: 'private', visibilityRevision: revision });
  assert.equal(await owner.location(changed), second.path + '/manage');
  await owner.page(second.path + '/manage');
  const provider = await owner.location(await owner.post(second.path + '/manage'));
  const callback = await owner.providerCallback(provider);
  assert.match(callback, /^\/club-oauth\/[0-9a-f]{48}\/oauth\/callback\?/);
  const oauthPath = callback.split('/oauth/callback')[0];
  const metadata = await stranger.get(oauthPath + '/oauth-client-metadata.json');
  assert.equal(metadata.status(), 200);
  assert.doesNotMatch(await metadata.text(), /Second Club|\/clubs\/c-/);
  assert.equal(await owner.location(await owner.get(callback)), second.path + '/manage');
  const readSpace = second.read;
  second.read = async () => ({ state: 'setup' });
  second.create = async () => { second.read = readSpace; return 'created'; };
  const setup = await owner.page(second.path + '/manage');
  assert.match(setup, /Create or verify Space/);
  assert.doesNotMatch(setup, /Second Club/);
  assert.equal(await owner.location(await owner.post(second.path + '/create')), second.path + '/manage?notice=created');

  async function verifyUnavailable(browser) {
    for (const suffix of ['', episode, '/events.json', '/releases.ics', '/episodes/1/event.json', '/cover.jpg?v=saved', '/manage', '/oauth-client-metadata.json']) {
      const hidden = await browser.get(second.path + suffix);
      const absent = await browser.get(unknown + suffix);
      assert.equal(hidden.status(), 404, suffix);
      assert.equal(absent.status(), 404, suffix);
      assert.equal(hidden.headers()['cache-control'], 'private, no-store');
      assert.equal((await hidden.text()).replaceAll(encodeURIComponent(second.path), encodeURIComponent(unknown))
        .replaceAll(second.path, unknown), await absent.text());
    }
  }
  await verifyUnavailable(stranger);
  assert.equal((await stranger.get(secondClubAlias)).status(), 404);
  assert.match(await stranger.page('/account?' + new URLSearchParams({ next: invite })), /Create an Atmosphere account/);
  await stranger.signIn(accounts.sam, invite);
  await verifyUnavailable(stranger);

  await t.test('a delayed membership check cannot replace the account cookie after sign-out', async t => {
    const leaving = await session(t, origin);
    await leaving.signIn(accounts.sam, invite);
    await leaving.page('/account');
    let signedOut;
    t.mock.method(second, 'canReadClubProfiles', async () => {
      signedOut = await leaving.post('/account/logout', { next: '/' });
      return false;
    });
    const delayed = await leaving.get(invite);
    assert.equal(await leaving.location(signedOut), '/');
    assert.equal(delayed.status(), 404);
    assert.equal(delayed.headers()['set-cookie'], undefined);
    assert.doesNotMatch(await delayed.text(), /@sam\.example|Second Club/);
  });

  const exact = invite + '#club-access';
  await member.signIn(accounts.host, exact);
  const consent = await member.page(invite);
  assert.match(consent, /Allow club access/);
  assert.doesNotMatch(consent, /Second Club|Welcome to the second fixture discussion/);
  assert.equal(await member.approve(second.path + '/login', { topic: 'episode-1', inviteReturn: exact }), exact);
  assert.match(await member.page(invite), /Welcome to the second fixture discussion/);

  await t.test('share checks current access and discloses no private audience after revocation', async () => {
    const share = invite + '&message=' + clubPostKey(second.post.uri) + '&share=1';
    assert.match(await member.page('/my-clubs'), /Club page · Invited members only/);
    assert.match(await member.page(share), /id="share-message-help">Signed-out visitors and link previews see a generic TV Club page/);
    assert.match(await owner.page(second.path + '/manage?share=1'), /id="share-club-help">Signed-out visitors and link previews see a generic TV Club page/);
    second.roster.delete(accounts.host.did);
    try {
      const denied = await member.get(share);
      assert.equal(denied.status(), 404);
      assert.doesNotMatch(await denied.text(), /Second Club|club-audience|share-message-help|Welcome to the second fixture discussion/);
      assert.doesNotMatch(await member.page('/my-clubs'), /Second Club|Club page · Invited members only/);
    } finally {
      second.roster.add(accounts.host.did);
    }
  });

  await t.test('only a verified member receives provider guidance, without private details', async t => {
    t.mock.method(second, 'read', async () => ({ state: 'unsupported' }));
    const page = await member.page(invite);
    assert.match(page, /Ask your account provider/);
    assert.ok(page.includes(`href="/account?${new URLSearchParams({ next: invite })}" data-club-sign-in`));
    assert.doesNotMatch(page, /Second Club|Welcome to the second fixture discussion|Allow club access/);
    assert.equal((await stranger.get(invite)).status(), 404);
  });

  await t.test('a private discussion stays unavailable when the provider revokes access during the read', async t => {
    t.mock.method(second, 'read', async (viewer, topic) => {
      const access = await readSpace(viewer, topic);
      if (topic && access.state === 'ready') second.revokedAtProvider.add(viewer);
      return access;
    });
    t.after(() => second.revokedAtProvider.delete(accounts.host.did));

    const response = await member.get(invite);
    const absent = await member.get(unknown + episode);
    assert.equal(response.status(), 404);
    assert.equal(response.headers()['cache-control'], 'private, no-store');
    assert.equal((await response.text()).replaceAll(encodeURIComponent(second.path), encodeURIComponent(unknown)), await absent.text());
  });

  await t.test('a missing public profile leaves a verified Post readable with its author DID and no avatar', async t => {
    const author = 'did:plc:' + 'z'.repeat(24);
    t.mock.method(second, 'read', async (viewer, topic) => {
      const access = await readSpace(viewer, topic);
      return topic ? { ...access, posts: [{ ...second.post, author }] } : access;
    });
    const page = await member.page(invite);
    assert.match(page, /Welcome to the second fixture discussion/);
    assert.ok(page.includes(author));
    assert.doesNotMatch(page, /data-club-avatar/);
  });

  await t.test('a verified host can read the discussion when profile editing is unavailable', async t => {
    const profiles = second.canReadClubProfiles;
    t.after(() => { second.canReadClubProfiles = profiles; });
    second.canReadClubProfiles = undefined;
    const page = await owner.page(invite);
    assert.match(page, /Welcome to the second fixture discussion/);
    assert.doesNotMatch(page, /href="[^"]*\/profile"/);
  });

  await t.test('a grant lost during a private calendar read withholds the result', async t => {
    t.mock.method(second, 'read', async function (viewer) {
      const result = await readSpace(viewer);
      t.mock.method(this.oauth, 'clubGrant', async () => undefined);
      return result;
    });
    const response = await member.get(second.path + '/releases.ics');
    assert.equal(response.status(), 404);
    assert.doesNotMatch(await response.text(), /BEGIN:VCALENDAR|Second Club/);
  });

  assert.equal((await member.get(second.path + '/events.json')).status(), 200);
  second.revokedAtProvider.add(accounts.host.did);
  assert.equal((await member.get(second.path + '/events.json')).status(), 404);
  assert.equal((await member.get(second.path + '/releases.ics')).status(), 404);
  assert.equal((await member.get(second.path + '/profile')).status(), 404);
  assert.equal((await member.get(second.path + '/people/' + accounts.secondHost.did)).status(), 404);
  second.revokedAtProvider.delete(accounts.host.did);
  await owner.page(second.path + '/manage');
  await owner.location(await owner.post(second.path + '/member', { member: accounts.host.handle, action: 'revoke' }));
  await verifyUnavailable(member);

  const oldState = `private-club-oauth:${oauthPath}-state`;
  const oldSession = `private-club-oauth:${oauthPath}-session`;
  store.set(oldState, 'fixture', { value: 'pending' });
  store.set(oldSession, 'fixture', { value: 'granted' });
  const privateEdit = await owner.page(second.path + '/appearance');
  const privateRevision = /name="visibilityRevision" value="([^"]*)"/.exec(privateEdit)[1];
  const visibilityEdit = { visibility: 'unlisted', visibilityRevision: privateRevision };
  second.revokedAtProvider.add(accounts.secondHost.did);
  assert.equal((await owner.post(second.path + '/visibility', visibilityEdit)).status(), 403);
  assert.doesNotMatch(await owner.page(second.path), /Second Club/);
  const renewal = await owner.page(second.path + '/manage?' + new URLSearchParams({ next: exact }));
  const returnTo = /name="next" value="([^"]*)"/.exec(renewal)?.[1];
  assert.equal(returnTo, exact);
  assert.equal(await owner.approve(second.path + '/manage', { next: returnTo }), exact);
  await verifyUnavailable(stranger);
  second.revokedAtProvider.delete(accounts.secondHost.did);
  await owner.location(await owner.post(second.path + '/visibility', visibilityEdit));
  assert.equal(store.get(oldState, 'fixture'), undefined);
  assert.equal(store.get(oldSession, 'fixture'), undefined);
  assert.equal((await stranger.get(oauthPath + '/oauth-client-metadata.json')).status(), 404);
  assert.equal((await pendingMember.get(oldCallback)).status(), 400);
  assert.match(await stranger.page(second.path), /Second Club/);
  assert.doesNotMatch(await owner.page('/my-clubs'), /Club page · Invited members only/);
  assert.match(await owner.page('/my-clubs'), /Club page · Anyone with the link/);
  const signedOutShare = await stranger.page(invite + '&message=' + clubPostKey(second.post.uri) + '&share=1');
  assert.match(signedOutShare, /Club page · Anyone with the link/);
  assert.doesNotMatch(signedOutShare, /share-message-help|Welcome to the second fixture discussion/);
});

test('a host can sign up before any tester or host is configured but cannot create a club', async t => {
  const { origin, membershipWrites } = await startTvClubFixture(t, { clubProviderSignup: true });
  const host = await session(t, origin);
  assert.match(await host.page('/'), /href="\/clubs\/start">Start a Neuromancer club/);
  const next = '/clubs/start';
  const account = await host.location(await host.get(next));
  assert.match(await host.page(account), /Create an Atmosphere account/);
  assert.equal(await host.approve('/account/signup', { next }), next);
  const denied = await host.get(next);
  assert.equal(denied.status(), 403);
  assert.match(await denied.text(), /Send your handle or DID privately/);
  assert.deepEqual(membershipWrites, []);
});

test('the first additional host can sign up before enrollment without reaching the tester’s setup', async t => {
  const { origin, accounts, membershipWrites } = await startTvClubFixture(t, { singleRehearsal: true });
  const host = await session(t, origin);
  const next = '/clubs/start';
  const account = await host.location(await host.get(next));
  assert.equal(account, '/account?next=%2Fclubs%2Fstart');
  assert.match(await host.page(account), /Create an Atmosphere account/);
  assert.equal(await host.approve('/account/signup', { next }), next);
  const enrollment = await host.get(next);
  assert.equal(enrollment.status(), 403);
  assert.match(await enrollment.text(), /Send your handle or DID privately/);
  assert.deepEqual(membershipWrites, []);
  const owner = await session(t, origin);
  await owner.signIn(accounts.secondHost);
  assert.equal(await owner.location(await owner.get(next)), rehearsalClub(accounts.secondHost).path + '/setup');
});

test('the single-host start link keeps a private destination behind site sign-in', async t => {
  const { origin, store, accounts } = await startTvClubFixture(t, { singleRehearsal: true });
  const guest = await session(t, origin);
  const club = rehearsalClub(accounts.secondHost);
  store.set('hosted-club', club.path, { ...club, status: 'ready', title: 'Private fixture club' });
  assert.equal(createClubVisibility(store).set(club.path, 'private', '', () => true), 'saved');
  const signedOut = await guest.get('/clubs/start');
  assert.equal(await guest.location(signedOut), '/account?next=%2Fclubs%2Fstart');
  await guest.signIn(accounts.sam);
  const denied = await guest.get('/clubs/start');
  assert.equal(denied.status(), 403);
  assert.doesNotMatch(await denied.text(), new RegExp(club.path));
  const owner = await session(t, origin);
  await owner.signIn(accounts.secondHost);
  assert.equal(await owner.location(await owner.get('/clubs/start')), club.path);
});

test('an event feed rechecks club visibility after reading the public episode catalog', async t => {
  const episodeCatalog = { current: async () => {
    assert.equal(createClubVisibility(store).set(second.path, 'private', '', () => true), 'saved');
    return null;
  } };
  const { origin, store, second } = await startTvClubFixture(t, { catalogDid: did, episodeCatalog });
  const guest = await session(t, origin);
  const feed = await guest.get(second.path + '/events.json');
  assert.equal(feed.status(), 404);
  assert.doesNotMatch(await feed.text(), /episodePage|Second Club/);
});

test('My clubs omits a club whose visibility changed during grant verification', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: true });
  const visibility = createClubVisibility(store);
  const authority = 'did:plc:' + 'b'.repeat(24);
  const club = clubForSpace(authority, 'fixture');
  store.set('hosted-club', club.path, { ...club, status: 'ready', title: 'Fixture club' });
  const space = { uri: club.spaceUri, oauth: { async clubGrant() { return 'member'; } }, async read() {
    assert.equal(visibility.set(club.path, 'private', '', () => true), 'saved');
    return { state: 'ready' };
  } };
  const dashboard = createMyClubs({ store, publication, hostedClubSpace: async () => space,
    visibilityFor: path => visibility.read(path).revision });
  dashboard.recordVisit(did, club.path, Date.now());
  const result = await dashboard.forAccount(did, () => true);
  assert.deepEqual(result.memberClubs, []);
  assert.equal(result.lastClub, undefined);
});

test('provider-hosted signup returns to the exact reply and still requires a host invitation', async t => {
  const { origin, pilot, second, accounts, authorizations, membershipWrites } = await startTvClubFixture(t);
  const alex = await session(t, origin);
  const ren = await session(t, origin);
  const reply = { ...pilot.post, uri: pilot.post.uri + '-reply', root: pilot.post.uri, parent: pilot.post.uri,
    subject: undefined, text: 'This reply stays inside the pilot Space.' };
  const read = pilot.read;
  pilot.read = async (...args) => {
    const access = await read(...args);
    if (access.posts) access.posts.push(reply);
    return access;
  };
  const thread = clubPostKey(pilot.post.uri);
  const message = clubPostKey(reply.uri);
  const next = `${pilot.path}/episodes/1?sort=oldest&thread=${thread}&page=2&message=${message}#message-${message}`;
  const signedOut = await alex.page(next);
  assert.match(signedOut, /action="\/account\/signup"/);
  assert.match(signedOut, /Create an Atmosphere account/);
  const submitted = /name="next" value="([^"]+)"/.exec(signedOut)[1].replaceAll('&amp;', '&');
  assert.equal(submitted, next);
  const provider = await alex.location(await alex.post('/account/signup', { next: submitted }));
  const callback = await alex.providerCallback(provider);
  assert.equal(await alex.location(await alex.get(callback)), next);
  assert.equal((await alex.get(callback)).status(), 400);
  assert.deepEqual(authorizations, [{ scope: 'atproto', issuer: 'https://bsky.social', did: accounts.morgan.did }]);

  const newAccount = await alex.page(next);
  assert.match(newAccount, /@morgan\.example/);
  assert.match(newAccount, /Copy handle/);
  assert.match(newAccount, /If the host hasn’t invited this account/);
  assert.doesNotMatch(newAccount, /Welcome to the neuromancer fixture discussion/);
  const continuation = /name="inviteReturn" value="([^"]+)"/.exec(newAccount)[1].replaceAll('&amp;', '&');
  assert.equal(continuation, next);
  assert.deepEqual(membershipWrites, []);

  await ren.signIn(accounts.host, pilot.path);
  await ren.page(pilot.path + '/manage');
  assert.match(await ren.approve(pilot.path + '/manage'), /\/manage$/);
  await ren.page(pilot.path + '/manage');
  assert.match(await ren.location(await ren.post(pilot.path + '/member', { member: accounts.morgan.handle, action: 'invite' })), /notice=invited$/);
  assert.equal(await alex.approve(pilot.path + '/login', { topic: 'episode-1', thread, message, sort: 'oldest', page: '2', inviteReturn: continuation }), next);
  const accepted = await alex.page(next);
  assert.match(accepted, /Club access confirmed/);
  assert.match(accepted, /This reply stays inside the pilot Space\./);
  assert.doesNotMatch(await alex.page(second.path), /@morgan\.example|Welcome to the second fixture discussion/);
  assert.deepEqual(membershipWrites, [{ path: pilot.path, did: accounts.morgan.did, action: 'invite' }]);
  await ren.page(pilot.path + '/manage');
  assert.match(await ren.location(await ren.post(pilot.path + '/member', { member: accounts.morgan.handle, action: 'revoke' })), /notice=revoked$/);
  const denied = await alex.page(next);
  assert.match(denied, /Invitation required/);
  assert.match(denied, /@morgan\.example/);
  assert.doesNotMatch(denied, /This reply stays inside the pilot Space\./);
});

test('signup uses browser-bound state, the configured issuer and a safe return', async t => {
  const { origin, pilot, accounts, authorizations } = await startTvClubFixture(t);
  const linked = await session(t, origin);
  const other = await session(t, origin);
  const next = pilot.path + '/kickoff#club-access';
  const account = '/account?' + new URLSearchParams({ next });
  assert.match(await linked.page(account), /Create an Atmosphere account/);
  const invalid = await linked.post('/account/signup', { next: 'https://other.example/' });
  assert.equal(invalid.status(), 400);
  assert.deepEqual(authorizations, []);
  const provider = await linked.location(await linked.post('/account/signup', { next }));
  const callback = new URL(await linked.providerCallback(provider), origin);
  assert.equal((await other.get(callback.pathname + callback.search)).status(), 400);
  const wrongState = new URL(callback);
  wrongState.searchParams.set('state', 'expired-fixture-state');
  wrongState.searchParams.set('next', '/');
  const expired = await linked.get(wrongState.pathname + wrongState.search);
  assert.equal(expired.status(), 400);
  assert.ok((await expired.text()).includes(`href="${account}"`));
  const originalIssuer = callback.searchParams.get('iss');
  callback.searchParams.delete('iss');
  assert.equal((await linked.get(callback.pathname + callback.search)).status(), 400);
  callback.searchParams.set('iss', 'https://other.example');
  assert.equal((await linked.get(callback.pathname + callback.search)).status(), 400);
  callback.searchParams.set('iss', originalIssuer);
  callback.searchParams.set('error', 'access_denied');
  const retry = await linked.location(await linked.get(callback.pathname + callback.search));
  assert.equal(new URL(retry, origin).searchParams.get('next'), next);
  assert.match(await linked.page(retry), /Create an Atmosphere account/);
  callback.searchParams.delete('error');
  assert.equal((await linked.get(callback.pathname + callback.search)).status(), 400);
  await linked.signIn(accounts.sam, next);
  const handoff = await linked.page(next);
  assert.match(handoff, /Copy handle/);
  assert.match(handoff, /Allow club access/);
  assert.equal(await linked.approve(pilot.path + '/login', { topic: 'kickoff', inviteReturn: next }), next);
});

test('signup canonicalizes the old pilot path and keeps the exact continuation after declining club consent', async t => {
  const { origin, pilot } = await startTvClubFixture(t);
  const browser = await session(t, origin);
  const query = `?message=${'a'.repeat(32)}&thread=${'b'.repeat(32)}&sort=oldest#club-access`;
  const previous = '/clubs/neuromancer/episodes/1' + query;
  const next = pilot.path + '/episodes/1' + query;
  await browser.page('/account?' + new URLSearchParams({ next: previous }));
  assert.equal(await browser.approve('/account/signup', { next: previous }), next);
  const newAccount = await browser.page(next);
  assert.match(newAccount, /Copy handle/);
  assert.match(newAccount, /name="inviteReturn"/);
  const fields = { topic: 'episode-1', message: 'a'.repeat(32), thread: 'b'.repeat(32), sort: 'oldest', inviteReturn: next };
  const provider = await browser.location(await browser.post(pilot.path + '/login', fields));
  const callback = new URL(await browser.providerCallback(provider), origin);
  callback.searchParams.set('error', 'access_denied');
  const declined = await browser.get(callback.pathname + callback.search);
  assert.equal(declined.status(), 400);
  const escaped = next.replaceAll('&', '&amp;');
  assert.ok((await declined.text()).includes(`href="${escaped}"`));
  const reopened = await browser.page(next);
  assert.ok(reopened.includes(`name="inviteReturn" value="${escaped}"`));
  assert.equal(await browser.approve(pilot.path + '/login', fields), next);
});

test('sign-in after signup expiry keeps the same invitation handoff and exact Space consent return', async t => {
  const { origin, pilot, second, accounts } = await startTvClubFixture(t);
  const next = pilot.path + '/kickoff?source=invite#club-access';
  const start = '/account?' + new URLSearchParams({ next });
  const browser = await session(t, origin);
  await browser.page(start);
  await browser.location(await browser.post('/account/signup', { next }));
  const expired = await browser.get('/account/oauth/callback?' + new URLSearchParams({
    state: 'expired-fixture-state', iss: 'https://bsky.social', next: second.path,
  }));
  assert.equal(expired.status(), 400);
  assert.ok((await expired.text()).includes(`href="${start}"`));
  await browser.signIn(accounts.morgan, next);
  const reopened = await browser.page(next);
  assert.match(reopened, /value="@morgan\.example"/);
  assert.ok(reopened.includes(`name="inviteReturn" value="${next}"`));
  assert.equal(await browser.approve(pilot.path + '/login', { topic: 'kickoff', inviteReturn: next }), next);
  assert.match(await browser.page(next), /Invitation required/);

  const other = await session(t, origin);
  await other.page(start);
  await other.location(await other.post('/account/signup', { next }));
  const changed = pilot.path + '/teaser';
  await other.signIn(accounts.morgan, changed);
  assert.doesNotMatch(await other.page(changed), /Copy handle|name="inviteReturn"/);
});

test('an unavailable signup provider leaves the exact invitation available for sign-in', async t => {
  const { origin, pilot, authorizations } = await startTvClubFixture(t, { registrationAvailable: false });
  const browser = await session(t, origin);
  const next = pilot.path + '/kickoff';
  await browser.page(next);
  const failed = await browser.post('/account/signup', { next });
  assert.equal(failed.status(), 400);
  const html = await failed.text();
  assert.match(html, /could not start account signup/);
  assert.ok(html.includes(`href="/account?next=${encodeURIComponent(next)}"`));
  assert.deepEqual(authorizations, []);
});

test('signup leaves an account without Spaces signed in and offers its DID if handle lookup is delayed', async t => {
  const { origin, pilot, accounts, authorizations, membershipWrites } = await startTvClubFixture(t, {
    signupSpacesAvailable: false,
  });
  const browser = await session(t, origin);
  const next = pilot.path + '/kickoff#club-access';
  await browser.page('/account?' + new URLSearchParams({ next }));
  assert.equal(await browser.approve('/account/signup', { next }), next);
  delete accounts.morgan.handle;
  const current = await browser.page(next);
  assert.match(current, /Your Atmosphere DID/);
  assert.ok(current.includes(`value="${accounts.morgan.did}"`));
  assert.match(current, /Copy DID/);
  assert.doesNotMatch(current, /@morgan\.example/);
  assert.match(current, /Spaces access isn’t ready or supported/);
  const failure = await browser.post(pilot.path + '/login', { topic: 'kickoff', inviteReturn: next });
  assert.equal(failure.status(), 400);
  const retry = await failure.text();
  assert.ok(retry.includes(`href="${next}"`));
  assert.doesNotMatch(retry, /Welcome to the neuromancer fixture discussion/);
  assert.deepEqual(authorizations, [{ scope: 'atproto', issuer: 'https://bsky.social', did: accounts.morgan.did }]);
  assert.deepEqual(membershipWrites, []);
});

test('private, unknown and unpublished links offer the same signup, cancellation and account recovery', async t => {
  const { origin, store, second, pendingClubPath, authorizations, accounts, membershipWrites } =
    await startTvClubFixture(t, { clubHostWaitlist: true });
  assert.equal(createClubVisibility(store).set(second.path, 'private', '', () => true), 'saved');
  const thread = clubPostKey(second.post.uri);
  const message = clubPostKey(second.post.uri + '-reply');
  let expected;
  for (const path of [second.path, '/clubs/c-' + 'd'.repeat(32), pendingClubPath]) {
    const browser = await session(t, origin);
    const next = `${path}/episodes/1?sort=oldest&thread=${thread}&page=2&message=${message}#message-${message}`;
    const escaped = next.replaceAll('&', '&amp;');
    const account = '/account?' + new URLSearchParams({ next });
    const response = await browser.get(next);
    assert.equal(response.status(), 404);
    assert.equal(response.headers()['cache-control'], 'private, no-store');
    assert.equal(response.headers()['referrer-policy'], 'same-origin');
    const entry = await browser.page(next, 404);
    assert.ok(entry.includes(`href="${account}" data-club-sign-in`));
    assert.match(entry, /action="\/account\/signup" data-club-signup/);
    assert.ok(entry.includes(`name="next" value="${escaped}"`));
    const callback = await browser.providerCallback(await browser.location(await browser.post('/account/signup', { next })));
    const canceled = await browser.location(await browser.get(callback + '&error=access_denied'));
    assert.equal(canceled, account + '&declined=signup');
    assert.equal((await browser.get(callback)).status(), 400);
    const retry = await browser.page(canceled);
    assert.match(retry, /Account signup was canceled/);
    assert.match(retry, /Create an Atmosphere account/);
    const start = await browser.page(account);
    assert.match(start, /Create an Atmosphere account/);
    assert.equal(await browser.approve('/account/signup', { next }), next);
    const recovery = await browser.page(next, 404);
    assert.match(recovery, /Copy DID/);
    assert.ok(recovery.includes(`value="${accounts.morgan.did}"`));
    assert.doesNotMatch(recovery, /@morgan\.example/);
    assert.ok(recovery.includes(`href="${account}" data-club-sign-in`));
    const pages = [entry, retry, start, recovery].map(html => html.replaceAll(encodeURIComponent(path), 'CLUB')
      .replaceAll(path, 'CLUB').replaceAll(/name="_csrf" value="[^"]+"/g, 'CSRF'));
    for (const html of pages) {
      assert.doesNotMatch(html, /Second Club|Pending Club|secondhost|Welcome to the second fixture|Allow club access|data-skin|cover\.jpg|host-waitlist/);
      assert.ok(!html.includes(second.authority));
    }
    expected ??= pages;
    assert.deepEqual(pages, expected);
  }
  assert.deepEqual(authorizations, Array(6).fill({ scope: 'atproto', issuer: 'https://bsky.social', did: accounts.morgan.did }));
  assert.deepEqual(membershipWrites, []);
});

test('private signup needs a separate invitation and Space consent before opening the selected reply', async t => {
  const { origin, store, second, accounts, membershipWrites } = await startTvClubFixture(t);
  assert.equal(createClubVisibility(store).set(second.path, 'private', '', () => true), 'saved');
  const { reply } = second;
  second.episodeReplies.push(reply);
  const thread = clubPostKey(second.post.uri);
  const message = clubPostKey(reply.uri);
  const next = `${second.path}/episodes/1?thread=${thread}&message=${message}#message-${message}`;
  const guest = await session(t, origin);
  const owner = await session(t, origin);
  const wrong = await session(t, origin);
  delete accounts.morgan.handle;
  await guest.page(next, 404);
  assert.equal(await guest.approve('/account/signup', { next }), next);
  const waiting = await guest.page(next, 404);
  assert.match(waiting, /Copy DID/);
  assert.ok(waiting.includes(`value="${accounts.morgan.did}"`));
  assert.doesNotMatch(waiting, /Second Club|A private reply|Allow club access/);
  assert.equal((await guest.post(second.path + '/login', { topic: 'episode-1', inviteReturn: next })).status(), 404);
  assert.deepEqual(membershipWrites, []);
  await owner.signIn(accounts.secondHost, second.path);
  await owner.page(second.path + '/manage');
  await owner.approve(second.path + '/manage');
  async function change(action) {
    await owner.page(second.path + '/manage');
    return owner.location(await owner.post(second.path + '/member', { member: accounts.morgan.did, action }));
  }
  assert.match(await change('invite'), /notice=invited$/);
  await wrong.signIn(accounts.sam, next);
  assert.doesNotMatch(await wrong.page(next, 404), /Second Club|A private reply|Allow club access/);
  const consent = await guest.page(next);
  assert.match(consent, /Allow club access/);
  assert.doesNotMatch(consent, /Second Club|A private reply/);
  const inviteReturn = /name="inviteReturn" value="([^"]+)"/.exec(consent)[1].replaceAll('&amp;', '&');
  assert.equal(inviteReturn, next);
  assert.equal(await guest.approve(second.path + '/login', { topic: 'episode-1', inviteReturn }), next);
  assert.match(await guest.page(next), /A private reply/);
  assert.match(await change('revoke'), /notice=revoked$/);
  assert.equal(await guest.page(next, 404), waiting);
});

test('retry reloads a private reply, its off-page parent identity and current access', async t => {
  const { origin, store, second, accounts } = await startTvClubFixture(t);
  assert.equal(createClubVisibility(store).set(second.path, 'private', '', () => true), 'saved');
  accounts.kai.displayName = 'Rae';
  const { post, episodeReplies } = second;
  for (let i = 1; i <= 15; i++) {
    episodeReplies.push({ ...second.reply, uri: post.uri + '-' + i, text: 'Reply ' + i,
      author: i === 15 ? accounts.kai.did : accounts.inez.did,
      createdAt: new Date(Date.parse(post.createdAt) + i * 1000).toISOString() });
  }
  const parent = episodeReplies.pop();
  const reply = { ...second.reply, parent: parent.uri, author: accounts.sam.did, text: 'Reply 16',
    createdAt: new Date(Date.parse(post.createdAt) + 16000).toISOString() };
  const thread = clubPostKey(post.uri);
  const message = clubPostKey(reply.uri);
  const next = `${second.path}/episodes/1?thread=${thread}&message=${message}#message-${message}`;
  const member = await session(t, origin);
  await member.signIn(accounts.host, next);
  assert.doesNotMatch(await member.page(next), /linked reply|Reply 14/);
  await member.approve(second.path + '/login', { topic: 'episode-1', inviteReturn: next });
  const missing = await member.page(next);
  assert.match(missing, /We couldn’t load the linked reply/);
  assert.match(missing, /Reply 14/);
  const retry = /href="([^"]+)">Retry<\/a>/.exec(missing)[1].replaceAll('&amp;', '&');
  assert.match(await member.page(retry), /We couldn’t load the linked reply/);
  episodeReplies.push(parent, reply);
  const recovered = await member.page(retry);
  assert.match(recovered, /Page 2 of 2/);
  assert.match(recovered, /Sam Nash/);
  assert.match(recovered, /Reply 16/);
  assert.doesNotMatch(recovered, /linked reply|Reply 15/);
  const parentKey = clubPostKey(parent.uri);
  assert.ok(recovered.includes(`In reply to <a href="${second.path}/episodes/1?thread=${thread}&amp;message=${parentKey}#message-${parentKey}">Rae</a>`));
  second.roster.delete(accounts.host.did);
  assert.doesNotMatch(await member.page(retry, 404), /linked reply|Reply 16|Second Club/);
});

test('signup rejects unrelated routes, invalid forms and disabled registration', async t => {
  const { origin, pendingClubPath, authorizations } = await startTvClubFixture(t);
  const browser = await session(t, origin);
  const stale = await session(t, origin);
  assert.equal((await stale.post('/account/signup', { next: pendingClubPath })).status(), 403);
  const topic = pendingClubPath + '/kickoff';
  const key = 'a'.repeat(32);
  for (const next of [pendingClubPath + '/setup', pendingClubPath + '/manage', pendingClubPath + '/episodes/999',
    topic + '?message=' + key, topic + '?thread=' + key + '&message=invalid', topic + '?thread=' + key + '&thread=' + key,
    pendingClubPath + '/calendar', '/clubs/c-abcd', '/my-clubs', '//other.example' + pendingClubPath]) {
    assert.doesNotMatch(await browser.page('/account?' + new URLSearchParams({ next })), /Create an Atmosphere account/);
    assert.equal((await browser.post('/account/signup', { next })).status(), 400);
  }
  assert.deepEqual(authorizations, []);

  const disabled = await startTvClubFixture(t, { clubProviderSignup: false });
  const other = await session(t, disabled.origin);
  assert.equal(createClubVisibility(disabled.store).set(disabled.second.path, 'private', '', () => true), 'saved');
  assert.doesNotMatch(await other.page(disabled.second.path, 404), /Create an Atmosphere account/);
  const next = disabled.pilot.path + '/kickoff';
  assert.doesNotMatch(await other.page(next), /Create an Atmosphere account/);
  assert.doesNotMatch(await other.page('/account?' + new URLSearchParams({ next })), /Create an Atmosphere account/);
  assert.equal((await other.post('/account/signup', { next })).status(), 404);
  await other.signIn(disabled.accounts.sam, next);
  assert.match(await other.page(next), /Allow club access/);
});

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
  assert.doesNotMatch(html, /\/tvclub\/v1\/icon-/);
  assert.match(renderMyClubs({ ...dashboard, accountLink: '/account', installable: true }), /\/tvclub\/v1\/icon-192.png/);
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

  const rosterCheck = pauseMemberCheck();
  const inFlightRoster = browser.get('/my-clubs');
  await rosterCheck.checked;
  second.roster.delete(accounts.host.did);
  rosterCheck.resume();
  assert.doesNotMatch(await (await inFlightRoster).text(), /Second Club/);
  second.roster.add(accounts.host.did);

  for (const state of ['unavailable', 'unsupported']) {
    second.read = async () => ({ state });
    const unavailable = await browser.page('/my-clubs');
    assert.doesNotMatch(unavailable, /Second Club/);
    assert.ok(unavailable.includes(`href="${pilot.path}/manage"`));
    assert.match(unavailable, /Some clubs could not be checked/);
    assert.doesNotMatch(unavailable, /open the invitation link/);
  }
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

test('host setup distinguishes missing Spaces support from a transient provider failure', async t => {
  const { origin, accounts, rehearsalSpaces } = await startTvClubFixture(t, { rehearseHosts: true });
  const host = await session(t, origin);
  await host.signIn(accounts.kai);
  const setup = await host.location(await host.get('/clubs/start'));
  const path = setup.slice(0, -'/setup'.length);
  await host.page(setup);
  await host.approve(path + '/login');
  await host.page(setup);
  const space = rehearsalSpaces.get(path);
  const create = space.create;
  const submit = () => host.post(setup, { title: 'Fixture club', visibility: 'unlisted' });
  space.create = async () => { throw new XrpcResponseError('com.atproto.space.getSpace', new Response(null, { status: 501 }),
    { encoding: 'application/json', body: { error: 'MethodNotImplemented' } }); };
  const unsupported = await submit();
  assert.equal(unsupported.status(), 422);
  const html = await unsupported.text();
  assert.match(html, /Spaces support/);
  assert.doesNotMatch(html, /Try again|Create club/);
  assert.equal((await host.get(path)).status(), 404);
  space.create = async () => { throw new Error('Temporary failure'); };
  assert.equal((await submit()).status(), 503);
  space.create = create;
  assert.equal(await host.location(await submit()), path);
});

test('two enrolled hosts publish clubs with the same name and independently authorize their discussions', async t => {
  const catalogDid = 'did:plc:' + 'z'.repeat(24);
  const records = buildBackfillRecords('neuromancer', { catalogDid, publicOrigin: 'https://media.example' })
    .map(({ collection, rkey, record }) => ({ kind: collection.split('.').at(-1), uri: `at://${catalogDid}/${collection}/${rkey}`, value: record }));
  const episodeCatalog = { current: async () => ({ did: catalogDid, records }) };
  const { origin, accounts, rehearsalSpaces } = await startTvClubFixture(t, { rehearseHosts: true, catalogDid, episodeCatalog });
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
    assert.equal(await browser.location(await browser.post(setup, { title: name, visibility: 'unlisted' })), path);
    assert.equal(await browser.location(await browser.post(setup, { title: name, visibility: 'unlisted' })), path);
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
    const episodeUri = `at://${catalogDid}/com.verylittlegravitas.media.episode/neuromancer-slot-${index + 1}`;
    assert.equal(event.episodeUri, episodeUri);
    for (const [browser, { path }] of [[kai, a], [rowan, b]]) {
      const topic = await browser.page(`${path}/episodes/${index + 1}`);
      assert.ok(topic.includes(`href="${episodePage}" data-episode-uri="${episodeUri}"`));
    }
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
  const introduction = await guest.location(await guest.post(b.path + '/post', {
    topic: 'kickoff', text: 'Hello from Sam', subject: 'First time here',
  }));
  const introThread = new URL(introduction, origin).searchParams.get('thread');
  assert.ok(introThread);
  const introPage = await rowan.page(introduction);
  const introRoot = /name="root" value="([^"]+)"/.exec(introPage)[1];
  const welcome = await rowan.location(await rowan.post(b.path + '/post', {
    topic: 'kickoff', root: introRoot, parent: introRoot, text: 'Welcome to our club, Sam',
  }));
  const welcomeKey = new URL(welcome, origin).searchParams.get('message');
  assert.ok(welcomeKey && welcomeKey !== introThread);
  const direct = `${b.path}/kickoff?thread=${introThread}&message=${welcomeKey}&sort=oldest#message-${welcomeKey}`;
  const returning = await session(t, origin);
  assert.doesNotMatch(await returning.page(direct), /Hello from Sam|Welcome to our club/);
  assert.equal(await returning.approve(b.path + '/login', {
    handle: accounts.sam.handle, topic: 'kickoff', thread: introThread, message: welcomeKey, sort: 'oldest',
  }), direct);
  const reopened = await returning.page(direct);
  assert.match(reopened, /Welcome to our club, Sam/);
  assert.match(reopened, new RegExp(`id="message-${welcomeKey}" class="[^"]*club-thread-post--target`));
  assert.doesNotMatch(await kai.page(direct.replace(b.path, a.path)), /Hello from Sam|Welcome to our club/);
  await rowan.page(b.path + '/manage');
  assert.match(await rowan.location(await rowan.post(b.path + '/member',
    { member: accounts.sam.handle, action: 'revoke' })), /notice=revoked$/);
  const revoked = await guest.page(reply);
  assert.match(revoked, /Invitation required/i);
  assert.doesNotMatch(revoked, /Sam replies|Rowan private thread/);
  assert.doesNotMatch(await returning.page(direct), /Hello from Sam|Welcome to our club/);

  const keys = new Set();
  for (let i = 0; i < 32; i++) {
    const uri = await b.space.post(accounts.rowan.did, 'kickoff', 'Fixture message', {});
    const key = uri.split('/').at(-1);
    assert.ok(isStringFormat(key, 'tid'));
    keys.add(key);
  }
  assert.equal(keys.size, 32);
});

test('My clubs omits a fast club whose local grant expires while another Space confirms access', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const authority = 'did:plc:' + 'b'.repeat(24);
  const second = clubForSpace(authority, 'fixture');
  store.set('hosted-club', second.path, { ...second, status: 'ready', title: 'Private title' });
  const publication = createClubPublication({ store, hosting: true });
  let grant = 'member';
  let checks = 0;
  const pilotSpace = { authority, oauth: { clubGrant: async () => 'member' }, async read() {
    if (++checks === 2) {
      await new Promise(resolve => setImmediate(resolve));
      grant = undefined;
    }
    return { state: 'ready' };
  } };
  const privateSpace = { uri: second.spaceUri, oauth: { clubGrant: async () => grant }, read: async () => ({ state: 'ready' }) };
  const clubs = createMyClubs({ store, publication, pilotSpace, hostedClubSpace: () => privateSpace });
  clubs.recordVisit(did, pilotClubPath, Date.now() - 1_000);
  clubs.recordVisit(did, second.path, Date.now());
  const dashboard = await clubs.forAccount(did, () => true);
  assert.deepEqual(dashboard.memberClubs.map(club => club.path), [pilotClubPath]);
  assert.equal(dashboard.lastClub.path, pilotClubPath);
});

for (const source of ['host', 'member']) {
  test(`departure by ${source} hides prior contributions and allows only private recovery`, async t => {
    let valid;
    let decline = true;
    const requests = [], reports = [];
    const clubCleanup = {
      async authorize(scope) {
        requests.push(scope);
        if (!decline) return valid = 'synthetic-grant-' + requests.length;
      },
      valid(scope, value) { return Boolean(valid && valid === value && JSON.stringify(scope) === JSON.stringify(requests.at(-1))); },
      async report(value) { reports.push(value); return true; },
    };
    const { origin, second, accounts, store, membershipWrites } = await startTvClubFixture(t, { clubCleanup });
    const member = await session(t, origin);
    const owner = await session(t, origin);
    const { path, uri } = second;
    const episode = path + '/episodes/1';
    const actor = accounts.host.did;
    const authorKey = JSON.stringify([uri, actor]);
    const collection = 'com.verylittlegravitas.media.clubpost';
    const parent = uri + '/' + actor + '/' + collection + '/welcome';
    const reply = { ...second.reply, root: parent, parent, text: 'A surviving reply.' };
    Object.assign(second.post, { uri: parent, author: actor, subject: 'Private heading', text: 'Gone on departure.' });
    second.episodeReplies.push(reply);
    second.introduction.author = actor;
    store.set('club-member-profile', authorKey, { displayName: 'Secret nickname' });
    const key = clubPostKey(parent);
    const thread = episode + '?thread=' + key;
    const review = page => /name="review" value="([^"]+)"/.exec(page)[1];
    await member.signIn(accounts.host, thread);
    await member.page(thread);
    await member.approve(path + '/login', { topic: 'episode-1' });
    const policy = await member.page(thread);
    assert.match(policy, /Review departure terms/);
    assert.doesNotMatch(policy, /Private heading|Gone on departure/);
    const accept = { action: 'accept', member: actor, review: review(policy), inviteReturn: thread };
    assert.equal((await member.post(path + '/participation', accept)).status(), 400);
    assert.equal((await member.post(path + '/post', { topic: 'kickoff', text: 'Closed' })).status(), 403);
    assert.equal((await member.post(path + '/participation', { ...accept, accept: 'yes' })).status(), 403);
    assert.deepEqual(requests[0], { space: uri, author: actor, collection, actions: ['read_self', 'delete'] });
    assert.ok(store.get('club-member-profile', authorKey));
    decline = false;
    const destination = source === 'host' ? path + '?sort=oldest#watch-schedule' : thread;
    assert.equal(await member.location(await member.post(path + '/participation',
      { ...accept, accept: 'yes', inviteReturn: destination })), destination);
    const earlierLeave = /Leave without granting cleanup permission[\s\S]*?name="review" value="([^"]+)"/.exec(policy)[1];
    assert.equal(store.get('club-departure-generation', uri), 0);
    assert.equal((await member.post(path + '/participation',
      { action: 'leave', confirm: 'yes', member: actor, review: earlierLeave })).status(), 409);
    const page = await member.page(thread);
    assert.equal(store.get('club-recent-visit', actor)?.path, path);
    assert.match(page, /Gone on departure/);
    assert.ok(store.get('club-thread-link', uri + '/episode-1/' + key));
    const leave = { action: 'leave', confirm: 'yes', member: actor, review: review(page) };
    assert.equal((await member.post(path + '/participation', { ...leave, review: accept.review })).status(), 409);
    await owner.signIn(accounts.secondHost, path);
    await owner.page(path + '/manage');
    await owner.approve(path + '/manage');
    await owner.page(path + '/manage');
    const preview = await owner.post(path + '/member', { action: 'revoke', member: accounts.host.handle });
    assert.equal(preview.status(), 200);
    assert.match(await preview.text(), new RegExp(actor));
    const confirm = { action: 'confirm-removal', member: actor, review: review(await preview.text()), confirm: 'yes' };
    assert.equal((await owner.post(path + '/member', { ...confirm, member: accounts.sam.did })).status(), 409);
    assert.equal(membershipWrites.length, 0);
    if (source === 'host') {
      assert.match(await owner.location(await owner.post(path + '/member', confirm)), /notice=revoked/);
      assert.equal(membershipWrites.length, 1);
      assert.equal((await owner.post(path + '/member', confirm)).status(), 409);
      assert.equal(second.roster.has(actor), false);
    } else {
      second.member = t.mock.fn(async () => { throw new Error('No roster acknowledgement'); });
      assert.equal(await member.location(await member.post(path + '/participation', leave)), '/my-clubs');
      assert.equal(second.roster.has(actor), true);
      assert.equal((await owner.post(path + '/member', confirm)).status(), 409);
    }
    assert.equal(store.get('club-member-profile', authorKey), undefined);
    assert.equal(store.get('club-recent-visit', actor), undefined);
    assert.equal(store.get('club-recent-visit-by-path', actor + path), undefined);
    assert.ok(!store.get('club-known-visit', actor)?.includes(path));
    assert.equal(store.get('club-thread-link', uri + '/episode-1/' + key), undefined);
    second.roster.add(actor);
    const retained = await owner.page(thread);
    assert.match(retained, /A surviving reply/);
    assert.match(retained, /opening message is unavailable/);
    assert.doesNotMatch(retained, /Secret nickname|Private heading|Gone on departure|Host Account|did:plc:a{24}/);
    assert.doesNotMatch(await owner.page(path + '/kickoff'), /original second introductions/);
    await owner.page(path + '/people/' + encodeURIComponent(actor), 404);
    assert.equal((await owner.post(path + '/member', { action: 'invite', member: actor })).status(), 409);
    const batch = await owner.post(path + '/invite-preview', { account: actor });
    assert.equal((await batch.json()).actors[0].status, 'restricted');
    const stale = await member.page(thread, 404);
    assert.doesNotMatch(stale, /A surviving reply|Gone on departure/);
    valid = undefined;
    const progress = await member.page('/my-clubs');
    assert.match(progress, source === 'host' ? /Removed from TV Club, PDS deletion pending/ : /Removal pending/);
    assert.doesNotMatch(progress, /Second Club|Deletion confirmed/);
    const id = /name="id" value="([^"]+)"/.exec(progress)[1];
    if (source === 'member') {
      const check = { action: 'check', id };
      assert.equal(await member.location(await member.post('/my-clubs', check)), '/my-clubs');
      assert.match(await member.page('/my-clubs'), /Removal pending/);
      second.roster.delete(actor);
      assert.equal(await member.location(await member.post('/my-clubs', check)), '/my-clubs');
      assert.match(await member.page('/my-clubs'), /Removed from TV Club, PDS deletion pending/);
      assert.equal((await member.post('/my-clubs', check)).status(), 409);
      assert.equal(second.member.mock.callCount(), 1);
    }
    const renewal = { action: 'renew', id, accept: 'yes', revision: /name="revision" value="([^"]+)"/.exec(progress)[1] };
    assert.equal((await owner.post('/my-clubs', renewal)).status(), 409);
    decline = true;
    assert.equal((await member.post('/my-clubs', renewal)).status(), 409);
    decline = false;
    const started = Promise.withResolvers();
    const delayed = Promise.withResolvers();
    const issue = clubCleanup.authorize;
    clubCleanup.authorize = async () => {
      clubCleanup.authorize = issue;
      started.resolve();
      return delayed.promise;
    };
    const earlier = member.post('/my-clubs', renewal);
    let saved;
    try {
      await Promise.race([started.promise, earlier.then(() => assert.fail('Renewal did not reach provider'))]);
      assert.equal(await member.location(await member.post('/my-clubs', renewal)), '/my-clubs');
      saved = store.get('club-cleanup-acceptance', authorKey);
      const validate = clubCleanup.valid;
      clubCleanup.valid = (scope, grant) => grant === 'late' || validate(scope, grant);
    } finally {
      delayed.resolve('late');
    }
    assert.equal((await earlier).status(), 409);
    assert.equal((await member.post('/my-clubs', renewal)).status(), 409);
    assert.deepEqual(store.get('club-cleanup-acceptance', authorKey), saved);
    assert.match(await member.page('/my-clubs'), /Cleanup permission granted/);
    assert.deepEqual(requests.at(-1), requests[0]);
    assert.equal(await member.location(await member.post('/my-clubs', { action: 'report', id })), '/my-clubs');
    assert.deepEqual(reports, [{ id, author: actor }]);
    await member.page(thread, 404);
  });
}

test('private resources recheck cleanup permission after the membership read', async t => {
  let valid = true;
  const { origin, second, accounts, store } = await startTvClubFixture(t, { clubCleanup: { valid: () => valid } });
  const { path, uri } = second;
  assert.equal(createClubVisibility(store).set(path, 'private', '', () => true), 'saved');
  store.set('club-cleanup-acceptance', JSON.stringify([uri, accounts.host.did]), { grant: 'fixture', revision: '1' });
  const member = await session(t, origin);
  await member.signIn(accounts.host, path);
  await member.page(path);
  await member.approve(path + '/login');
  const read = second.read;
  for (const suffix of ['/releases.ics', '/events.json', '/episodes/1/event.json']) {
    valid = true;
    second.read = read;
    assert.equal((await member.get(path + suffix)).status(), 200);
    second.read = async (...args) => {
      const access = await read(...args);
      valid = false;
      return access;
    };
    assert.equal((await member.get(path + suffix)).status(), 404);
    assert.equal(valid, false);
  }
});

test('an existing member can leave without ever authorizing PDS cleanup', async t => {
  const clubCleanup = { authorize: t.mock.fn(), valid: () => false };
  const { origin, second, accounts, membershipWrites } = await startTvClubFixture(t, { clubCleanup });
  const member = await session(t, origin);
  await member.signIn(accounts.host, second.path);
  await member.page(second.path);
  await member.approve(second.path + '/login');
  second.revokedAtProvider.add(accounts.host.did);
  const renewal = await member.page(second.path + '/episodes/1');
  assert.match(renewal, /Renew club access/);
  assert.doesNotMatch(renewal, /Review departure terms|Welcome to the second fixture discussion/);
  second.revokedAtProvider.clear();
  const terms = await member.page(second.path);
  assert.match(terms, /Leave without granting cleanup permission/);
  const review = /Leave without granting cleanup permission[\s\S]*?name="review" value="([^"]+)"/.exec(terms)[1];
  const leave = { action: 'leave', confirm: 'yes', member: accounts.host.did, review };
  assert.equal(await member.location(await member.post(second.path + '/participation', leave)), '/my-clubs');
  assert.deepEqual(membershipWrites, [{ path: second.path, did: accounts.host.did, action: 'revoke' }]);
  assert.equal(clubCleanup.authorize.mock.callCount(), 0);
  const progress = await member.page('/my-clubs');
  assert.match(progress, /Removed from TV Club, PDS deletion pending/);
  assert.match(progress, /permanent removal[\s\S]*including Posts made through other apps[\s\S]*I accept these terms[\s\S]*Renew cleanup permission/);
});

test('after disabling cleanup before the first departure, leave and Host review remain available', async t => {
  const { origin, second, accounts, store, membershipWrites } = await startTvClubFixture(t);
  const { path, uri } = second;
  store.set('club-departure-generation', uri, 0);
  const member = await session(t, origin);
  await member.signIn(accounts.host, path);
  await member.page(path);
  await member.approve(path + '/login');
  const terms = await member.page(path);
  assert.match(terms, /Cleanup permission is temporarily unavailable/);
  assert.match(terms, /Leave without granting cleanup permission/);
  assert.doesNotMatch(terms, /Request separate cleanup permission/);
  const owner = await session(t, origin);
  await owner.signIn(accounts.secondHost, path);
  await owner.page(path + '/manage');
  await owner.approve(path + '/manage');
  await owner.page(path + '/manage');
  const review = await owner.post(path + '/member', { member: accounts.host.did, action: 'revoke' });
  assert.equal(review.status(), 200);
  assert.match(await review.text(), /Review member removal/);
  assert.equal(membershipWrites.length, 0);
});

test('a Host can still remove a member after disabling cleanup without losing an unrelated post acknowledgement', async t => {
  const { origin, second, accounts, store, membershipWrites } = await startTvClubFixture(t);
  const { path, uri } = second;
  const owner = await session(t, origin);
  const actor = accounts.host.did;
  // Simulate restarting after a departure, without the cleanup grant adapter.
  store.set('club-departure-generation', uri, 1);
  const departed = await session(t, origin);
  await departed.signIn(accounts.sam, '/my-clubs');
  store.set('club-departure:' + accounts.sam.did, uri, { id: 'paused', path, uri, status: 'removing', attempt: 1 });
  const progress = await departed.page('/my-clubs');
  assert.match(progress, /Check removal status/);
  assert.doesNotMatch(progress, /Renew cleanup permission|Report a privacy concern/);
  assert.equal(await departed.location(await departed.post('/my-clubs', { action: 'check', id: 'paused' })), '/my-clubs');
  assert.match(await departed.page('/my-clubs'), /Removed from TV Club, PDS deletion pending/);
  assert.equal((await departed.post('/my-clubs', { action: 'renew', id: 'paused', accept: 'yes' })).status(), 409);
  await owner.signIn(accounts.secondHost, path);
  await owner.page(path + '/manage');
  await owner.approve(path + '/manage');
  await owner.page(path + '/manage');
  const review = await owner.post(path + '/member', { member: actor, action: 'revoke' });
  assert.equal(review.status(), 200);
  const token = /name="review" value="([^"]+)"/.exec(await review.text())[1];
  const post = uri + '/' + second.authority + '/com.verylittlegravitas.media.clubpost/retained';
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  second.post = async (_viewer, _topic, _text, _links, onWrite) => {
    onWrite();
    started.resolve();
    await release.promise;
    return post;
  };
  const sending = owner.post(path + '/post', { topic: 'episode-1', text: 'See you on Friday.' });
  await started.promise;
  try {
    const removal = await owner.post(path + '/member', { action: 'confirm-removal', member: actor, review: token, confirm: 'yes' });
    assert.match(await owner.location(removal), /notice=revoked/);
    assert.deepEqual(membershipWrites, [{ path, did: actor, action: 'revoke' }]);
  } finally {
    release.resolve();
  }
  const destination = new URL(await owner.location(await sending), origin);
  assert.equal(destination.searchParams.get('notice'), 'posted');
  assert.equal(destination.searchParams.get('thread'), clubPostKey(post));
  assert.equal((await owner.post(path + '/member', { action: 'invite', member: actor })).status(), 409);
});

test('a legacy media share withholds the discussion when access changes during the read', async t => {
  const { origin, pilot, accounts, store } = await startTvClubFixture(t);
  const id = 'a'.repeat(64);
  store.set('club-browser', id, { id, csrf: 'c'.repeat(64), viewer: accounts.sam });
  const client = await request.newContext({ baseURL: origin });
  t.after(() => client.dispose());
  const key = clubPostKey(pilot.post.uri);
  const share = () => client.get(pilot.path + '/episodes/1?thread=' + key + '&message=' + key + '&share=1', {
    headers: { Host: 'media.example', Cookie: 'media_tvclub=' + id }, maxRedirects: 0,
  });
  assert.match(await (await share()).text(), /share-message-help/);
  const read = pilot.read;
  pilot.read = async (...args) => {
    const result = await read(...args);
    if (args[1]) pilot.roster.delete(accounts.sam.did);
    return result;
  };
  const denied = await share();
  assert.equal(denied.status(), 404);
  assert.doesNotMatch(await denied.text(), /share-message-help|Welcome to the neuromancer fixture discussion/);
});

test('a departed legacy media member can only sign out with a valid CSRF token', async t => {
  const { origin, pilot, accounts, store } = await startTvClubFixture(t);
  const id = 'a'.repeat(64);
  const csrf = 'c'.repeat(64);
  store.set('club-departure-generation', pilot.uri, 1);
  store.set('club-departure:' + accounts.sam.did, pilot.uri, { uri: pilot.uri, status: 'pending' });
  const client = await request.newContext({ baseURL: origin });
  t.after(() => client.dispose());
  for (const [path, cookie] of [['/clubs/neuromancer', 'media_club'], [pilot.path, 'media_tvclub']]) {
    store.set('club-browser', id, { id, csrf, viewer: accounts.sam });
    const post = (action, token) => client.post(path + '/' + action, {
      headers: { Host: 'media.example', Origin: 'https://media.example', Cookie: cookie + '=' + id },
      form: { _csrf: token }, maxRedirects: 0,
    });
    assert.equal((await post('post', csrf)).status(), 404);
    assert.equal((await post('logout', 'invalid')).status(), 403);
    assert.ok(store.get('club-browser', id));
    const response = await client.get(pilot.path, {
      headers: { Host: 'media.example', Cookie: 'media_tvclub=' + id }, maxRedirects: 0,
    });
    assert.equal(response.status(), 404);
    assert.equal(response.headers()['referrer-policy'], 'same-origin');
    const html = await response.text();
    assert.match(html, /Page unavailable/);
    assert.match(html, /Sign out/);
    assert.doesNotMatch(html, /did:plc:|Share club link|<article/);
    const token = /name="_csrf" value="([^"]+)"/.exec(html)[1];
    assert.equal((await post('logout', token)).status(), 303);
    assert.equal(store.get('club-browser', id), undefined);
  }
});

test('a signed-in legacy media host cannot bypass the TV Club removal review', async t => {
  const { origin, pilot, accounts, store, membershipWrites } = await startTvClubFixture(t, { clubCleanup: {} });
  const id = 'a'.repeat(64);
  const csrf = 'c'.repeat(64);
  store.set('club-browser', id, { id, csrf, viewer: accounts.host });
  const client = await request.newContext({ baseURL: origin });
  t.after(() => client.dispose());
  for (const [path, cookie] of [['/clubs/neuromancer', 'media_club'], [pilot.path, 'media_tvclub']]) {
    const result = await client.post(path + '/member', {
      headers: { Host: 'media.example', Origin: 'https://media.example', Cookie: cookie + '=' + id },
      form: { _csrf: csrf, action: 'revoke', member: accounts.sam.did }, maxRedirects: 0,
    });
    assert.equal(result.status(), 403, await result.text());
    assert.match(await result.text(), /Open Manage club on TV Club/);
  }
  assert.deepEqual(membershipWrites, []);
  assert.ok(pilot.roster.has(accounts.sam.did));
});

test('only a new, single-use Host review can remove a still-listed member after a failed removal', async t => {
  const resolveInviteAccount = t.mock.fn(async () => { throw new Error('Identity offline'); });
  const { origin, second, accounts, membershipWrites } = await startTvClubFixture(t, { clubCleanup: {}, resolveInviteAccount });
  const owner = await session(t, origin);
  const former = await session(t, origin);
  const { path } = second;
  const actor = accounts.host.did;
  await former.signIn(accounts.host, path);
  await owner.signIn(accounts.secondHost, path);
  await owner.page(path + '/manage');
  await owner.approve(path + '/manage');
  await owner.page(path + '/manage');
  const change = fields => owner.post(path + '/member', { member: actor, ...fields });
  const review = async () => {
    const response = await change({ action: 'revoke' });
    assert.equal(response.status(), 200, await response.text());
    return { action: 'confirm-removal', confirm: 'yes', review: /name="review" value="([^"]+)"/.exec(await response.text())[1] };
  };

  const write = second.member;
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let attempts = 0;
  second.member = async (...args) => {
    if (++attempts === 1) throw new Error('Roster offline');
    started.resolve();
    await release.promise;
    await write(...args);
    throw new Error('Lost acknowledgement');
  };
  const first = await review();
  assert.equal((await change(first)).status(), 503);
  assert.match(await former.page('/my-clubs'), /Removal pending/);
  assert.equal((await change(first)).status(), 409);
  assert.equal((await change({ action: 'invite' })).status(), 409);
  assert.equal(resolveInviteAccount.mock.callCount(), 0);
  const secondReview = await review();
  assert.equal((await change({ ...secondReview, member: accounts.sam.did })).status(), 409);
  const sending = change(secondReview);
  await started.promise;
  try {
    assert.equal((await change(secondReview)).status(), 409);
    assert.equal((await change({ action: 'revoke' })).status(), 409);
    await former.page(path, 404);
  } finally {
    release.resolve();
  }
  assert.match(await owner.location(await sending), /notice=revoked/);
  assert.deepEqual(membershipWrites, [{ path, did: actor, action: 'revoke' }]);
  const progress = await former.page('/my-clubs');
  assert.match(progress, /Removed from TV Club, PDS deletion pending/);
  const receipt = html => /name="id" value="([^"]+)"/.exec(html)[1];
  assert.equal((await change({ action: 'revoke' })).status(), 409);
  second.roster.add(actor);
  assert.equal((await change(secondReview)).status(), 409);
  await former.page(path, 404);
  assert.equal(attempts, 2);
  const restored = await review();
  assert.match(await owner.location(await change(restored)), /notice=revoked/);
  assert.equal(attempts, 3);
  assert.equal(second.roster.has(actor), false);
  assert.equal(receipt(await former.page('/my-clubs')), receipt(progress));
  assert.equal(resolveInviteAccount.mock.callCount(), 0);
});
