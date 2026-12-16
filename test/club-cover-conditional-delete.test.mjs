import assert from 'node:assert/strict';
import test from 'node:test';
import { cidForLex, cidForRawBytes } from '@atproto/lex';
import { checkConditionalDelete } from '../integration/two-pds/conditional-delete.mjs';

// This exercises the qualification checks, not a PDS.
function memory() {
  const rows = new Map();
  const version = '00000000-0000-4000-8000-000000000001';
  return {
    async put(location, bytes, alt) {
      const image = { $type: 'blob', ref: await cidForRawBytes(bytes), mimeType: 'image/jpeg', size: bytes.length };
      const recordCid = (await cidForLex({ image, version, alt })).toString();
      rows.set(location, { recordCid, version, alt, bytes });
    },
    read: location => rows.get(location) ?? null,
    remove(location, expected) {
      if (location !== 'club') return 'denied';
      const saved = rows.get(location);
      if (saved && saved.recordCid !== expected) return 'conflict';
      rows.delete(location);
      return 'ok';
    },
  };
}

test('the conditional deletion contract accepts an isolated in-memory implementation', async () => {
  await checkConditionalDelete(memory());
});

test('the contract requires permission before reporting absence or a version conflict', async () => {
  for (const outcome of ['absent', 'mismatch']) {
    const adapter = memory();
    const { remove, read } = adapter;
    adapter.remove = (location, expected) => {
      const saved = read(location);
      if (outcome === 'absent' && !saved) return 'ok';
      if (outcome === 'mismatch' && saved && saved.recordCid !== expected) return 'conflict';
      return remove(location, expected);
    };
    await assert.rejects(checkConditionalDelete(adapter), assert.AssertionError);
  }
});

test('the contract catches a misleading conflict after a replacement was removed', async () => {
  const adapter = memory();
  const { remove, read } = adapter;
  adapter.remove = (location, expected) => {
    const result = remove(location, expected);
    if (result === 'conflict') remove(location, read(location).recordCid);
    return result;
  };
  await assert.rejects(checkConditionalDelete(adapter), assert.AssertionError);
});

test('the contract catches a lost-response retry that removes a new record', async () => {
  const adapter = memory();
  const { remove, read } = adapter;
  let removed;
  adapter.remove = (location, expected) => {
    const current = read(location);
    if (current && expected === removed) return remove(location, current.recordCid);
    const result = remove(location, expected);
    if (current && result === 'ok') removed = expected;
    return result;
  };
  await assert.rejects(checkConditionalDelete(adapter), assert.AssertionError);
});
