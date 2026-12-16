import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createClubAccess } from '../src/club-access.mjs';
import { createCoverPublication } from '../src/club-cover-publication.mjs';
import { clubCover, readClubAppearance, saveClubAppearance } from '../src/club-appearance.mjs';
import { createClubVisibility } from '../src/club-visibility.mjs';
import { renderClubAppearance } from '../src/club.mjs';
import { openStore } from '../src/store.mjs';

const path = '/clubs/fictional';
const bytes = Buffer.from('normalized image');
const original = { version: 'original', alt: 'A night garden', cid: 'first' };

function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const initial = { revision: 'one', cover: original, coverKind: 'pds', title: 'Friday', invitation: 'Join us', skin: 'standard' };
  store.set('club-appearance', path, initial);
  const removed = [];
  const write = async input => {
    assert.equal(input.isCurrent(), true);
    assert.deepEqual(input.bytes, bytes);
    const ref = { version: input.version, alt: input.alt, cid: 'second', recordCid: 'second-record' };
    input.beforeCreate(ref);
    return ref;
  };
  const pds = {
    write, publish: write,
    read: async viewer => { assert.equal(viewer, 'host'); return bytes; },
    readPublic: async () => bytes,
    remove: async ref => removed.push(ref.version),
    withdraw: async ref => removed.push(ref.version),
  };
  const visibility = createClubVisibility(store);
  const read = () => readClubAppearance(store, path);
  function client(options) {
    const { visibility: audience, revision } = visibility.read(path);
    return createCoverPublication({ store, pds, path, viewer: 'host', isCurrent: () => visibility.read(path).revision === revision,
      canManage: async () => true, canRead: async () => true, privateClub: audience === 'private', visibilityRevision: revision, ...options });
  }
  function decide(coverAction, revision = read().revision, visibilityRevision = visibility.read(path).revision) {
    return client().decide(new URLSearchParams({ revision, visibilityRevision, coverAction }));
  }
  function edit(alt, coverMode = 'keep') {
    const form = new URLSearchParams({ coverStorage: 'pds', revision: read().revision, title: 'Friday', invitation: 'Join us', coverMode, alt });
    return saveClubAppearance(store, form, path, () => true, client());
  }
  return { read, client, pds, removed, edit, decide, visibility, store };
}

test('approval binds the saved bytes and description, independent of the skin and ordinary page edits', async t => {
  const { read, client, edit, decide, removed } = setup(t);
  assert.equal(clubCover(client().page(read(), true), path, true), null);
  assert.equal((await decide('publish')).code, 200);
  const { publicCover } = read();
  assert.equal((await edit(original.alt)).code, 200);
  assert.deepEqual(read().publicCover, publicCover);
  assert.equal((await edit('New private description')).code, 200);
  assert.equal(read().publicCover, undefined);
  assert.equal(read().cover.alt, 'New private description');
  assert.deepEqual(removed.sort(), [original.version, publicCover.version].sort());
  assert.equal(await client().image(publicCover.version), undefined);
  assert.equal(await client().image(original.version), undefined);
  assert.equal((await decide('publish', 'one')).code, 409);
  assert.equal((await decide('publish')).code, 200);
  assert.equal(read().publicCover.alt, 'New private description');
  const previous = read().cover;
  assert.equal((await edit('', 'none')).code, 200);
  assert.equal(read().publicCover, undefined);
  assert.equal(read().cover, undefined);
  assert.equal(await client().image(previous.version), undefined);
});

test('revoke or withdraw while GET or HEAD is waiting for the PDS withholds the response', async t => {
  const { client, pds, decide, read } = setup(t);
  let member = true;
  const sam = client({ viewer: 'sam', canRead: async () => member });
  pds.read = async viewer => { assert.equal(viewer, 'sam'); member = false; return bytes; };
  assert.equal(await sam.image(original.version), undefined);
  let calls = 0;
  pds.read = async () => { calls++; return bytes; };
  assert.equal(await sam.image(original.version), undefined);
  assert.equal(calls, 0);
  pds.read = async () => bytes;
  assert.equal((await decide('publish')).code, 200);
  pds.readPublic = async () => { await decide('withdraw'); return bytes; };
  assert.equal(await sam.image(read().publicCover.version), undefined);
});

