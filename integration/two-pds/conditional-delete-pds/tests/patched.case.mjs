// Runs against the PATCHED PDS. Every request is a real HTTP request to a
// disposable PDS; nothing here decides a conflict on the client.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { checkConditionalDelete } from './conditional-delete.mjs';
import { bind } from './adapter.mjs';
import { address, anonymous, getRecord, grant, outcome, removeIfVersion, scope, startWorld, storage } from './world.mjs';

let world;
before(async () => { world = await startWorld(); });
after(() => world?.close());

const post = text => ({ topic: 'episode-1', text, subject: 'Opening', createdAt: '2026-12-16T12:00:00.000Z' });
const conflict = { status: 400, error: 'InvalidSwap', message: 'Record is not the expected version' };

for (const kind of ['cover', 'post']) {
  test(`${kind}: shared qualification checks from atproto-media 6ce9151`, async () => {
    const { adapter, requests } = await bind(world, kind);
    await checkConditionalDelete(adapter, kind);
    // Every cleanup request carried a version; none fell back to the address alone.
    assert.ok(requests.every(r => typeof r.sent.expectedVersion === 'string' && r.sent.expectedVersion));
    const tally = {};
    for (const r of requests) tally[r.location + ' ' + r.result] = (tally[r.location + ' ' + r.result] ?? 0) + 1;
    console.log(kind, 'cleanup requests', requests.length, JSON.stringify(tally));
    assert.deepEqual(tally, { 'otherSpace denied': 4, 'otherOwner denied': 4, 'club conflict': 5, 'club ok': 7 });
  });
}

test('inventory: listRecords returns the same version as getRecord, and it changes on every write', async () => {
  const { adapter, at, readers } = await bind(world, 'post');
  const seen = [];
  for (let i = 0; i < 6; i++) {
    await adapter.put('club', post('Same')); // identical bytes each time
    const one = await adapter.read('club');
    const { records } = await readers.club.get('com.atproto.space.listRecords',
      { space: at.club.space, repo: at.club.repo, collection: at.club.collection });
    assert.equal(records.length, 1);
    assert.equal(records[0].version, one.revision);
    assert.equal(records[0].cid, one.recordCid);
    seen.push(one);
    if (i % 2) await adapter.eraseAsWriter('club'); // alternate edit-in-place and delete-then-recreate
  }
  assert.equal(new Set(seen.map(s => s.recordCid)).size, 1, 'identical content repeats its CID');
  assert.equal(new Set(seen.map(s => s.revision)).size, seen.length, 'versions never repeat');
  assert.deepEqual(seen.map(s => s.revision), seen.map(s => s.revision).sort(), 'versions only increase');
});

for (const kind of ['cover', 'post']) {
  test(`${kind}: a refused stale delete changes nothing in storage`, async () => {
    const { adapter, owners } = await bind(world, kind);
    const [a, b] = kind === 'post' ? [post('First'), post('Second')]
      : [{ bytes: Buffer.from('synthetic-a'), alt: 'A', version: 'v1' }, { bytes: Buffer.from('synthetic-a'), alt: 'B', version: 'v1' }];
    await adapter.put('club', a);
    const old = await adapter.read('club');
    await adapter.put('club', b); // stale edit: text, or description only with the same image
    const before = await storage(owners.club);
    assert.equal(await adapter.remove('club', old), 'conflict');
    // Records, oplog, repo rev and set hash, blob references and blobs: byte-identical.
    assert.deepEqual(await storage(owners.club), before);
    assert.deepEqual((await adapter.read('club')).value, b);
    // A matching delete does change storage, so the comparison is not vacuous.
    assert.equal(await adapter.remove('club', await adapter.read('club')), 'ok');
    const afterDelete = await storage(owners.club);
    assert.notDeepEqual(afterDelete, before);
    if (kind === 'cover') assert.deepEqual(afterDelete.space_record_blob, []);
  });
}

