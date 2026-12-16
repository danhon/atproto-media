import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cidForLex, cidForRawBytes } from '@atproto/lex';
import { clubPath } from '../src/episode-events.mjs';
import { openStore } from '../src/store.mjs';

const script = fileURLToPath(new URL('../scripts/club-cover-inventory.mjs', import.meta.url));
const secret = 'never-print-this';
const ref = {
  version: randomUUID(), alt: secret,
  cid: (await cidForRawBytes(Buffer.from(secret))).toString(),
  recordCid: (await cidForLex({ alt: secret })).toString(),
};
const upload = { coverKind: 'upload', revision: secret, cover: { alt: secret, version: secret, bytes: secret } };
function backup(t, fill) {
  const dir = mkdtempSync(join(tmpdir(), 'club-covers-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const path = join(dir, secret + '.sqlite');
  const store = openStore(path);
  try { fill(store); } finally { store.close(); }
  return path;
}

function run(path, status) {
  const result = spawnSync(process.execPath, [script, path], { encoding: 'utf8' });
  assert.ok(!result.stdout.includes(secret) && !result.stderr.includes(secret));
  assert.equal(result.status, status);
  if (status === 2) {
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Could not inventory/);
  } else return JSON.parse(result.stdout);
}

test('inventory reports only aggregate counts from one read-only snapshot including every ready club', t => {
  const path = backup(t, store => {
    store.set('club-appearance', clubPath, upload);
    for (let i = 0; i < 55; i++) store.set('hosted-club', secret + i, { status: 'ready', title: secret });
    store.set('hosted-club', 'pending', { status: 'pending' });
    store.set('club-appearance', secret + 1, upload);
    store.set('club-visibility', secret + 1, { visibility: 'private', oauthPath: secret, revision: secret });
    store.set('club-appearance', secret + 2, { coverKind: 'none', revision: secret });
    store.set('club-appearance', secret + 3, { ...upload, revision: '' });
    store.set('club-appearance', secret + 4, { ...upload, cover: { ...upload.cover, alt: '' } });
    store.set('club-appearance', secret + 5, { ...upload, coverKind: 'pds', cover: ref, publicCover: { ...ref, version: randomUUID() } });
    store.set('club-appearance', secret + 6, { ...upload, coverKind: 'pds', cover: upload.cover });
    store.set('club-appearance', 'orphan', upload);
    store.set('club-cover-removal:' + clubPath, 'pending', { audience: 'public', ref });
    store.set('club-cover-removal:' + secret, 'pending', { audience: 'member', ref });
  });
  const before = readFileSync(path);
  const counts = run(path, 1);
  assert.deepEqual(counts, { clubs: 56, noUpload: 50, privateUploads: 1, unlistedUploads: 1, incomplete: 4,
    pdsReferences: 1, publicRenditions: 1, pendingMemberChecks: 1, pendingPublicRemovals: 1 });
  assert.deepEqual(readFileSync(path), before);
});

test('inventories without active uploads distinguish PDS references from confirmed migration', t => {
  const path = backup(t, store => store.set('club-appearance', clubPath, { revision: secret, coverKind: 'pds', cover: ref }));
  const counts = run(path, 0);
  assert.equal(counts.pdsReferences, 1);
  assert.equal(counts.noUpload, 0);
});

test('unusable member and public PDS references prevent a clean inventory', t => {
  const path = backup(t, store => {
    const bad = [{ version: secret }, { cid: ref.recordCid }, { recordCid: ref.cid }];
    for (const [i, change] of bad.entries()) {
      store.set('hosted-club', secret + i, { status: 'ready' });
      store.set('club-appearance', secret + i, { revision: secret, coverKind: 'pds', cover: { ...ref, ...change } });
    }
    store.set('club-appearance', clubPath, { revision: secret, coverKind: 'pds', cover: ref,
      publicCover: { ...ref, version: randomUUID(), recordCid: secret } });
  });
  const counts = run(path, 1);
  assert.equal(counts.incomplete, 4);
  assert.equal(counts.pdsReferences, 0);
  assert.equal(counts.publicRenditions, 0);
});

test('missing backups and invalid JSON fail privately without creating a database or emitting partial counts', t => {
  const path = backup(t, store => store.set('club-appearance', clubPath, upload));
  run(path + '.missing', 2);
  assert.equal(existsSync(path + '.missing'), false);
  const db = new DatabaseSync(path);
  db.prepare("UPDATE kv SET value = ? WHERE namespace = 'club-appearance'").run(secret);
  db.close();
  run(path, 2);
});
