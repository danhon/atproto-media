import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createClubOrganizer } from '../src/club-organizer.mjs';
import { openStore } from '../src/store.mjs';

const issuer = 'https://groups.test';
const clientId = 'https://tvclub.test/client.json';
const callback = 'https://tvclub.test/organizer';
const group = 'did:web:lantern.test';
const type = 'com.verylittlegravitas.media.clubspace';
const collection = 'com.verylittlegravitas.media.clubprofile';
const space = `at:space/${group}/${type}/welcome`;
const scope = `atproto space:${type}?skey=welcome&collection=${collection}&action=update`;
const config = { issuer, clientId, callback, group, space, scope, revoke: assert.fail };
const rowan = { person: 'did:web:rowan.test', browser: 'rowan-session', current: () => true };
const kai = { person: 'did:web:kai.test', browser: 'kai-session', current: () => true };
const denied = /Organizer approval unavailable/;

function grant(actor, id, changes) {
  return {
    tokens: {
      member: actor.person, sub: group, scope, token_type: 'DPoP', expires_in: 60,
      access_token: 'synthetic-' + id, refresh_token: 'renew-' + id, ...changes,
    },
    proof: { id },
  };
}

const back = state => new URL(callback + '?' + new URLSearchParams({ state, iss: issuer, code: 'example' }));
const approve = (app, actor, id) => app.complete(actor, back(app.begin(actor)), () => grant(actor, id));

function fixture(t, path = ':memory:') {
  const store = openStore(path);
  t.after(() => store.close());
  const revoked = [];
  const app = createClubOrganizer({ store, ...config, revoke: ({ tokens, proof }) => {
    revoked.push([tokens.refresh_token, proof.id]);
  } });
  return { store, app, revoked };
}

test('organizer consent survives restart and a different organizer disconnecting', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'club-organizer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'grants.sqlite');
  const store = openStore(file);
  try {
    const app = createClubOrganizer({ store, ...config });
    await approve(app, rowan, 'a');
    await approve(app, kai, 'b');
  } finally { store.close(); }
  const { app, revoked } = fixture(t, file);
  await app.disconnect(rowan);
  assert.deepEqual(revoked, [['renew-a', 'a']]);
  await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
  await app.renew(kai, ({ tokens, proof }) => {
    assert.equal(proof.id, 'b');
    assert.equal(tokens.refresh_token, 'renew-b');
    return grant(kai, 'renewed').tokens;
  });
  await app.editWelcome(kai, ({ current, tokens, proof, ...target }) => {
    assert.ok(current());
    assert.deepEqual(target, { space, group, collection, rkey: 'self' });
    assert.equal(tokens.access_token, 'synthetic-renewed');
    assert.equal(proof.id, 'b');
  });
});

test('only the active issuing client, person, browser, Group and Space can finish once', async t => {
  const { store, app } = fixture(t);
  const url = back(app.begin(rowan));
  const other = 'did:web:harbor.test';
  const clients = [
    { clientId: clientId + '?other' }, { issuer: issuer + '/other' },
    { space: space.replace(group, other), group: other },
    { space: space.replace('welcome', 'other'), scope: scope.replace('welcome', 'other') },
  ].map(changes => createClubOrganizer({ ...config, ...changes, store }));
  for (const client of clients) await assert.rejects(client.complete(rowan, url, assert.fail), denied);
  for (const change of [{ person: kai.person }, { browser: kai.browser }, { current: () => false }]) {
    await assert.rejects(app.complete({ ...rowan, ...change }, url, assert.fail), denied);
  }
  for (const bad of [url.href + '&code=b', url.href + '&error=denied', url.href.replace('groups', 'other'),
    url.href.replace('organizer', 'other')]) {
    await assert.rejects(app.complete(rowan, bad, assert.fail), denied);
  }
  await app.complete(rowan, url, () => grant(rowan, 'a'));
  await assert.rejects(app.complete(rowan, url, assert.fail), denied);
  for (const client of clients) await assert.rejects(client.editWelcome(rowan, assert.fail), denied);
  await assert.rejects(app.editWelcome({ ...rowan, browser: kai.browser }, assert.fail), denied);
  for (const bad of [scope + '&action=read', scope.replace('welcome', 'other'), scope.replace('profile', 'post')]) {
    assert.throws(() => createClubOrganizer({ store, ...config, scope: bad }), denied);
  }
});

test('mismatched or incomplete exchange and renewal responses never authorize an edit', async t => {
  const { app } = fixture(t);
  for (const change of [
    { member: undefined }, { member: kai.person }, { sub: kai.person }, { token_type: 'Bearer' },
    { iss: 'https://other.test' }, { client_id: clientId + '?other' },
    { access_token: '' }, { refresh_token: undefined }, { expires_in: 0 },
    { scope: 'atproto' }, { scope: scope + '&action=read' }, { scope: scope.replace('welcome', 'other') },
  ]) {
    const bad = grant(rowan, 'bad', change);
    await assert.rejects(app.complete(rowan, back(app.begin(rowan)), () => bad), denied);
    await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
    await approve(app, rowan, 'a');
    await assert.rejects(app.renew(rowan, () => bad.tokens), denied);
    await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
  }
  await approve(app, rowan, 'no-rotation');
  await assert.rejects(app.renew(rowan, ({ tokens }) => tokens), denied);
  await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
});