test('wrong scope: every unauthorized caller gets one answer whatever the record state', async () => {
  const { adapter, at, owners, clubs, collection, readers, cleanup } = await bind(world, 'post');
  const author = owners.club, stranger = owners.otherOwner;
  const callers = {
    'no credentials': anonymous(author.pds),
    'grant for another Space': await grant(author, scope(clubs.otherSpace, author, collection, ['read_self', 'delete'])),
    'grant for another collection': await grant(author, scope(clubs.club, author, 'com.example.tvclub.cover', ['read_self', 'delete'])),
    'grant without delete': await grant(author, scope(clubs.club, author, collection, ['read_self', 'create', 'update'])),
    'another owner with delete in this Space': await grant(stranger, scope(clubs.club, stranger, collection, ['read_self', 'delete'])),
  };
  const answers = Object.fromEntries(Object.keys(callers).map(name => [name, []]));
  let genuine;
  async function probe(state, current) {
    for (const [name, client] of Object.entries(callers)) {
      for (const version of [genuine?.revision ?? '3aaaaaaaaaaaa', current?.revision ?? '3zzzzzzzzzzzz']) {
        const single = await outcome(removeIfVersion(client, at.club, version, genuine?.recordCid));
        const batch = await outcome(client.post('com.atproto.space.deleteRecordsIfVersion', {
          space: at.club.space, repo: at.club.repo,
          deletes: [{ collection, rkey: at.club.rkey, expectedVersion: version }],
        }));
        assert.ok([401, 403].includes(single.status), `${name} / ${state}: ${single.status}`);
        assert.deepEqual(batch, single);
        answers[name].push(JSON.stringify(single));
      }
    }
    assert.deepEqual(await adapter.read('club'), current);
  }
  await probe('never existed', null);
  await adapter.put('club', post('First'));
  genuine = await adapter.read('club');
  await probe('matching', genuine);
  await adapter.put('club', post('Second'));
  await probe('changed', await adapter.read('club'));
  await adapter.put('club', post('First'));
  const restored = await adapter.read('club');
  assert.equal(restored.recordCid, genuine.recordCid);
  await probe('identical recreation', restored);
  await adapter.eraseAsWriter('club');
  await probe('deleted', null);
  for (const [name, seen] of Object.entries(answers)) {
    assert.equal(new Set(seen).size, 1, `${name} could tell record states apart`);
  }
  // The authorized grant does see the difference, so the probes above were live.
  await adapter.put('club', post('Second'));
  assert.deepEqual(await outcome(removeIfVersion(cleanup, at.club, genuine.revision)), conflict);
  // A mixed batch is refused as a whole before storage is read: one entry outside the grant.
  await adapter.put('club', post('First'));
  const now = await adapter.read('club');
  const mixed = await outcome(cleanup.post('com.atproto.space.deleteRecordsIfVersion', {
    space: at.club.space, repo: at.club.repo, deletes: [
      { collection, rkey: at.club.rkey, expectedVersion: now.revision },
      { collection: 'com.example.tvclub.cover', rkey: 'cover', expectedVersion: now.revision },
    ],
  }));
  assert.equal(mixed.status, 403);
  assert.deepEqual(await adapter.read('club'), now);
  void readers;
});

test('absent: confirmed absence is a success that can be retried, and deletes nothing else', async () => {
  const { adapter, at, cleanup, owners, clubs, collection } = await bind(world, 'post');
  const never = address(clubs.club, owners.club, collection, 'never-written');
  assert.deepEqual(await outcome(removeIfVersion(cleanup, never, '3aaaaaaaaaaaa')), { status: 200 }); // repo not yet created
  await adapter.put('club', post('Neighbour'));
  const neighbour = await adapter.read('club');
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await outcome(removeIfVersion(cleanup, never, neighbour.revision, neighbour.recordCid)), { status: 200 });
  }
  assert.deepEqual(await adapter.read('club'), neighbour);
  assert.equal(await adapter.remove('club', neighbour), 'ok');
  assert.equal(await adapter.remove('club', neighbour), 'ok');
  assert.equal(await adapter.read('club'), null);
  void at;
});

