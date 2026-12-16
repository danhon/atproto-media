// Operate on a private SQLite backup. Only counts may leave this process.
import { DatabaseSync } from 'node:sqlite';
import { verifyReference } from '../src/club-cover-pds.mjs';
import { clubPath } from '../src/episode-events.mjs';

const text = value => typeof value === 'string' && value.trim().length > 0;
const described = cover => text(cover?.alt) && cover.alt.length <= 160 && text(cover.version);
function reference(cover) {
  if (!text(cover?.version) || !text(cover.cid) || !text(cover.recordCid) || 'bytes' in cover) return false;
  try {
    verifyReference(cover);
    return true;
  } catch {
    return false;
  }
}

function inventory(db) {
  const counts = {
    clubs: 0, noUpload: 0, privateUploads: 0, unlistedUploads: 0, incomplete: 0,
    pdsReferences: 0, publicRenditions: 0, pendingMemberChecks: 0, pendingPublicRemovals: 0,
  };
  // One snapshot including original, every ready club and unassociated appearance
  // rows. Do not silently lose an upload because its host can no longer sign in.
  db.exec('BEGIN');
  const ready = new Set([clubPath]);
  const current = db.prepare('SELECT key, value FROM kv WHERE namespace = ? AND (expires IS NULL OR expires > ?)');
  const now = Date.now();
  for (const row of current.iterate('hosted-club', now)) {
    const club = JSON.parse(row.value);
    if (club.status === 'ready') ready.add(row.key);
    else if (club.status !== 'pending') throw new Error();
  }
  counts.clubs = ready.size;
  const visibility = new Map();
  for (const row of current.iterate('club-visibility', now)) {
    const settings = JSON.parse(row.value);
    const audience = settings.oauthPath ? 'private' : 'unlisted';
    visibility.set(row.key, settings.visibility === audience ? audience : 'unknown');
  }
  for (const { key, value } of current.iterate('club-appearance', now)) {
    const { coverKind, cover, publicCover, revision } = JSON.parse(value);
    const audience = visibility.get(key) ?? 'unlisted';
    if (!ready.delete(key) || audience === 'unknown') {
      counts.incomplete++;
    } else if (coverKind === 'none' && !cover && !publicCover) {
      counts.noUpload++;
    } else if (!text(revision) || !described(cover)) {
      counts.incomplete++;
    } else if (coverKind === 'upload' && text(cover.bytes) && !publicCover) {
      if (audience === 'private') counts.privateUploads++;
      else counts.unlistedUploads++;
    } else if (coverKind === 'pds' && reference(cover) && (!publicCover ||
      (audience === 'unlisted' && reference(publicCover) && publicCover.alt === cover.alt &&
        publicCover.cid === cover.cid && publicCover.version !== cover.version))) {
      counts.pdsReferences++;
      if (publicCover) counts.publicRenditions++;
    } else {
      counts.incomplete++;
    }
  }
  counts.noUpload += ready.size;
  const queue = db.prepare("SELECT value FROM kv WHERE namespace GLOB 'club-cover-removal:*'");
  for (const row of queue.iterate()) {
    const { audience } = JSON.parse(row.value);
    if (audience === 'public') counts.pendingPublicRemovals++;
    else if (audience === 'member') counts.pendingMemberChecks++;
    else throw new Error();
  }
  return counts;
}

let db;
try {
  if (process.argv.length !== 3 || !process.argv[2] || process.argv[2] === ':memory:') throw new Error();
  db = new DatabaseSync(process.argv[2], { readOnly: true });
  const counts = inventory(db);
  process.stdout.write(JSON.stringify(counts) + '\n');
  if (counts.privateUploads || counts.unlistedUploads || counts.incomplete ||
    counts.pendingMemberChecks || counts.pendingPublicRemovals) process.exitCode = 1;
} catch {
  // A SQLite or JSON exception could contain a private path or form value.
  process.stderr.write('Could not inventory covers. Supply one readable TV Club SQLite backup.\n');
  process.exitCode = 2;
} finally {
  db?.close();
}
