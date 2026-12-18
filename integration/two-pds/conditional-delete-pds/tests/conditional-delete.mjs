import assert from 'node:assert/strict';
import sharp from 'sharp';

// Test adapter only. The provider must supply the revision and compare it in
// the delete transaction. See conditional-delete.md for fixture requirements.
async function examples(kind) {
  if (kind === 'post') {
    const post = { topic: 'episode-1', text: 'First', subject: 'Opening', createdAt: '2026-12-16T12:00:00.000Z' };
    const edited = { ...post, text: 'Second' };
    return [post, edited, { ...edited, subject: 'Updated title' }];
  }
  assert.equal(kind, 'cover');
  const image = background => sharp({ create: { width: 8, height: 8, channels: 3, background } }).jpeg().toBuffer();
  const cover = { bytes: await image('blue'), alt: 'Sky', version: '00000000-0000-4000-8000-000000000001' };
  const edited = { ...cover, bytes: await image('gold') };
  return [cover, edited, { ...edited, alt: 'Sunset' }];
}

export async function checkConditionalDelete({ put, read, remove, eraseAsWriter }, kind) {
  const [initial, changed, renamed] = await examples(kind);
  async function save(location, value) {
    await put(location, value);
    const saved = await read(location);
    assert.ok(typeof saved?.recordCid === 'string' && saved.recordCid);
    assert.ok(typeof saved.revision === 'string' && saved.revision);
    assert.deepEqual(saved.value, value);
    return saved;
  }
  const attempt = (location, { recordCid, revision }) => remove(location, { recordCid, revision });
  async function denied(location, expected) {
    const before = await read(location);
    assert.equal(await attempt(location, expected), 'denied');
    assert.deepEqual(await read(location), before);
  }
  // A different Space may have advanced the same owner's repository revision.
  // Compare the contents of controls without adopting a new delete condition.
  async function unchanged(location, expected) {
    const current = await read(location);
    assert.equal(current?.recordCid, expected.recordCid);
    assert.deepEqual(current.value, expected.value);
  }
  const absent = async expected => {
    assert.equal(await attempt('club', expected), 'ok');
    assert.equal(await read('club'), null);
  };
  const preserve = async (old, current, context) => {
    assert.equal(await attempt('club', old), 'conflict', context);
    assert.deepEqual(await read('club'), current);
  };

  const first = await save('club', initial);
  const controls = new Map();
  for (const location of ['otherSpace', 'otherOwner']) {
    assert.equal(await read(location), null);
    await denied(location, first);
    const neighbor = await save(location, initial);
    assert.equal(neighbor.recordCid, first.recordCid);
    await denied(location, neighbor);
    // An unauthorized caller must not learn whether an earlier version of
    // identical content is still current, even with a genuine old revision.
    await save(location, changed);
    const restored = await save(location, initial);
    assert.equal(restored.recordCid, neighbor.recordCid);
    assert.notEqual(restored.revision, neighbor.revision);
    await denied(location, neighbor);
    controls.set(location, restored);
  }
  await unchanged('club', first);

  const replacement = await save('club', changed);
  assert.notEqual(replacement.recordCid, first.recordCid);
  for (const [location, neighbor] of controls) {
    await denied(location, replacement);
    await unchanged(location, neighbor);
  }
  await preserve(first, replacement);

  // Description or title only. The image bytes or message text stay unchanged.
  const edited = await save('club', renamed);
  assert.notEqual(edited.recordCid, replacement.recordCid);
  await preserve(replacement, edited);
  await absent(edited);
  await absent(edited);

  // Discard the acknowledgement, verify absence independently, then recreate
  // at the same address. Even the timestamp stays identical on the second run.
  for (const value of [changed, initial]) {
    const old = await save('club', initial);
    await attempt('club', old);
    assert.equal(await read('club'), null);
    const current = await save('club', value);
    assert.equal(current.recordCid === old.recordCid, value === initial);
    assert.notEqual(current.revision, old.revision);
    await preserve(old, current, value === initial
      ? `${kind}: identical recreation after lost acknowledgement`
      : `${kind}: different recreation after lost acknowledgement`);
    await absent(current);
  }
  // The independent writer may replace the record before the first cleanup
  // request reaches the provider. No previous delete receipt can protect it.
  const observed = await save('club', initial);
  await eraseAsWriter('club');
  assert.equal(await read('club'), null);
  const restored = await save('club', initial);
  assert.equal(restored.recordCid, observed.recordCid);
  assert.notEqual(restored.revision, observed.revision);
  await preserve(observed, restored);
  await absent(restored);
  for (const [location, neighbor] of controls) await unchanged(location, neighbor);
}