test('request shape: the condition cannot be omitted, and swapRecord narrows it further', async () => {
  const { adapter, at, cleanup } = await bind(world, 'post');
  await adapter.put('club', post('First'));
  const first = await adapter.read('club');
  await adapter.put('club', post('Second'));
  const second = await adapter.read('club');
  for (const body of [{ ...at.club }, { ...at.club, expectedVersion: '' }, { ...at.club, expectedVersion: 7 }, { ...at.club, swapRecord: second.recordCid }]) {
    const refused = await outcome(cleanup.post('com.atproto.space.deleteRecordIfVersion', body));
    assert.equal(refused.status, 400);
    assert.equal(refused.error, 'InvalidRequest');
  }
  assert.deepEqual(await outcome(removeIfVersion(cleanup, at.club, second.revision, first.recordCid)), conflict); // right version, wrong CID
  assert.deepEqual(await outcome(removeIfVersion(cleanup, at.club, first.revision, second.recordCid)), conflict); // right CID, old version
  assert.deepEqual(await adapter.read('club'), second);
  assert.deepEqual(await outcome(removeIfVersion(cleanup, at.club, second.revision, second.recordCid)), { status: 200 });
  assert.equal(await adapter.read('club'), null);
});

test('batch: one stale entry refuses the whole batch; absent entries are skipped', async () => {
  const { owners, clubs, collection, writers, readers, cleanup } = await bind(world, 'post');
  const author = owners.club, base = { space: clubs.club.uri, repo: author.did };
  const keys = ['one', 'two', 'three', 'keep'];
  const at = rkey => address(clubs.club, author, collection, rkey);
  const write = (rkey, text) => writers.club.post('com.atproto.space.putRecord', { ...at(rkey), record: { $type: collection, ...post(text) }, validate: false });
  for (const rkey of keys) await write(rkey, 'Original ' + rkey);
  const inventory = async () => new Map((await readers.club.get('com.atproto.space.listRecords', { ...base, collection })).records.map(r => [r.rkey, r]));
  const observed = await inventory();
  assert.equal(observed.size, 4);
  // Lost acknowledgement on "two": deleted, then restored with identical bytes.
  await writers.club.post('com.atproto.space.deleteRecord', at('two'));
  await write('two', 'Original two');
  const restored = await inventory();
  assert.equal(restored.get('two').cid, observed.get('two').cid);
  assert.notEqual(restored.get('two').version, observed.get('two').version);
  const deletes = map => ['one', 'two', 'three'].map(rkey => ({ collection, rkey, expectedVersion: map.get(rkey).version, swapRecord: map.get(rkey).cid }));
  const before = await storage(author);
  assert.deepEqual(await outcome(cleanup.post('com.atproto.space.deleteRecordsIfVersion', { ...base, deletes: deletes(observed) })), conflict);
  assert.deepEqual(await storage(author), before, 'entries before and after the stale one were not deleted');
  assert.deepEqual(await inventory(), restored);
  // Duplicate addresses are refused rather than half applied.
  const twice = await outcome(cleanup.post('com.atproto.space.deleteRecordsIfVersion', { ...base, deletes: [...deletes(restored), deletes(restored)[0]] }));
  assert.equal(twice.status, 400);
  assert.deepEqual(await inventory(), restored);
  // Fresh inventory, plus an address already absent.
  const fresh = [...deletes(restored), { collection, rkey: 'gone', expectedVersion: restored.get('one').version }];
  assert.deepEqual(await outcome(cleanup.post('com.atproto.space.deleteRecordsIfVersion', { ...base, deletes: fresh })), { status: 200 });
  assert.deepEqual([...(await inventory()).keys()], ['keep']);
  assert.deepEqual(await outcome(cleanup.post('com.atproto.space.deleteRecordsIfVersion', { ...base, deletes: fresh })), { status: 200 }); // retry
  assert.deepEqual((await inventory()).get('keep'), observed.get('keep'));
});

