import assert from 'node:assert/strict';
import sharp from 'sharp';

// Provider test adapter only. See covers.md for the three disposable locations,
// independent writers and normalized results. No RPC or credentials live here.
export async function checkConditionalDelete({ put, read, remove }) {
  const image = background => sharp({ create: { width: 8, height: 8, channels: 3, background } }).jpeg().toBuffer();
  const blue = await image('blue');
  const gold = await image('gold');

  async function save(location, bytes, alt) {
    await put(location, bytes, alt);
    const saved = await read(location);
    assert.ok(typeof saved?.recordCid === 'string' && saved.recordCid);
    assert.ok(typeof saved.version === 'string' && saved.version);
    assert.equal(saved.alt, alt);
    assert.deepEqual(saved.bytes, bytes);
    return saved;
  }

  const first = await save('club', blue, 'Sky');
  const neighbors = ['otherSpace', 'otherOwner'];
  for (const location of neighbors) {
    // The same denial must cover absent, matching and mismatched records.
    assert.equal(await read(location), null);
    assert.equal(await remove(location, first.recordCid), 'denied');
    const neighbor = await save(location, blue, 'Sky');
    assert.equal(neighbor.version, first.version);
    assert.equal(neighbor.recordCid, first.recordCid);
    assert.equal(await remove(location, first.recordCid), 'denied');
    assert.deepEqual(await read(location), neighbor);
  }
  assert.deepEqual(await read('club'), first);

  // Replace the bytes after the cleanup client has saved its expected CID.
  const replacement = await save('club', gold, 'Sky');
  assert.equal(replacement.version, first.version);
  assert.notEqual(replacement.recordCid, first.recordCid);
  for (const location of neighbors) {
    assert.equal(await remove(location, replacement.recordCid), 'denied');
    assert.deepEqual(await read(location), first);
  }
  assert.equal(await remove('club', first.recordCid), 'conflict');
  assert.deepEqual(await read('club'), replacement);

  // A blob CID alone cannot detect a description-only change.
  const edited = await save('club', gold, 'Sunset');
  assert.equal(edited.version, first.version);
  assert.notEqual(edited.recordCid, replacement.recordCid);
  assert.equal(await remove('club', replacement.recordCid), 'conflict');
  assert.deepEqual(await read('club'), edited);

  assert.equal(await remove('club', edited.recordCid), 'ok');
  assert.equal(await read('club'), null);
  assert.equal(await remove('club', edited.recordCid), 'ok');
  assert.equal(await read('club'), null);

  // Discard the acknowledgement of a committed delete. Another writer reuses
  // the address before the old client retries with its original record CID.
  const old = await save('club', blue, 'Sky');
  assert.equal(old.version, first.version);
  await remove('club', old.recordCid);
  assert.equal(await read('club'), null);
  const current = await save('club', gold, 'Sky');
  assert.equal(current.version, first.version);
  assert.notEqual(current.recordCid, old.recordCid);
  assert.equal(await remove('club', old.recordCid), 'conflict');
  assert.deepEqual(await read('club'), current);
  for (const location of neighbors) assert.deepEqual(await read(location), first);
}
