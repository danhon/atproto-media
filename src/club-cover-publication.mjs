import { createHash, randomUUID } from 'node:crypto';
import { readClubAppearance } from './club-appearance.mjs';

const namespace = 'club-appearance';
const queue = path => 'club-cover-removal:' + path;
const conflict = { code: 409, error: 'The club page changed. Review the saved cover and try again.' };
const denied = { code: 403, error: 'Renew Space management before changing club artwork.' };
const failed = { code: 503, error: 'Could not verify the new cover on your PDS. The saved page is unchanged.' };

// Bind the operator's two private backups to the exact host decision. Neither
// the retired bytes nor the description belong in the receipt.
export function coverSnapshotDigest(path, privateClub, visibilityRevision, appearance) {
  const { revision, coverKind, cover } = appearance;
  return createHash('sha256').update(JSON.stringify([
    path, privateClub, visibilityRevision, revision, coverKind,
    cover?.version, cover?.alt, cover?.cid, cover?.recordCid,
  ])).update(cover?.bytes ?? '').digest('hex');
}

function retire(store, path, ref, audience) {
  if (ref) store.set(queue(path), ref.version, { ref, audience });
}

// Run inside the visibility change transaction, even if PDS access is disabled.
export function withdrawClubCover(store, path) {
  const current = store.get(namespace, path);
  if (!current?.publicCover) return;
  retire(store, path, current.publicCover, 'public');
  store.set(namespace, path, { ...current, publicCover: undefined, revision: randomUUID() });
}

