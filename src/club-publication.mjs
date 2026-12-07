import { TokenInvalidError, TokenRefreshError, TokenRevokedError } from '@atproto/oauth-client-node';
import { pilotClubPath } from './club-address.mjs';

const hostedClubs = 'hosted-club';
const setupDrafts = 'club-setup-drafts';
const setupActions = new Set(['setup', 'login', 'logout', 'oauth-client-metadata.json', 'oauth/callback']);

function grantDenied(error) {
  return [401, 403].includes(error?.status)
    || ['AppNotAuthorized', 'NotAuthorized', 'AccountNotAuthorized', 'InsufficientScope'].includes(error?.error)
    || error instanceof TokenInvalidError || error instanceof TokenRevokedError || error instanceof TokenRefreshError;
}

export function createClubPublication({ store, hosting, rehearsal, draftTtl, log }) {
  function lookup(path, action) {
    if (path === pilotClubPath) return { kind: 'pilot' };
    if (!hosting || !path) return undefined;
    const club = store.get(hostedClubs, path);
    if (club?.status === 'ready') return { kind: 'ready', club };
    if (rehearsal?.path === path && setupActions.has(action)) {
      return { kind: 'setup', club: club ?? rehearsal };
    }
  }

  function draft(path, accountId) {
    return accountId ? store.get(setupDrafts, `${accountId}:${path}`) : undefined;
  }

  function saveDraft(path, accountId, title, renew) {
    store.set(setupDrafts, `${accountId}:${path}`, { title, renew }, Date.now() + draftTtl);
  }

  // Runs inside consent's transaction that accepts the current host's grant.
  function hostGrantRenewed(path, accountId) {
    const saved = draft(path, accountId);
    if (saved && lookup(path, 'setup')?.kind === 'setup') {
      saveDraft(path, accountId, saved.title, false);
    }
  }

  async function publish({ path, title: input, viewer, accountId, isCurrent, space }) {
    function completed(outcome) {
      const rejected = outcome === 'invalid-title' || outcome === 'unauthorized';
      log?.emit('club.publish', { outcome: rejected ? 'rejected' : outcome });
      return outcome === 'replayed' || outcome === 'published' ? 'ready' : outcome;
    }
    const title = input?.trim();
    if (!title || title.length > 80) return completed('invalid-title');
    const resume = club => club.title === title ? 'replayed' : 'conflict';

    const initial = store.transaction(() => {
      if (!isCurrent()) return 'expired';
      const target = lookup(path, 'setup');
      if (!viewer || target?.club?.authority !== viewer) return 'unauthorized';
      if (target.kind === 'ready') return resume(target.club);
      if (draft(path, accountId)?.renew) return 'unauthorized';
      return store.insert(hostedClubs, path, { ...target.club, title, status: 'pending' }) ? 'reserved' : 'pending';
    });
    if (initial === 'reserved') log?.emit('club.publish', { outcome: 'reserved' });
    else if (initial !== 'pending') return completed(initial);

    // The PDS can commit before its response is lost. Retrying create verifies the same Space.
    let verified = false;
    let denied = false;
    try {
      await space.create(viewer);
      verified = true;
    } catch (error) { denied = grantDenied(error); }

    const result = store.transaction(() => {
      if (!isCurrent()) return 'expired';
      const current = store.get(hostedClubs, path);
      if (current?.authority !== viewer) return 'conflict';
      if (current.status === 'ready') return resume(current);
      if (current.status !== 'pending') return 'conflict';
      if (!verified) {
        if (!accountId || !denied) return 'unconfirmed';
        saveDraft(path, accountId, title, true);
        return 'renew';
      }
      if (!store.setIfStatus(hostedClubs, path, 'pending', { ...current, title, status: 'ready' })) return 'conflict';
      if (accountId) store.delete(setupDrafts, `${accountId}:${path}`);
      return 'published';
    });
    return completed(result);
  }

  return { lookup, draft, hostGrantRenewed, publish };
}