test('reapproval retires the displaced grant, while token rotation keeps its authorization', async t => {
  const { app, revoked } = fixture(t);
  await approve(app, rowan, 'first');
  await app.renew(rowan, () => grant(rowan, 'rotated').tokens);
  assert.deepEqual(revoked, []);
  await approve(app, rowan, 'second');
  assert.deepEqual(revoked, [['renew-rotated', 'first']]);
  await app.editWelcome(rowan, ({ proof }) => assert.equal(proof.id, 'second'));
  await app.disconnect(rowan);
  assert.deepEqual(revoked, [['renew-rotated', 'first'], ['renew-second', 'second']]);
});

test('a failed grant write retires the new authorization and rolls back the replacement', async t => {
  const { app, store, revoked } = fixture(t);
  await approve(app, rowan, 'first');
  const failWrite = () => {
    t.mock.method(store, 'set', () => { throw new Error('storage unavailable'); }, { times: 1 });
  };
  await assert.rejects(app.complete(rowan, back(app.begin(rowan)), () => {
    failWrite();
    return grant(rowan, 'second');
  }), /storage unavailable/);
  assert.deepEqual(revoked, [['renew-second', 'second']]);
  await app.editWelcome(rowan, ({ proof }) => assert.equal(proof.id, 'first'));
  await assert.rejects(app.renew(rowan, () => {
    failWrite();
    return grant(rowan, 'rotated').tokens;
  }), /storage unavailable/);
  assert.deepEqual(revoked.at(-1), ['renew-rotated', 'first']);
  await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
});

test('a late callback or renewal cannot overwrite a newer choice', async t => {
  const { app, revoked } = fixture(t);
  const pending = Promise.withResolvers();
  const url = back(app.begin(rowan));
  const exchange = app.complete(rowan, url, () => pending.promise);
  await assert.rejects(app.complete(rowan, url, assert.fail), denied);
  await app.disconnect(rowan);
  pending.resolve(grant(rowan, 'late'));
  await assert.rejects(exchange, denied);
  assert.deepEqual(revoked, [['renew-late', 'late']]);
  await approve(app, rowan, 'a');
  const delayed = Promise.withResolvers();
  const renewal = app.renew(rowan, () => delayed.promise);
  await assert.rejects(app.renew(rowan, assert.fail), denied);
  await approve(app, rowan, 'new');
  delayed.resolve(grant(rowan, 'late').tokens);
  await assert.rejects(renewal, denied);
  assert.deepEqual(revoked.at(-1), ['renew-late', 'a']);
  await app.editWelcome(rowan, ({ tokens }) => assert.equal(tokens.access_token, 'synthetic-new'));
});

test('disconnect during rotation revokes the original and the late grant with the correct proof', async t => {
  const { app, revoked } = fixture(t);
  await approve(app, rowan, 'original');
  await approve(app, kai, 'independent');
  const pending = Promise.withResolvers();
  const renewal = app.renew(rowan, () => pending.promise);
  await app.disconnect(rowan);
  pending.resolve(grant(rowan, 'rotated').tokens);
  await assert.rejects(renewal, denied);
  assert.deepEqual(revoked, [['renew-original', 'original'], ['renew-rotated', 'original']]);
  await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
  await app.editWelcome(kai, ({ current }) => assert.equal(current(), true));
});

test('an expired attempt, switched account or expired access cannot authorize a write', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const { app } = fixture(t);
  const url = back(app.begin(rowan));
  t.mock.timers.tick(600_000);
  await assert.rejects(app.complete(rowan, url, assert.fail), denied);
  let active = true;
  const actor = { ...rowan, current: () => active };
  await assert.rejects(app.complete(actor, back(app.begin(actor)), () => {
    active = false;
    return grant(actor, 'a');
  }), denied);
  await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
  await approve(app, rowan, 'b');
  t.mock.timers.tick(60_000);
  await assert.rejects(app.editWelcome(rowan, assert.fail), denied);
});

test('local disconnection and a provider-side demotion during an edit both stop the write', async t => {
  const { app } = fixture(t);
  await approve(app, rowan, 'a');
  await approve(app, kai, 'b');
  // A synthetic provider transaction. Only a provider rehearsal can prove the
  // real service checks the approving person's current role at commit time.
  const organizers = new Set([rowan.person, kai.person]);
  const pending = Promise.withResolvers();
  let edits = 0;
  const write = async ({ current, tokens }) => {
    await pending.promise;
    if (!current()) return 'client refused';
    if (!organizers.has(tokens.member)) return 'provider refused';
    return ++edits;
  };
  const first = app.editWelcome(rowan, write);
  const second = app.editWelcome(kai, write);
  await app.disconnect(rowan);
  organizers.delete(kai.person);
  pending.resolve();
  assert.equal(await first, 'client refused');
  assert.equal(await second, 'provider refused');
  assert.equal(edits, 0);
});