test('failed or overlapping writes preserve the winning version and clean up only abandoned keys', async t => {
  const { read, edit, pds, removed } = setup(t);
  const write = pds.write;
  let failed;
  pds.write = async input => { failed = (await write(input)).version; throw new Error('response dropped'); };
  assert.equal((await edit('Lost response')).code, 503);
  assert.deepEqual(read().cover, original);
  assert.deepEqual(removed, [failed]);
  let abandoned;
  pds.write = async input => {
    abandoned = await write(input);
    pds.write = write;
    assert.equal((await edit('Other tab')).code, 200);
    return abandoned;
  };
  assert.equal((await edit('Late tab')).code, 409);
  assert.deepEqual(removed, [failed, original.version, abandoned.version]);
  assert.equal(read().cover.alt, 'Other tab');
});

test('going private during public write voids approval and failed cleanup cannot affect a later publication', async t => {
  const { read, visibility, decide, pds, client, removed } = setup(t);
  const { publish, withdraw } = pds;
  let old;
  pds.publish = async input => {
    old = await publish(input);
    assert.equal(visibility.set(path, 'private', '', () => true), 'saved');
    return old;
  };
  pds.withdraw = async () => { throw new Error('offline'); };
  assert.equal((await decide('publish')).code, 409);
  assert.equal(client().status().pendingPublic, true);
  assert.equal(read().publicCover, undefined);
  assert.equal((await decide('publish')).code, 400);
  assert.equal(visibility.set(path, 'unlisted', visibility.read(path).revision, () => true), 'saved');
  assert.equal((await decide('publish', 'one', '')).code, 409);
  pds.publish = publish;
  assert.equal((await decide('publish')).code, 200);
  const current = read().publicCover;
  pds.withdraw = withdraw;
  assert.equal((await decide('retry')).code, 200);
  assert.deepEqual(removed, [old.version]);
  assert.equal(client().status().pendingPublic, false);
  assert.ok(!client().status().withdrawn);
  assert.deepEqual(await client().image(current.version), bytes);
});

test('moving a legacy cover requires an explicit host action and preserves the old upload on failure', async t => {
  const { store, pds, client, read, decide, edit } = setup(t);
  const legacy = { ...original, bytes: bytes.toString('base64') };
  store.set('club-appearance', path, { ...read(), coverKind: 'upload', cover: legacy });
  assert.equal((await edit('Members only')).code, 400);
  assert.equal(client({ pds: undefined }).page(read(), false).cover.alt, original.alt);
  const { write } = pds;
  assert.equal(clubCover(client().page(read(), false), path), null);
  pds.write = async () => { throw new Error('offline'); };
  assert.equal((await decide('migrate')).code, 503);
  assert.deepEqual(read().cover, legacy);
  pds.write = write;
  assert.equal((await decide('migrate')).code, 200);
  assert.equal(read().cover.bytes, undefined);
  assert.equal(read().cover.alt, original.alt);
  assert.equal(read().publicCover, undefined);
  assert.equal(read().coverKind, 'pds');
  assert.equal(await client({ pds: undefined }).image(read().cover.version), undefined);
});

test('a dropped public create response stays pending until a later absence check', async t => {
  const { client, pds, removed } = setup(t);
  let now = Date.now();
  const host = client({ now: () => now });
  let late;
  const publish = pds.publish;
  pds.publish = async input => { late = (await publish(input)).version; throw new Error('lost response'); };
  const result = await host.decide(new URLSearchParams({ revision: 'one', visibilityRevision: '', coverAction: 'publish' }));
  assert.equal(result.code, 503);
  assert.deepEqual(removed, [late]);
  assert.equal(host.status().pendingPublic, true);
  await host.retry();
  assert.deepEqual(removed, [late]);
  now += 121_000;
  await host.retry();
  assert.deepEqual(removed, [late, late]);
  assert.equal(host.status().pendingPublic, false);
});

test('retries reach older public withdrawals even if many newer records cannot be removed', async t => {
  const { client, pds, store } = setup(t);
  const queue = 'club-cover-removal:' + path;
  for (let i = 0; i < 12; i++) store.set(queue, String(i), { ref: { version: String(i) }, audience: 'public' });
  pds.withdraw = async ref => { if (ref.version !== '0') throw new Error('busy'); };
  for (let i = 0; i < 3; i++) await client().retry();
  assert.equal(store.get(queue, '0'), undefined);
  assert.equal(store.list(queue).length, 11);
});

