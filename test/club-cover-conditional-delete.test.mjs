import assert from 'node:assert/strict';
import test from 'node:test';
import { cidForLex, cidForRawBytes } from '@atproto/lex';
import { checkConditionalDelete } from '../integration/two-pds/conditional-delete.mjs';

// Exercise the qualification checks with a model, without any provider calls.
function memory(repositoryWide = false, deleteDespiteDenial = false) {
  const rows = new Map();
  let sequence = 0;
  const revisions = new Map();
  const owner = location => location === 'otherOwner' ? 'other' : 'author';
  function read(location) {
    const row = rows.get(location);
    if (!row) return null;
    return repositoryWide ? { ...row, revision: revisions.get(owner(location)) } : row;
  }
  return {
    async put(location, value) {
      const record = value.bytes
        ? { image: { $type: 'blob', ref: await cidForRawBytes(value.bytes), mimeType: 'image/jpeg', size: value.bytes.length },
            version: value.version, alt: value.alt }
        : value;
      const recordCid = (await cidForLex(record)).toString();
      const revision = String(++sequence);
      revisions.set(owner(location), revision);
      rows.set(location, { recordCid, revision, value });
    },
    read,
    eraseAsWriter(location) {
      assert.ok(rows.delete(location));
      revisions.set(owner(location), String(++sequence));
    },
    remove(location, expected) {
      const saved = read(location);
      if (location !== 'club') {
        if (deleteDespiteDenial && saved?.revision === expected.revision) rows.delete(location);
        return 'denied';
      }
      if (saved && (saved.recordCid !== expected.recordCid || saved.revision !== expected.revision)) return 'conflict';
      if (rows.delete(location)) revisions.set(owner(location), String(++sequence));
      return 'ok';
    },
  };
}

for (const kind of ['cover', 'post']) {
  test(kind + ' conditional deletion accepts an isolated in-memory implementation', async () => {
    await checkConditionalDelete(memory(), kind);
  });

  test(kind + ' contract allows repository revisions shared across Spaces', async () => {
    await checkConditionalDelete(memory(true), kind);
  });

  test(kind + ' contract checks the record immediately after a denied matching deletion', async () => {
    await assert.rejects(checkConditionalDelete(memory(false, true), kind), assert.AssertionError);
  });

  test(kind + ' deletion requires permission before reporting absence or a version conflict', async () => {
    for (const outcome of ['absent', 'mismatch', 'stale revision']) {
      const adapter = memory();
      const { remove, read } = adapter;
      adapter.remove = (location, expected) => {
        const saved = read(location);
        if (outcome === 'absent' && !saved) return 'ok';
        if (outcome === 'mismatch' && saved && saved.recordCid !== expected.recordCid) return 'conflict';
        if (outcome === 'stale revision' && saved?.recordCid === expected.recordCid
          && saved.revision !== expected.revision) return 'conflict';
        return remove(location, expected);
      };
      await assert.rejects(checkConditionalDelete(adapter, kind), assert.AssertionError);
    }
  });

  test(kind + ' contract catches a misleading conflict after a replacement was removed', async () => {
    const adapter = memory();
    const { remove, read } = adapter;
    adapter.remove = (location, expected) => {
      const result = remove(location, expected);
      if (result === 'conflict') remove(location, read(location));
      return result;
    };
    await assert.rejects(checkConditionalDelete(adapter, kind), assert.AssertionError);
  });

  test(kind + ' contract catches a lost-response retry that removes a new record', async () => {
    const adapter = memory();
    const { remove, read } = adapter;
    let removed;
    adapter.remove = (location, expected) => {
      const current = read(location);
      if (current && expected.revision === removed) return remove(location, current);
      const result = remove(location, expected);
      if (current && result === 'ok') removed = expected.revision;
      return result;
    };
    await assert.rejects(checkConditionalDelete(adapter, kind), assert.AssertionError);
  });

  test(kind + ' contract rejects CID-only deletion of an identical recreation', async () => {
    const adapter = memory();
    const { remove, read } = adapter;
    let repeated = false;
    adapter.remove = (location, expected) => {
      const saved = read(location);
      if (location === 'club' && saved?.recordCid === expected.recordCid && saved.revision !== expected.revision) {
        repeated = true;
        return remove(location, saved);
      }
      return remove(location, expected);
    };
    await assert.rejects(checkConditionalDelete(adapter, kind), assert.AssertionError);
    assert.equal(repeated, true);
  });

  test(kind + ' contract rejects a CID check with perfect replay detection but no first-request protection', async () => {
    const adapter = memory();
    const { remove, read } = adapter;
    const spent = new Set();
    adapter.remove = (location, expected) => {
      const current = read(location);
      if (location !== 'club' || !current || current.recordCid !== expected.recordCid) {
        return remove(location, expected);
      }
      if (spent.has(expected.revision)) return 'conflict';
      spent.add(expected.revision);
      return remove(location, current);
    };
    await assert.rejects(checkConditionalDelete(adapter, kind), assert.AssertionError);
  });
}