export function createCoverPublication({ store, path, pds, viewer, privateClub, visibilityRevision = '',
  isCurrent, canRead, canManage, now = Date.now }) {
  const read = () => readClubAppearance(store, path);
  const pending = queue(path);

  // Only these two projections can supply URLs to a rendered page.
  function page(appearance, member) {
    if (appearance.coverKind !== 'pds' && !(pds && appearance.coverKind === 'upload')) return appearance;
    const approved = pds && !privateClub ? appearance.publicCover : undefined;
    const visible = pds && member ? appearance.cover : approved;
    return { ...appearance, cover: visible, publicCover: approved, coverKind: visible ? 'pds' : 'none' };
  }

  async function image(version) {
    const current = read();
    if (!version || !current.cover) return;
    const share = !privateClub && current.publicCover?.version === version;
    if (!share && current.cover.version !== version) return;
    if (!pds && current.coverKind === 'upload') return Buffer.from(current.cover.bytes, 'base64');
    if (!pds) return;
    try {
      if (!share && !await canRead()) return;
      const bytes = share ? await pds.readPublic(current.publicCover) : current.coverKind === 'upload'
        ? Buffer.from(current.cover.bytes, 'base64') : await pds.read(viewer, current.cover);
      if (!share && !await canRead()) return;
      if (isCurrent() && read().revision === current.revision) return bytes;
    } catch { /* A missing or unverifiable image leaves the Discussion readable. */ }
  }

  // Journal each new key before creating its record. An interrupted write
  // can then be removed without deleting the current or a newer publication.
  const due = item => !(item.preparingUntil > now());
  async function retry(unchanged = () => true) {
    if (!pds) return false;
    // Rotate failed attempts so an unreachable record cannot starve older work.
    const batch = store.list(pending, -1).filter(due)
      .sort((a, b) => (a.attempted ?? 0) - (b.attempted ?? 0) || Number(b.audience === 'public') - Number(a.audience === 'public'))
      .slice(0, 4);
    let attemptedRemoval = false;
    for (const { ref: { version } } of batch) {
      // Another tab can finish a check while this batch waits on the PDS.
      // Only the most recently started check may change the queued record.
      const entry = store.transaction(() => {
        const current = store.get(pending, version);
        const attempted = now();
        if (!current || current.preparingUntil > attempted || !unchanged()) return;
        const attempt = { ...current, attempted, attemptId: randomUUID() };
        store.set(pending, version, attempt);
        return attempt;
      });
      if (!entry) continue;
      attemptedRemoval = true;
      const { ref, audience } = entry;
      try {
        if (audience === 'public') await pds.withdraw(ref);
        else await pds.remove(ref);
        store.transaction(() => {
          if (store.get(pending, version)?.attemptId !== entry.attemptId) return;
          // A create whose response was lost can still land after an immediate
          // absence check. Reconcile again after the write deadline.
          if (entry.confirmAfter > entry.attempted) {
            store.set(pending, version, { ...entry, preparingUntil: entry.confirmAfter });
            return;
          }
          store.delete(pending, version);
          if (audience === 'public' && !read().publicCover) store.set('club-cover-withdrawn', path, true);
        });
      } catch { /* Leave unconfirmed records queued for another check. */ }
    }
    return attemptedRemoval;
  }

  // Editor and submission use the same decision. An upload journal can still
  // be waiting for a write, so it cannot by itself prove local withdrawal.
  function status(current = read()) {
    const items = store.list(pending, -1);
    function removal(audience) {
      const queued = items.filter(item => item.audience === audience);
      if (!queued.length) return;
      return queued.some(item => item.preparingUntil || item.confirmAfter) ? 'pending' : 'remote';
    }
    const publicRemoval = removal('public');
    const memberRemoval = removal('member');
    const withdrawn = !publicRemoval && !current.publicCover && Boolean(store.get('club-cover-withdrawn', path));
    const enabled = Boolean(pds);
    const withdraw = Boolean(current.publicCover);
    return {
      enabled, withdrawn,
      pendingPublic: Boolean(publicRemoval), pendingMember: Boolean(memberRemoval),
      publicRemoval: withdrawn ? 'confirmed' : publicRemoval, memberRemoval,
      actions: {
        withdraw,
        migrate: enabled && !withdraw && current.coverKind === 'upload' && Boolean(current.cover),
        publish: enabled && !withdraw && !privateClub && current.coverKind === 'pds' && Boolean(current.cover),
        retry: enabled && items.some(due),
      },
    };
  }

  async function save(current, next, { action, bytes, alt } = {}) {
    const publishing = action === 'publish';
    const replacing = action === 'migrate' || (!action && next.coverKind === 'pds' &&
      (bytes || current.cover?.alt !== alt || current.coverKind !== 'pds'));
    const expected = current.revision ?? '';
    const unchanged = () => isCurrent() && (read().revision ?? '') === expected;
    if (!unchanged()) return conflict;
    if (!await canManage()) return denied;
    if (!unchanged()) return conflict;
    let prepared;
    try {
      if (publishing || replacing) {
        if (!pds) return failed;
        const audience = publishing ? 'public' : 'member';
        bytes ??= current.coverKind === 'upload' ? Buffer.from(current.cover.bytes, 'base64') : await pds.read(viewer, current.cover);
        if (!unchanged()) return conflict;
        const version = randomUUID();
        const preparingUntil = now() + 120_000;
        const stillCurrent = () => unchanged() && now() < preparingUntil;
        // The upload has produced a verified blob. Persist both expected CIDs
        // before creating the record, even if its response never arrives.
        function beforeCreate(ref) {
          store.transaction(() => {
            if (!stillCurrent() || ref.version !== version || ref.alt !== alt || !ref.cid || !ref.recordCid) {
              throw new Error('Cover changed before publication');
            }
            prepared = { ref, audience, preparingUntil };
            store.set(pending, version, prepared);
          });
        }
        const input = { bytes, alt, version, isCurrent: stillCurrent, beforeCreate };
        const ref = publishing ? await pds.publish(input) : await pds.write(input);
        if (!prepared || ref.recordCid !== prepared.ref.recordCid || ref.cid !== prepared.ref.cid) return failed;
        prepared.confirmed = true;
        if (!stillCurrent()) return conflict;
        if (publishing) next.publicCover = ref;
        else next.cover = ref;
        if (!await canManage()) return denied;
      }
      const result = store.transaction(() => {
        if (!unchanged()) return conflict;
        if (prepared) {
          // Expiry is final once another tab has begun cleanup, even if
          // the clock moves back before this tab commits.
          const journal = store.get(pending, prepared.ref.version);
          if (now() >= prepared.preparingUntil || journal?.preparingUntil !== prepared.preparingUntil || journal.attemptId) return conflict;
        }
        const changed = current.cover?.version !== next.cover?.version;
        if (changed && current.coverKind === 'pds') retire(store, path, current.cover, 'member');
        if (changed || action === 'withdraw') {
          retire(store, path, current.publicCover, 'public');
          next.publicCover = undefined;
        }
        if (publishing) store.delete('club-cover-withdrawn', path);
        const saved = { ...next, revision: randomUUID() };
        store.set(namespace, path, saved);
        if (current.coverKind === 'upload' && (action === 'migrate' || saved.coverKind === 'none')) {
          // Only the explicit host actions count. Replacing a local upload
          // with different artwork cannot certify migration or retirement.
          const digest = page => coverSnapshotDigest(path, Boolean(privateClub), visibilityRevision, page);
          store.set('club-cover-decision', path, { before: digest(current), after: digest(saved) });
        }
        if (prepared) store.delete(pending, prepared.ref.version);
        return { code: 200 };
      });
      if (result.code === 200) prepared = undefined;
      return result;
    } catch { return unchanged() ? failed : conflict; }
    finally {
      if (prepared) store.transaction(() => {
        const { ref, audience, preparingUntil } = prepared;
        // A create can finish after another tab checked the expired journal
        // entry and saw absence. Recheck every create that did not commit.
        store.set(pending, ref.version, { ref, audience, confirmAfter: prepared.confirmed ? undefined : preparingUntil });
      });
      await retry();
    }
  }

  async function decide(form) {
    const action = form.get('coverAction');
    const current = read();
    if (form.get('revision') !== current.revision || form.get('visibilityRevision') !== visibilityRevision) return conflict;
    const { actions } = status(current);
    if (form.getAll('coverAction').length !== 1 || typeof action !== 'string' || actions[action] !== true) {
      return { code: 400, error: 'Choose an available cover action.' };
    }
    if (action === 'retry') {
      if (!await canManage()) return denied;
      const unchanged = () => isCurrent() && read().revision === current.revision;
      return await retry(unchanged) && unchanged() ? { code: 200 } : conflict;
    }
    if (action === 'migrate') {
      return save(current, { ...current, coverKind: 'pds' }, { action, alt: current.cover.alt });
    }
    return save(current, { ...current }, { action, alt: current.cover?.alt });
  }

  return { page, image, status, save, decide, retry };
}