test('a stale PDS form cannot publish a members-only upload through the legacy handler', async t => {
  const { store } = setup(t);
  store.delete('club-appearance', path);
  const form = new FormData();
  for (const [key, value] of Object.entries({ revision: '', title: 'Friday', invitation: 'Join us',
    coverMode: 'keep', coverStorage: 'pds', alt: 'Members only' })) form.set(key, value);
  const png = await readFile(new URL('../public/docs/examples/compose.png', import.meta.url));
  form.set('image', new File([png], 'club.png'));
  assert.equal((await saveClubAppearance(store, form, path, () => true)).code, 409);
  assert.equal(store.get('club-appearance', path), undefined);
});

test('a withdrawal check begun before the write deadline cannot confirm a delayed public create', async t => {
  const { client, pds } = setup(t);
  let now = Date.now();
  const host = client({ now: () => now });
  const publish = pds.publish;
  pds.publish = async input => { await publish(input); throw new Error('lost response'); };
  const checks = [];
  pds.withdraw = async ref => { checks.push(ref.recordCid); now += 121_000; };
  await host.decide(new URLSearchParams({ revision: 'one', visibilityRevision: '', coverAction: 'publish' }));
  assert.deepEqual(checks, ['second-record']);
  assert.equal(host.status().pendingPublic, true);
  assert.ok(!host.status().withdrawn);
  await host.retry();
  assert.deepEqual(checks, ['second-record', 'second-record']);
  assert.equal(host.status().pendingPublic, false);
  assert.equal(host.status().withdrawn, true);
});

test('an early check returning late cannot recreate a withdrawal completed after the write deadline', async t => {
  const { client, pds } = setup(t);
  let now = 1;
  const host = client({ now: () => now });
  const { publish, withdraw } = pds;
  pds.publish = async input => { await publish(input); throw new Error('lost response'); };
  pds.withdraw = async () => {
    now += 121_000;
    pds.withdraw = withdraw;
    await host.retry();
  };
  const result = await host.decide(new URLSearchParams({ revision: 'one', visibilityRevision: '', coverAction: 'publish' }));
  assert.equal(result.code, 503);
  assert.equal(host.status().withdrawn, true);
  assert.equal(host.status().pendingPublic, false);
});

test('an older absence response cannot clear a newer failed member check', async t => {
  const { client, edit, pds } = setup(t);
  const host = client();
  let checkedAgain = false;
  pds.remove = async () => {
    pds.remove = async () => { checkedAgain = true; throw new Error('independent owner replaced the record'); };
    await host.retry();
  };
  assert.equal((await edit('', 'none')).code, 200);
  assert.equal(checkedAgain, true);
  assert.equal(host.status().pendingMember, true);
});

test('a create confirmed after expiry still requires cleanup if another tab already saw absence', async t => {
  const { client, pds, read } = setup(t);
  let now = 1;
  const host = client({ now: () => now });
  const { publish } = pds;
  let created = false;
  const checks = [];
  pds.withdraw = async () => {
    checks.push(created);
    if (created) throw new Error('offline');
  };
  pds.publish = async input => {
    const ref = await publish(input);
    now += 121_000;
    await host.retry();
    created = true;
    return ref;
  };
  const result = await host.decide(new URLSearchParams({ revision: 'one', visibilityRevision: '', coverAction: 'publish' }));
  assert.equal(result.code, 409);
  assert.equal(read().publicCover, undefined);
  assert.deepEqual(checks, [false, true]);
  assert.equal(host.status().pendingPublic, true);
  assert.ok(!host.status().withdrawn);
});

test('a clock rollback cannot publish a version whose expired write another tab already cleaned up', async t => {
  const { client, pds, read, removed } = setup(t);
  let now = 1;
  const host = client({ now: () => now });
  const { publish } = pds;
  pds.publish = async input => {
    const ref = await publish(input);
    now += 121_000;
    await host.retry();
    now -= 2_000;
    return ref;
  };
  const result = await host.decide(new URLSearchParams({ revision: 'one', visibilityRevision: '', coverAction: 'publish' }));
  assert.ok(removed.length);
  assert.equal(result.code, 409);
  assert.equal(read().publicCover, undefined);
});

test('standalone PDS artwork requires fresh cover consent even with an active Space membership', async () => {
  let grant;
  const space = { covers: {}, read: async () => ({ state: 'ready' }), oauth: { clubGrant: async () => grant } };
  const access = createClubAccess({ space, viewer: 'sam', accountMode: false, isCurrent: () => true });
  assert.equal(await access.canReadMembersOnly(), false);
  assert.equal((await access.releaseDiscussion({ state: 'ready' })).allowed, false);
  grant = 'member';
  assert.equal(await access.canReadMembersOnly(), true);
});

