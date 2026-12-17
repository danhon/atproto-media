import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { clubPostCollection } from './club-space.mjs';
import { isActorDid } from './record-contract.mjs';
import { forgetClubVisit } from './my-clubs.mjs';
import { escapeHtml as escape } from './share-metadata.mjs';

// A grant is an opaque reference to a separate author-only authorization.
// No provider currently qualifies for deletion. There is deliberately no
// transition from pending to confirmed based on roster or writer visibility.
const namespace = did => 'club-departure:' + did;
const acceptance = 'club-cleanup-acceptance';
const key = (space, author) => JSON.stringify([space, author]);
const permissions = (space, author) => ({ space, author, collection: clubPostCollection, actions: ['read_self', 'delete'] });

export function createClubDepartures({ store, cleanup, profiles }) {
  const secret = randomBytes(32);
  const pending = (uri, author) => uri && author && store.get(namespace(author), uri);
  const generation = uri => store.get('club-departure-generation', uri);

  function authorized(uri, author) {
    const grant = store.get(acceptance, key(uri, author))?.grant;
    try { return Boolean(grant && cleanup?.valid(permissions(uri, author), grant) === true); }
    catch { return false; }
  }

  // Only a complete, authorized membership read can advance the local status.
  // Recovery never replays an earlier write or grants discussion access.
  async function checkRoster(space, author, record, isCurrent) {
    if (space?.uri !== record.uri || record.status !== 'removing' || !isCurrent()) return false;
    const roster = await space.inviteRoster(space.authority);
    return store.transaction(() => {
      const saved = pending(record.uri, author);
      if (!isCurrent() || saved?.id !== record.id || saved.attempt !== record.attempt || saved.status !== 'removing') return false;
      if (!roster.has(author)) store.set(namespace(author), record.uri, { ...saved, status: 'pending' });
      return true;
    });
  }

  function forClub(space, path) {
    const { uri, authority } = space;
    const saved = generation(uri);
    // Zero marks a Space with consent but no departures yet.
    if (!cleanup && saved === undefined) return;
    const before = saved ?? 0;
    const current = () => before === (generation(uri) ?? 0);
    const hidden = did => Boolean(pending(uri, did));
    const visibleTarget = address => !address?.startsWith(uri + '/') || !hidden(address.slice(uri.length + 1).split('/')[0]);
    function filter(access) {
      if (!before || !access?.posts) return access;
      const authors = new Map();
      const visible = post => {
        if (!authors.has(post.author)) authors.set(post.author, !hidden(post.author));
        return authors.get(post.author);
      };
      return { ...access, posts: access.posts.filter(visible), legacyPosts: access.legacyPosts?.filter(visible) };
    }

    function rememberThread(address, thread) {
      store.transaction(() => {
        if (current() && visibleTarget(thread)) store.insert('club-thread-link', address, { uri: thread });
      });
    }

    function accepted(author) {
      if (hidden(author)) return false;
      if (author === authority) return true;
      return authorized(uri, author);
    }

    // A failed write leaves suppression in place. Only a fresh Host review
    // may request another write. Bound a crashed process's claim, too.
    function retryable(record) {
      // An independent writer can restore roster access even after readback.
      // Review and confirmation must each find the author on the roster.
      return ['removing', 'pending'].includes(record.status) && !(record.busyUntil > Date.now());
    }

    async function remove(author, isCurrent, { session, token, hostReview = false }) {
      const receipt = store.transaction(() => {
        if (!isActorDid(author) || author === authority || !isCurrent() || !current()) return;
        const previous = pending(uri, author);
        if (previous && (!hostReview || !retryable(previous))) return;
        if (!reviewed(session, author, hostReview ? 'remove' : 'leave', token)) return;
        const record = { id: previous?.id ?? randomUUID(), path, uri, status: 'removing',
          attempt: before + 1, busyUntil: Date.now() + 60_000 };
        store.set(namespace(author), uri, record);
        store.set('club-departure-generation', uri, before + 1);
        profiles.remove(uri, author);
        forgetClubVisit(store, author, path);
        store.deleteClubThreadLinks(uri, author);
        return record;
      });
      if (!receipt) return;
      const active = () => {
        const latest = pending(uri, author);
        return isCurrent() && latest?.attempt === receipt.attempt && latest.status === 'removing';
      };
      // Even a failed or ambiguous roster write must keep local access closed.
      try {
        await space.member(authority, author, false, active);
      } catch { /* Check authoritative readback even after a lost response. */ }
      try { await checkRoster(space, author, receipt, active); }
      catch { /* Leave removal pending. */ }
      return store.transaction(() => {
        const latest = pending(uri, author);
        if (latest?.attempt !== receipt.attempt) return;
        delete latest.busyUntil;
        store.set(namespace(author), uri, latest);
        return latest.status;
      });
    }

    function proof(session, author, action, expires) {
      const revision = action === 'remove' ? undefined : store.get(acceptance, key(uri, author))?.revision;
      return createHmac('sha256', secret).update(JSON.stringify([uri, path, session, author, action, before, expires, revision])).digest();
    }

    function tokenFor(session, author, action) {
      const expires = Date.now() + 300_000;
      return expires + '.' + proof(session, author, action, expires).toString('hex');
    }

    function reviewed(session, author, action, token) {
      const match = /^(\d{13})\.([0-9a-f]{64})$/.exec(token ?? '');
      return Boolean(match && Number(match[1]) > Date.now() && current()
        && timingSafeEqual(Buffer.from(match[2], 'hex'), proof(session, author, action, Number(match[1]))));
    }

    async function review({ author, session, isCurrent }) {
      const previous = pending(uri, author);
      if (!isActorDid(author) || author === authority || (previous && !retryable(previous))
        || !(await space.inviteRoster(authority)).has(author)) return;
      if (isCurrent() && current()) return tokenFor(session, author, 'remove');
    }

    async function confirm({ author, session, token, isCurrent }) {
      if (!reviewed(session, author, 'remove', token) || !(await space.inviteRoster(authority)).has(author)) return;
      return remove(author, isCurrent, { session, token, hostReview: true });
    }

    return { current, hidden, filter, visibleTarget, rememberThread, accepted, tokenFor, reviewed, review, confirm, remove };
  }

  async function authorize(uri, author, isCurrent) {
    const request = permissions(uri, author);
    const address = key(uri, author);
    const expected = store.get(acceptance, address)?.revision;
    const grant = await cleanup.authorize(request);
    if (!grant || typeof grant !== 'string' || cleanup.valid(request, grant) !== true) return false;
    return store.transaction(() => {
      if (!isCurrent() || !store.setIfRevision(acceptance, address, expected, { grant, revision: randomUUID() })) return 'conflict';
      store.insert('club-departure-generation', uri, 0);
      return true;
    });
  }

  function records(author) {
    return store.list(namespace(author), -1);
  }

  function status(author) {
    return records(author).map(({ id, path, uri, status }) => ({
      id, path, status, authorized: authorized(uri, author), revision: store.get(acceptance, key(uri, author))?.revision ?? '',
      canRenew: Boolean(cleanup?.authorize && cleanup?.valid), canReport: Boolean(cleanup?.report),
    }));
  }

  async function recover(author, form, isCurrent, spaceAt) {
    const record = records(author).find(item => item.id === form.get('id'));
    if (!record || !isCurrent()) return false;
    const { id, uri } = record;
    const current = () => isCurrent() && pending(uri, author)?.id === id;
    if (form.get('action') === 'check' && record.status === 'removing') {
      return checkRoster(await spaceAt(record.path), author, record, current);
    }
    if (form.get('action') === 'renew' && form.get('accept') === 'yes' && cleanup?.authorize && cleanup?.valid) {
      if (form.get('revision') !== (store.get(acceptance, key(uri, author))?.revision ?? '')) return false;
      return await authorize(uri, author, current) === true;
    }
    if (form.get('action') === 'report' && cleanup?.report) return await cleanup.report({ author, id }) && current();
    return false;
  }

  return { forClub, pending, authorize, status, recover };
}

