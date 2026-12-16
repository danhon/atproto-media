import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pilotClubPath } from '../src/club-address.mjs';
import { rehearsalClub } from '../src/club-onboarding.mjs';
import { createClubPublication } from '../src/club-publication.mjs';
import { createClubVisibility } from '../src/club-visibility.mjs';
import { openStore } from '../src/store.mjs';

const rehearsal = rehearsalClub({ did: 'did:plc:' + 'a'.repeat(24), handle: 'host.example' });
const { path, authority } = rehearsal;
const accountId = 'host-session';

function fixture(t, file = ':memory:') {
  const store = openStore(file);
  t.after(() => store.close());
  const publication = createClubPublication({ store, rehearsal, hosting: true, draftTtl: 60_000 });
  const request = { path, viewer: authority, accountId, title: 'Orbit Club', visibility: 'private', isCurrent: () => true,
    space: { create: async () => {} } };
  const publish = overrides => publication.publish({ ...request, ...overrides,
    space: { uri: `at:space/${authority}/com.verylittlegravitas.media.clubspace/${rehearsal.key}`, ...request.space, ...overrides.space } });
  return { store, publication, publish };
}

test('only the designated rehearsal can resume pending setup, including its sign-in routes', t => {
  const { publication, store } = fixture(t);
  assert.equal(publication.lookup(pilotClubPath).kind, 'pilot');
  const other = '/clubs/c-' + 'b'.repeat(32);
  store.set('hosted-club', other, { path: other, status: 'pending' });
  store.claimClubAlias(path, '/@host.example/orbit');
  for (const action of ['setup', 'login', 'logout', 'oauth/callback', 'oauth-client-metadata.json']) {
    assert.equal(publication.lookup(path, action).kind, 'setup');
    assert.equal(publication.lookup(other, action), undefined);
  }
  assert.equal(publication.lookup(path, 'episodes/1'), undefined);
  assert.equal(publication.lookup(store.clubForAlias('/@host.example/orbit')), undefined);
  store.set('hosted-club', other, { path: other, status: 'ready' });
  assert.equal(publication.lookup(other).kind, 'ready');
  const disabled = createClubPublication({ store, hosting: false, draftTtl: 60_000 });
  assert.equal(disabled.lookup(other), undefined);
});

test('an invalid visibility cannot claim a path or reach the Space', async t => {
  const { store, publish } = fixture(t);
  const space = { create: t.mock.fn() };
  for (const visibility of [undefined, '', 'public', 'Private', ['private', 'unlisted']]) {
    assert.equal(await publish({ space, visibility }), 'invalid-visibility');
  }
  assert.equal(space.create.mock.callCount(), 0);
  assert.equal(store.get('hosted-club', path), undefined);
});

test('a lost Space response leaves a hidden reservation and a retry resumes the same Space', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'club-publication-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'clubs.sqlite');
  const spaces = new Set();
  const spaceFor = club => ({ async create(viewer) {
    assert.equal(viewer, authority);
    if (!spaces.has(club.key)) {
      spaces.add(club.key);
      throw new Error('Response lost after create');
    }
  } });
  await t.test('reserve and lose the response', async child => {
    const { publication, publish, store } = fixture(child, file);
    const target = publication.lookup(path, 'setup').club;
    assert.equal(await publish({ space: spaceFor(target) }), 'unconfirmed');
    store.claimClubAlias(path, '/@host.example/orbit');
    assert.equal(publication.lookup(store.clubForAlias('/@host.example/orbit')), undefined);
    assert.equal(publication.lookup(path), undefined);
  });
  const { publication, publish, store } = fixture(t, file);
  const reserved = publication.lookup(path, 'setup').club;
  assert.equal(reserved.title, 'Orbit Club');
  assert.equal(reserved.initialVisibility, 'private');
  const replaySpace = { create: t.mock.fn() };
  assert.equal(await publish({ title: 'Night Watch', space: replaySpace }), 'conflict');
  assert.equal(await publish({ visibility: 'unlisted', space: replaySpace }), 'conflict');
  assert.equal(await publish({ space: spaceFor(reserved), title: ' Orbit Club ' }), 'ready');
  const settings = createClubVisibility(store);
  const initial = settings.read(path);
  assert.equal(initial.visibility, 'private');
  assert.equal(settings.oauthRoute(initial.oauthPath + '/oauth/callback').club, path);
  assert.equal(await publish({ space: replaySpace }), 'ready');
  assert.equal(await publish({ visibility: 'unlisted', space: replaySpace }), 'conflict');
  assert.deepEqual(settings.read(path), initial);
  assert.equal(settings.set(path, 'unlisted', initial.revision, () => true), 'saved');
  assert.equal(await publish({ space: replaySpace }), 'conflict');
  assert.equal(settings.read(path).visibility, 'unlisted');
  assert.equal(replaySpace.create.mock.callCount(), 0);
  assert.equal(spaces.size, 1);
  assert.equal(publication.lookup(path).club.key, rehearsal.key);
});