test('race: a conditional delete sent together with a writer never removes a write it did not observe', async () => {
  const { adapter, at, writers, readers, cleanup, collection } = await bind(world, 'post');
  const tally = {};
  const count = key => { tally[key] = (tally[key] ?? 0) + 1; };
  const rounds = Number(process.env.RACE_ROUNDS ?? 60);
  for (let i = 0; i < rounds; i++) {
    const original = post('Original');
    await adapter.put('club', original);
    const seen = await adapter.read('club');
    const mode = ['edit', 'identical recreation'][i % 2];
    const record = { $type: collection, ...(mode === 'edit' ? post('Edit ' + i) : original) };
    // Recreation: the writer has already deleted; its restore races the cleanup request.
    if (mode !== 'edit') await writers.club.post('com.atproto.space.deleteRecord', at.club);
    const write = () => writers.club.post('com.atproto.space.putRecord', { ...at.club, record, validate: false });
    const clean = () => outcome(removeIfVersion(cleanup, at.club, seen.revision, seen.recordCid));
    let result;
    if (i % 4 < 2) [result] = await Promise.all([clean(), write()]);
    else [, result] = await Promise.all([write(), clean()]);
    assert.ok(result.status === 200 || (result.status === 400 && result.error === 'InvalidSwap'), JSON.stringify(result));
    // The writer's request succeeded, so its write is the latest intent: it must be there.
    const final = await getRecord(readers.club, at.club);
    assert.ok(final, `${mode}: the writer's record was removed (cleanup answered ${result.status})`);
    assert.notEqual(final.version, seen.revision);
    assert.equal(final.value.text, mode === 'edit' ? 'Edit ' + i : 'Original');
    count(`${mode}: cleanup ${result.status === 200 ? 'ok' : 'conflict'}`);
    await adapter.eraseAsWriter('club');
  }
  console.log('race outcomes', JSON.stringify(tally));
});

test('Space deleted and recreated under the same key: an old version does not match the new record', async () => {
  const { adapter, clubs, host } = await bind(world, 'cover');
  const cover = { bytes: Buffer.from('synthetic-cover'), alt: 'Sky', version: 'v1' };
  await adapter.put('club', cover);
  const old = await adapter.read('club');
  await host.full.post('com.atproto.space.deleteSpace', { space: clubs.club.uri });
  const recreated = await outcome(host.full.post('com.atproto.space.createSpace', {
    spaceType: clubs.club.uri.split('/').at(-2), skey: clubs.club.skey,
    policy: { $type: 'com.atproto.memberspace.policy', publicRead: false, publicWrite: false, publishMembers: false },
  }));
  console.log('recreate after deleteSpace', JSON.stringify(recreated));
  assert.equal(recreated.status, 200, 'the pinned PDS must recreate the Space before testing the stale delete');
  assert.equal(await adapter.remove('club', old), 'ok'); // absent in the new Space
  await adapter.put('club', cover);
  const current = await adapter.read('club');
  assert.equal(current.recordCid, old.recordCid);
  assert.notEqual(current.revision, old.revision);
  assert.ok(current.revision > old.revision);
  assert.equal(await adapter.remove('club', old), 'conflict');
  assert.deepEqual(await adapter.read('club'), current);
});

test('control: the unconditional methods are unchanged and still unsafe for cleanup', async () => {
  const { adapter, at, cleanup } = await bind(world, 'post');
  await adapter.put('club', post('First'));
  const old = await adapter.read('club');
  await adapter.put('club', post('Second'));
  // Unknown fields on the old method are ignored. This is why the condition is a new method.
  await cleanup.post('com.atproto.space.deleteRecord', { ...at.club, expectedVersion: old.revision, swapRecord: old.recordCid });
  assert.equal(await adapter.read('club'), null);
});