test('a host can withdraw an existing public cover while PDS uploads are disabled', async t => {
  const { read, client, decide, removed } = setup(t);
  await decide('publish');
  const previous = read().publicCover.version;
  const disabled = client({ pds: undefined });
  const editor = () => renderClubAppearance({ appearance: read(), coverStatus: disabled.status(), csrf: 'test', path });
  assert.match(editor(), /Withdraw public cover/);
  const form = new URLSearchParams({ coverAction: 'withdraw', revision: read().revision, visibilityRevision: '' });
  assert.equal((await disabled.decide(form)).code, 200);
  assert.equal(read().publicCover, undefined);
  assert.match(editor(), /public cover may still be on your PDS/);
  assert.deepEqual(removed, []);
  await client().retry();
  assert.deepEqual(removed, [previous]);
});

test('moving a saved upload rechecks host authorization, appearance and audience before cutover', async t => {
  const { store, read, client, pds, decide, visibility, removed } = setup(t);
  const legacy = { ...original, bytes: bytes.toString('base64') };
  store.set('club-appearance', path, { ...read(), coverKind: 'upload', cover: legacy });
  const input = new URLSearchParams({ coverAction: 'migrate', revision: 'one', visibilityRevision: '' });
  const write = pds.write;
  let writes = 0;
  pds.write = async fields => { writes++; return write(fields); };
  assert.equal((await client({ canManage: async () => false }).decide(input)).code, 403);
  assert.equal((await decide('migrate', 'prior')).code, 409);
  assert.equal(writes, 0);
  let authorized = true;
  pds.write = async fields => {
    const ref = await write(fields);
    authorized = false;
    return ref;
  };
  assert.equal((await client({ canManage: async () => authorized }).decide(input)).code, 403);
  assert.deepEqual(read().cover, legacy);
  pds.write = async fields => {
    const ref = await write(fields);
    visibility.set(path, 'private', '', () => true);
    return ref;
  };
  assert.equal((await decide('migrate')).code, 409);
  assert.deepEqual(read().cover, legacy);
  assert.equal(await client({ canRead: async () => false }).image(legacy.version), undefined);
  assert.equal(removed.length, 2);

  pds.write = async fields => { writes++; return write(fields); };
  const revision = visibility.read(path).revision;
  assert.equal((await decide('migrate')).code, 200);
  const saved = read();
  assert.deepEqual(await client().image(saved.cover.version), bytes);
  assert.equal(saved.cover.alt, original.alt);
  assert.equal(saved.publicCover, undefined);
  assert.equal((await decide('migrate', 'one', revision)).code, 409);
  assert.deepEqual(read(), saved);
  assert.equal(writes, 1);
});

test('failed migration readback keeps the previous cover and only the host can retire it', async t => {
  const { store, read, client, pds, edit } = setup(t);
  const legacy = { ...original, bytes: bytes.toString('base64') };
  store.set('club-appearance', path, { ...read(), coverKind: 'upload', cover: legacy });
  const previous = read();
  const { write } = pds;
  let staged;
  pds.write = async fields => {
    staged = await write(fields);
    throw new Error('PDS readback failed');
  };
  pds.remove = async () => { throw new Error('cannot safely delete'); };
  const migration = new URLSearchParams({ coverAction: 'migrate', revision: previous.revision, visibilityRevision: '' });
  assert.equal((await client().decide(migration)).code, 503);
  assert.ok(staged);
  assert.deepEqual(read(), previous);
  assert.equal(client().status().pendingMember, true);
  assert.equal(await client().image(staged.version), undefined);
  assert.deepEqual(await client().image(legacy.version), bytes);
  assert.deepEqual(await client({ pds: undefined }).image(legacy.version), bytes);

  const retire = new URLSearchParams({ coverStorage: 'pds', revision: previous.revision,
    title: previous.title, invitation: previous.invitation, coverMode: 'none' });
  const denied = client({ canManage: async () => false });
  assert.equal((await saveClubAppearance(store, retire, path, () => true, denied)).code, 403);
  assert.deepEqual(read(), previous);
  assert.equal((await edit('', 'none')).code, 200);
  assert.equal(read().coverKind, 'none');
  assert.equal(await client().image(legacy.version), undefined);
  assert.equal((await client().decide(migration)).code, 409);
  assert.equal(client().status().pendingMember, true);
});