const consequences = `<p>Leaving or being removed immediately blocks access and hides all contributions in this club.
It starts permanent removal of Posts, Replies, thread titles, the club profile and avatar, including Posts made through other apps.
Other members’ Replies and copies outside TV Club may remain. Your public profile and other clubs are unaffected.</p>
<p><strong>Rehearsal only.</strong> Server deletion is unavailable. Posts can remain on the account server.
You cannot rejoin while deletion is pending.</p>`;

const agreement = '<label><input type="checkbox" name="accept" value="yes" required> I accept these terms and allow TV Club to find and delete only my own Posts in this club, including existing Posts.</label>';

export function departurePage({ path, csrf, author, token, next, acceptanceToken, leaveToken }) {
  const heading = token ? 'Review member removal' : 'Review departure terms';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} · TV Club</title><link rel="stylesheet" href="/catalog.css">
<main class="shell"><h1>${heading}</h1><p>Club ${escape(path)}</p><p>Account <strong>${escape(author)}</strong></p>${consequences}
<form method="post" action="${escape(path)}/${token ? 'member' : 'participation'}"${token ? '' : ' data-club-return'}>
<input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="member" value="${escape(author)}">
${token ? `<input type="hidden" name="review" value="${escape(token)}"><label><input type="checkbox" name="confirm" value="yes" required> I understand permanent removal for this account.</label>
<button class="ui-button" name="action" value="confirm-removal">Remove this member</button>` :
acceptanceToken ? `<script src="/club-account.mjs" type="module"></script>
<input type="hidden" name="review" value="${escape(acceptanceToken)}"><input type="hidden" name="inviteReturn" value="${escape(next)}">${agreement}
<button class="ui-button" name="action" value="accept">Request separate cleanup permission</button>` :
'<p>Cleanup permission is temporarily unavailable. You can still leave this club.</p>'}
</form>
${token ? '' : `<form method="post" action="${escape(path)}/participation">
<input type="hidden" name="_csrf" value="${escape(csrf)}">${leaveControl(author, leaveToken, true)}</form>`}
<a href="${token ? escape(path) + '/manage' : '/my-clubs'}">Cancel</a></main></html>`;
}

export function leaveControl(viewer, token, declining = false) {
  return `<details><summary>${declining ? 'Leave without granting cleanup permission' : 'Leave club'}</summary>