test('a delayed verification or denial cannot supersede a new host grant', async t => {
  for (const denied of [false, true]) {
    const { publication, publish, store } = fixture(t);
    const done = Promise.withResolvers();
    const delayed = publish({ space: { create: () => done.promise } });
    store.transaction(() => publication.hostGrantRenewed(path, accountId));
    if (denied) done.reject(Object.assign(new Error('Grant required'), { status: 403 }));
    else done.resolve();
    assert.equal(await delayed, 'conflict');
    assert.equal(publication.lookup(path), undefined);
    assert.equal(publication.draft(path, accountId), undefined);
    assert.equal(await publish({}), 'ready');
  }
});

test('a delayed denial cannot re-create a draft after a competing retry finishes', async t => {
  const { publication, publish } = fixture(t);
  const done = Promise.withResolvers();
  const delayed = publish({ space: { create: () => done.promise } });
  assert.equal(await publish({ visibility: 'unlisted' }), 'conflict');
  assert.equal(await publish({}), 'ready');
  done.reject(Object.assign(new Error('Grant required'), { status: 403 }));
  assert.equal(await delayed, 'ready');
  assert.equal(publication.draft(path, accountId), undefined);
});

test('a failed visibility write rolls back publication and the private route', async t => {
  const { publication, publish, store } = fixture(t);
  const write = store.set;
  let prefix;
  store.set = (namespace, key, ...rest) => {
    if (namespace === 'club-private-oauth') prefix = key;
    if (namespace === 'club-visibility') throw new Error('Simulated write failure');
    write(namespace, key, ...rest);
  };
  await assert.rejects(publish({}), /Simulated write failure/);
  assert.equal(publication.lookup(path), undefined);
  assert.ok(prefix);
  assert.equal(store.get('club-private-oauth', prefix), undefined);
  store.set = write;
  assert.equal(await publish({}), 'ready');
});

test('legacy clubs keep their visibility and pending clubs need an explicit first choice', async t => {
  for (const status of ['ready', 'pending']) {
    const { publication, publish, store } = fixture(t);
    const settings = createClubVisibility(store);
    store.set('hosted-club', path, { ...rehearsal, title: 'Orbit Club', status });
    assert.equal(await publish({ visibility: undefined }), 'invalid-visibility');
    assert.equal(await publish({}), status === 'ready' ? 'conflict' : 'ready');
    assert.equal(settings.read(path).visibility, status === 'ready' ? 'unlisted' : 'private');
    assert.equal(publication.lookup(path).club.key, rehearsal.key);
  }
});

test('a denied host grant preserves a session-scoped title until renewal and resubmission', async t => {
  const { publication, publish, store } = fixture(t);
  const space = { create: async () => { throw Object.assign(new Error('Denied'), { status: 401 }); } };
  assert.equal(await publish({ space }), 'renew');
  assert.deepEqual(publication.draft(path, accountId), { title: 'Orbit Club', visibility: 'private', renew: true });
  assert.equal(publication.draft(path, 'another-session'), undefined);
  const beforeRenewal = { create: t.mock.fn() };
  assert.equal(await publish({ space: beforeRenewal }), 'unauthorized');
  assert.equal(beforeRenewal.create.mock.callCount(), 0);
  store.transaction(() => publication.hostGrantRenewed(path, accountId));
  assert.deepEqual(publication.draft(path, accountId), { title: 'Orbit Club', visibility: 'private', renew: false });
  assert.equal(await publish({}), 'ready');
  assert.equal(publication.draft(path, accountId), undefined);
});

test('an expired or wrong host session cannot create, publish, or save a renewal draft', async t => {
  const { publication, publish } = fixture(t);
  const never = { create: t.mock.fn() };
  assert.equal(await publish({ space: never, viewer: 'did:plc:' + 'b'.repeat(24) }), 'unauthorized');
  assert.equal(await publish({ space: never, isCurrent: () => false }), 'expired');
  assert.equal(never.create.mock.callCount(), 0);
  for (const denied of [false, true]) {
    let current = true;
    const space = { create: async () => {
      current = false;
      if (denied) throw Object.assign(new Error('Grant required'), { status: 403 });
    } };
    assert.equal(await publish({ space, isCurrent: () => current }), 'expired');
    assert.equal(publication.lookup(path), undefined);
    assert.equal(publication.draft(path, accountId), undefined);
  }
});
