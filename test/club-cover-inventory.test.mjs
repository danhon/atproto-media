import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cidForLex, cidForRawBytes } from '@atproto/lex';
import sharp from 'sharp';
import { createCoverPublication } from '../src/club-cover-publication.mjs';
import { saveClubAppearance } from '../src/club-appearance.mjs';
import { createClubVisibility, writeClubVisibility } from '../src/club-visibility.mjs';
import { clubPath } from '../src/episode-events.mjs';
import { openStore } from '../src/store.mjs';

const script = fileURLToPath(new URL('../scripts/club-cover-inventory.mjs', import.meta.url));
const secret = 'never-print-this';
const ref = {
  version: randomUUID(), alt: secret,
  cid: (await cidForRawBytes(Buffer.from(secret))).toString(),
  recordCid: (await cidForLex({ alt: secret })).toString(),
};
const upload = { coverKind: 'upload', revision: secret,
  cover: { alt: secret, version: secret, bytes: Buffer.from(secret).toString('base64') } };
function backup(t, fill) {
  const dir = mkdtempSync(join(tmpdir(), 'club-covers-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const path = join(dir, secret + '.sqlite');
  const store = openStore(path);
  try { fill(store); } finally { store.close(); }
  return path;
}

function run(path, status, since) {
  const args = since ? ['--since', since, path] : [path];
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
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

test('reconcile one migration, one explicit retirement and one unreachable host across restarts', async t => {
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const local = { ...upload, title: 'Friday', invitation: 'Join us', skin: 'standard',
    cover: { ...upload.cover, bytes: bytes.toString('base64') } };
  const privateClub = '/clubs/rae';
  const absent = '/clubs/no-answer';
  const baseline = backup(t, store => {
    for (const key of [privateClub, absent]) {
      store.set('hosted-club', key, { status: 'ready', authority: key, key });
      writeClubVisibility(store, key, key === privateClub ? 'private' : 'unlisted');
    }
    for (const key of [clubPath, privateClub, absent]) store.set('club-appearance', key, local);
  });
  // Only copy these fixtures while all SQLite connections are closed.
  const active = baseline + '.active';
  copyFileSync(baseline, active);
  const originalBytes = readFileSync(baseline);
  let store = openStore(active);
  let failReadback = true;
  let now = Date.now();
  let attempts = 0;
  const pds = {
    async write(input) {
      attempts++;
      const target = { ...ref, version: input.version, cid: (await cidForRawBytes(input.bytes)).toString() };
      input.beforeCreate(target);
      if (failReadback) throw new Error('Synthetic readback interruption');
      return target;
    },
    async read() { return bytes; },
    async remove() { throw new Error('Await removal by the owner'); },
  };
  function client(path, host = true) {
    const settings = createClubVisibility(store);
    const { revision, visibility } = settings.read(path);
    return createCoverPublication({ store, path, pds, viewer: host ? path : 'guest', now: () => now,
      privateClub: visibility === 'private', visibilityRevision: revision,
      isCurrent: () => settings.read(path).revision === revision,
      canManage: async () => host, canRead: async () => host });
  }
  const move = new URLSearchParams({ revision: local.revision, coverAction: 'migrate',
    visibilityRevision: createClubVisibility(store).read(privateClub).revision });
  const retire = new URLSearchParams({ coverStorage: 'pds', revision: local.revision,
    title: local.title, invitation: local.invitation, coverMode: 'none' });
  const remove = (key, host) => saveClubAppearance(store, retire, key, () => true, client(key, host));

  assert.equal((await client(privateClub, false).decide(move)).code, 403);
  assert.equal((await remove(clubPath, false)).code, 403);
  assert.equal((await client(privateClub).decide(move)).code, 503);
  assert.deepEqual(store.get('club-appearance', privateClub), local);
  assert.equal(store.get('club-cover-decision', privateClub), undefined);
  assert.equal((await remove(clubPath, true)).code, 200);
  store.close();

  const interrupted = run(active, 1, baseline);
  assert.equal(interrupted.pendingMemberChecks, 1);
  assert.equal(interrupted.retired, 1);
  assert.equal(interrupted.unresolvedBaseline, 2);
  store = openStore(active);
  // After the write deadline a separate owner check reports the abandoned record absent.
  now += 121_000;
  pds.remove = async () => {};
  failReadback = false;
  assert.equal((await client(privateClub).decide(move)).code, 200);
  assert.equal((await client(privateClub).decide(move)).code, 409);
  assert.equal((await remove(clubPath, true)).code, 409);
  assert.equal(attempts, 2);
  const saved = store.get('club-appearance', privateClub);
  assert.equal(saved.cover.alt, local.cover.alt);
  assert.equal(saved.publicCover, undefined);
  assert.equal(await client(privateClub, false).image(saved.cover.version), undefined);
  assert.deepEqual(await client(privateClub).image(saved.cover.version), bytes);
  assert.deepEqual(store.get('club-appearance', absent), local);
  assert.ok(!JSON.stringify(store.get('club-cover-decision', privateClub)).includes(secret));
  store.close();

  const waiting = run(active, 1, baseline);
  assert.equal(waiting.baselineUploads, 3);
  assert.equal(waiting.migrated, 1);
  assert.equal(waiting.retired, 1);
  assert.equal(waiting.unresolvedBaseline, 1);
  assert.equal(waiting.unlistedUploads, 1);
  assert.equal(waiting.pendingMemberChecks, 0);

  store = openStore(active);
  assert.equal((await remove(absent, true)).code, 200);
  store.close();
  const currentBytes = readFileSync(active);
  const complete = run(active, 0, baseline);
  assert.equal(complete.migrated, 1);
  assert.equal(complete.retired, 2);
  assert.equal(complete.unresolvedBaseline, 0);
  assert.deepEqual(run(active, 0, baseline), complete);
  assert.deepEqual(readFileSync(active), currentBytes);
  assert.deepEqual(readFileSync(baseline), originalBytes);

  // Review changes to the description, revision or visibility even if the
  // current snapshot looks clean in isolation.
  const changed = active + '.changed';
  copyFileSync(active, changed);
  store = openStore(changed);
  store.set('club-appearance', privateClub, { ...saved, cover: { ...saved.cover, alt: 'Changed' } });
  writeClubVisibility(store, absent, 'private');
  store.set('club-appearance', clubPath, { ...store.get('club-appearance', clubPath), revision: randomUUID() });
  store.close();
  const stale = run(changed, 1, baseline);
  assert.equal(stale.incomplete, 0);
  assert.equal(stale.unresolvedBaseline, 3);

  // Rehearse a guarded rollback on an isolated copy. Keep the newer edit.
  const rollback = active + '.rollback';
  copyFileSync(active, rollback);
  const prior = new DatabaseSync(baseline, { readOnly: true });
  const restore = JSON.parse(prior.prepare("SELECT value FROM kv WHERE namespace='club-appearance' AND key=?")
    .get(privateClub).value);
  prior.close();
  store = openStore(rollback);
  const retired = store.get('club-appearance', clubPath);
  store.set('club-appearance', clubPath, { ...retired, title: 'New title', revision: randomUUID() });
  assert.equal(store.setIfRevision('club-appearance', clubPath, retired.revision, local), false);
  assert.equal(store.get('club-appearance', clubPath).title, 'New title');
  assert.equal(store.setIfRevision('club-appearance', privateClub, saved.revision,
    { ...restore, revision: randomUUID() }), true);
  assert.equal(store.get('club-appearance', privateClub).cover.alt, local.cover.alt);
  assert.deepEqual(await client(privateClub).image(local.cover.version), bytes);
  assert.equal(await client(privateClub, false).image(local.cover.version), undefined);
  store.close();
  const rolledBack = run(rollback, 1, baseline);
  assert.equal(rolledBack.privateUploads, 1);
  assert.equal(rolledBack.unresolvedBaseline, 2);
  assert.deepEqual(readFileSync(active), currentBytes);
});

test('a missing upload or a matching PDS reference alone cannot resolve a baseline upload', t => {
  const baseline = backup(t, store => store.set('club-appearance', clubPath, upload));
  for (const replacement of [undefined, { revision: 'later', coverKind: 'none' },
    { revision: 'later', coverKind: 'pds', cover: ref }]) {
    const path = backup(t, store => {
      if (replacement) store.set('club-appearance', clubPath, replacement);
    });
    assert.equal(run(path, 1, baseline).unresolvedBaseline, 1);
  }
  const incomplete = backup(t, store => store.set('club-appearance', clubPath, { ...upload, revision: '' }));
  const empty = backup(t, () => {});
  assert.equal(run(empty, 1, incomplete).baselineIncomplete, 1);
  run(empty, 2, baseline + '.missing');
});