<p>Account ${escape(viewer)}</p>${declining ? '<p>Your Posts will remain on your account server. You can renew cleanup permission later in My clubs.</p>' : consequences}
<input type="hidden" name="review" value="${escape(token)}"><input type="hidden" name="member" value="${escape(viewer)}"><label><input type="checkbox" name="confirm" value="yes" required> I understand permanent removal for this account.</label>
<button class="ui-button" name="action" value="leave">Leave this club</button></details>`;
}

export function departureStatus(records, csrf) {
  if (!records?.length) return '';
  return `<section class="results"><h2>Private departure status</h2>${records.map(({ id, path, status, authorized, revision, canRenew, canReport }) => `
    <h3>Club ${escape(path)}</h3><p>${status === 'removing' ? 'Removal pending' : 'Removed from TV Club, PDS deletion pending'}</p>
    <p>Posts may still exist on your account server. Rejoining is blocked. Renewing cleanup permission cannot restore access.</p>
    <form method="post" action="/my-clubs"><input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="id" value="${escape(id)}">
    ${status === 'removing' ? '<button class="ui-button" name="action" value="check" formnovalidate>Check removal status</button>' : ''}
    ${authorized ? '<p>Cleanup permission granted. Server deletion remains unavailable.</p>' :
      canRenew ? `<input type="hidden" name="revision" value="${escape(revision)}">${consequences}${agreement}<button class="ui-button" name="action" value="renew">Renew cleanup permission</button>`
        : '<p>Cleanup permission renewal is temporarily unavailable.</p>'}
    ${canReport ? '<button class="ui-button" name="action" value="report" formnovalidate>Report a privacy concern</button>' : ''}
    </form>`).join('')}</section>`;
}
