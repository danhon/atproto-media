// Runs against the UNPATCHED pinned PDS (0.7.1): what a client must see on a
// server without the operation, so that cleanup stays pending.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { checkConditionalDelete } from './conditional-delete.mjs';
import { Unsupported, bind } from './adapter.mjs';
import { getRecord, outcome, removeIfVersion, startWorld } from './world.mjs';

let world;
before(async () => { world = await startWorld(); });
after(() => world?.close());
const post = text => ({ topic: 'episode-1', text, subject: 'Opening', createdAt: '2026-12-16T12:00:00.000Z' });

test('unsupported: reads carry no version, both new methods are refused, the record survives', async () => {
  const { adapter, at, readers, cleanup, collection, owners } = await bind(world, 'post');
  await adapter.put('club', post('First'));
  const raw = await getRecord(readers.club, at.club);
  assert.equal(raw.version, undefined);
  const { records } = await readers.club.get('com.atproto.space.listRecords', { space: at.club.space, repo: at.club.repo, collection });
  assert.equal(records[0].version, undefined);
  // The answer depends on the credential, and is not always 501: this PDS treats an
  // unknown method as one to forward, and a Space-scoped grant has no right to that.
  // So a refusal alone cannot be read as "unsupported". The missing version can.
  const batchBody = { space: at.club.space, repo: at.club.repo, deletes: [{ collection, rkey: at.club.rkey, expectedVersion: 'anything' }] };
  const seen = {};
  for (const [name, client] of [['scoped grant', cleanup], ['full session', owners.club.full]]) {
    const single = await outcome(removeIfVersion(client, at.club, 'anything', raw.cid));
    const batch = await outcome(client.post('com.atproto.space.deleteRecordsIfVersion', batchBody));
    assert.notEqual(single.status, 200);
    assert.notEqual(batch.status, 200);
    seen[name] = { single, batch };
  }
  console.log('unsupported answers', JSON.stringify(seen));
  assert.equal(seen['scoped grant'].single.status, 403);
  assert.equal((await getRecord(readers.club, at.club)).cid, raw.cid);
});

for (const kind of ['cover', 'post']) {
  test(`unsupported: the ${kind} qualification checks stop as unsupported instead of passing`, async () => {
    const { adapter, requests } = await bind(world, kind);
    await assert.rejects(checkConditionalDelete(adapter, kind), Unsupported);
    assert.equal(requests.length, 0); // no delete was attempted
  });
}

test('unsupported: adding the condition to the existing method would be silently ignored', async () => {
  const { adapter, at, readers, cleanup } = await bind(world, 'post');
  await adapter.put('club', post('First'));
  const old = await getRecord(readers.club, at.club);
  await adapter.put('club', post('Second'));
  await cleanup.post('com.atproto.space.deleteRecord', { ...at.club, expectedVersion: 'stale', swapRecord: old.cid });
  assert.equal(await getRecord(readers.club, at.club), null); // the later write is gone
});
