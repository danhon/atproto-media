// Operate on a private SQLite backup. Only counts may leave this process.
import { DatabaseSync } from 'node:sqlite';
import { cidForRawBytes } from '@atproto/lex';
import { verifyReference } from '../src/club-cover-pds.mjs';
import { coverSnapshotDigest } from '../src/club-cover-publication.mjs';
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

async function inventory(db, { collectUploads = false, baseline } = {}) {
  const counts = {
    clubs: 0, noUpload: 0, privateUploads: 0, unlistedUploads: 0, incomplete: 0,
    pdsReferences: 0, publicRenditions: 0, pendingMemberChecks: 0, pendingPublicRemovals: 0,
  };
  // One snapshot including original, every ready club and unassociated appearance
  // rows. Do not silently lose an upload because its host can no longer sign in.
  db.exec('BEGIN');
  const ready = new Map([[clubPath, 'original']]);
  const current = db.prepare('SELECT key, value FROM kv WHERE namespace = ? AND (expires IS NULL OR expires > ?)');
  const now = Date.now();
  for (const row of current.iterate('hosted-club', now)) {
    const club = JSON.parse(row.value);
    if (club.status === 'ready') ready.set(row.key, text(club.authority) && text(club.key)
      ? JSON.stringify([club.authority, club.key]) : undefined);
    else if (club.status !== 'pending') throw new Error();
  }
  counts.clubs = ready.size;
  const visibility = new Map();
  for (const row of current.iterate('club-visibility', now)) {
    const settings = JSON.parse(row.value);
    const audience = settings.oauthPath ? 'private' : 'unlisted';
    visibility.set(row.key, { audience: settings.visibility === audience && text(settings.revision) ? audience : 'unknown',
      revision: settings.revision });
  }
  const uploads = new Map();
  const receipt = db.prepare("SELECT value FROM kv WHERE namespace = 'club-cover-decision' AND key = ? AND expires IS NULL");
  if (baseline) {
    counts.baselineUploads = baseline.uploads.size;
    counts.baselineIncomplete = baseline.counts.incomplete;
    counts.migrated = counts.retired = 0;
  }
  for (const { key, value } of current.iterate('club-appearance', now)) {
    const page = JSON.parse(value);
    const { coverKind, cover, publicCover, revision } = page;
    const { audience, revision: visibilityRevision } = visibility.get(key) ?? { audience: 'unlisted', revision: '' };
    const space = ready.get(key);
    const digest = () => coverSnapshotDigest(key, audience === 'private', visibilityRevision, page);
    if (!ready.delete(key) || audience === 'unknown') {
      counts.incomplete++;
      continue;
    } else if (coverKind === 'none' && !cover && !publicCover) {
      counts.noUpload++;
    } else if (!text(revision) || !described(cover)) {
      counts.incomplete++;
      continue;
    } else if (coverKind === 'upload' && text(cover.bytes) && !publicCover) {
      if (audience === 'private') counts.privateUploads++;
      else counts.unlistedUploads++;
      if (collectUploads) uploads.set(key, { digest: digest(), space, alt: cover.alt,
        cid: (await cidForRawBytes(Buffer.from(cover.bytes, 'base64'))).toString() });
      continue;
    } else if (coverKind === 'pds' && reference(cover) && (!publicCover ||
      (audience === 'unlisted' && reference(publicCover) && publicCover.alt === cover.alt &&
        publicCover.cid === cover.cid && publicCover.version !== cover.version))) {
      counts.pdsReferences++;
      if (publicCover) counts.publicRenditions++;
    } else {
      counts.incomplete++;
      continue;
    }
    // An empty slot or even a matching blob cannot establish host approval.
    const prior = baseline?.uploads.get(key);
    if (!prior || !space || prior.space !== space || publicCover) continue;
    const row = receipt.get(key);
    const decision = row && JSON.parse(row.value);
    if (decision?.before !== prior.digest || decision.after !== digest()) continue;
    if (coverKind === 'none') counts.retired++;
    else if (prior.alt === cover.alt && prior.cid === cover.cid) counts.migrated++;
  }
  if (baseline) counts.unresolvedBaseline = counts.baselineUploads - counts.migrated - counts.retired;
  counts.noUpload += ready.size;
  const queue = db.prepare("SELECT value FROM kv WHERE namespace GLOB 'club-cover-removal:*'");
  for (const row of queue.iterate()) {
    const { audience } = JSON.parse(row.value);
    if (audience === 'public') counts.pendingPublicRemovals++;
    else if (audience === 'member') counts.pendingMemberChecks++;
    else throw new Error();
  }
  return { counts, uploads };
}

async function snapshot(path, options) {
  if (!path || path === ':memory:') throw new Error();
  const db = new DatabaseSync(path, { readOnly: true });
  try { return await inventory(db, options); }
  finally { db.close(); }
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 1 && !(args.length === 3 && args[0] === '--since')) throw new Error();
  const baseline = args.length === 3 ? await snapshot(args[1], { collectUploads: true }) : undefined;
  const { counts } = await snapshot(args.at(-1), { baseline });
  process.stdout.write(JSON.stringify(counts) + '\n');
  if (counts.privateUploads || counts.unlistedUploads || counts.incomplete || counts.baselineIncomplete || counts.unresolvedBaseline ||
    counts.pendingMemberChecks || counts.pendingPublicRemovals) process.exitCode = 1;
} catch {
  // A SQLite or JSON exception could contain a private path or form value.
  process.stderr.write('Could not inventory covers. Supply readable TV Club SQLite backups as [--since BASELINE] CURRENT.\n');
  process.exitCode = 2;
}
