// Observe the documented address-only API using one disposable PDS.
// No real accounts, external services or application code.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { TestNetworkNoAppView } from '@atproto/dev-env';

let stage = 'isolation';
async function reproduce(pds) {
  stage = 'synthetic owner and two sessions';
  const writer = pds.getAgent();
  const cleanup = pds.getAgent();
  const handle = 'rowan.test';
  const password = randomUUID();
  await writer.createAccount({ handle, password, email: 'rowan@example.test' });
  await cleanup.login({ identifier: handle, password });
  const repo = writer.assertDid;
  assert.equal(cleanup.assertDid, repo);
  stage = 'create personal Space';
  const a = writer.com.atproto.space;
  const b = cleanup.com.atproto.space;
  const { data: { space } } = await a.createSpace({
    spaceType: 'com.example.notes', skey: 'one', policy: { $type: 'com.atproto.personalspace.policy' },
  });
  const collection = 'com.example.note';
  const note = text => ({ $type: collection, text });
  const address = rkey => ({ space, repo, collection, rkey });
  const create = async (at, record) => (await a.createRecord({ ...at, record, validate: false })).data;
  const read = async (client, at) => (await client.getRecord(at)).data;
  const absent = at => assert.rejects(read(a, at), e => e.status === 400 && e.error === 'RecordNotFound');

  const control = address('control');
  const kept = await create(control, note('Keep'));

  for (const mode of ['edit', 'changed-recreation', 'identical-recreation', 'restored-before-first-delete']) {
    stage = mode;
    const restoredByWriter = mode === 'restored-before-first-delete';
    const identical = mode === 'identical-recreation' || restoredByWriter;
    const at = address(mode);
    const original = note('Original');
    const first = await create(at, original);
    const saved = await read(b, at);
    assert.equal(saved.uri, first.uri);
    assert.equal(saved.cid, first.cid);
    const remove = () => b.deleteRecord(at);

    if (mode === 'edit') {
      await a.putRecord({ ...at, record: note('Edited'), validate: false });
    } else {
      if (restoredByWriter) {
        // Cleanup has only read the record. Even disabling retries cannot help here.
        await a.deleteRecord(at);
      } else {
        await remove(); // Ignore the acknowledgement as if it were lost.
      }
      await absent(at);
      await create(at, identical ? original : note('Replacement'));
    }

    const current = await read(a, at);
    assert.equal(current.uri, saved.uri);
    assert.equal(current.cid === saved.cid, identical);
    await remove(); // Delayed first request, or a retry after recreation.
    await absent(at);
    assert.equal((await read(a, control)).cid, kept.cid);
    console.log([mode, identical ? 'same CID' : 'different CID', 'later write removed'].join(' | '));
  }
}

try {
  assert.ok(Object.values(networkInterfaces()).flat().every(i => i.internal), 'Use --network none');
  stage = 'local network startup';
  const net = await TestNetworkNoAppView.create();
  try {
    await reproduce(net.pds);
  } finally {
    await net.close();
  }
  console.log('Reproduced all four cases. Control preserved. Network closed.');
} catch (error) {
  // Never print session data, response bodies or fixture content.
  const line = error.stack?.match(/repro\.mjs:\d+:\d+/)?.[0];
  console.error('Failed at', stage, line, error.name, error.status ?? '', error.error ?? '');
  process.exitCode = 1;
}
