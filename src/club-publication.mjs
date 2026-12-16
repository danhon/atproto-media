import { TokenInvalidError, TokenRefreshError, TokenRevokedError } from '@atproto/oauth-client-node';
import { pilotClubPath } from './club-address.mjs';
import { clubForSpace, rehearsalClub } from './club-onboarding.mjs';
import { clubSpaceRef, unsupportedSpaceMethod } from './club-space.mjs';
import { createClubVisibility, validClubVisibility, writeClubVisibility } from './club-visibility.mjs';
import { hasLegacyHostedClubOAuth } from './atproto.mjs';

const hostedClubs = 'hosted-club';
const registeredPaths = 'hosted-club-space-path';
const setupDrafts = 'club-setup-drafts';
const setupActions = new Set(['setup', 'login', 'logout', 'oauth-client-metadata.json', 'oauth/callback']);

function grantDenied(error) {
  return [401, 403].includes(error?.status)
    || ['AppNotAuthorized', 'NotAuthorized', 'AccountNotAuthorized', 'InsufficientScope'].includes(error?.error)
    || error instanceof TokenInvalidError || error instanceof TokenRevokedError || error instanceof TokenRefreshError;
}

function registerRehearsal(store, legacy, designated) {
  const launch = clubForSpace(legacy.authority, legacy.key);
  return store.transaction(() => {
    const path = store.get(registeredPaths, launch.spaceUri);
    if (path) return path === legacy.path ? legacy : launch;
    const old = store.get(hostedClubs, legacy.path);
    const usedLegacy = old?.authority === legacy.authority && old.key === legacy.key;
    const keepLegacy = usedLegacy || (!store.get(hostedClubs, launch.path)
      && (designated || hasLegacyHostedClubOAuth(store, legacy.key)));
    const club = keepLegacy ? legacy : launch;
    store.set(registeredPaths, launch.spaceUri, club.path);
    return club;
  });
}

export function createClubPublication({ store, hosting, rehearsal, hostDids = [], draftTtl, log, requireAccount = false }) {
  const settings = createClubVisibility(store);
  const hosts = new Map();
  if (hosting) {
    for (const did of new Set([...(rehearsal ? [rehearsal.authority] : []), ...hostDids])) {
      const legacy = did === rehearsal?.authority ? rehearsal : rehearsalClub({ did });
      hosts.set(did, registerRehearsal(store, legacy, did === rehearsal?.authority));
    }
  }
  const byPath = new Map([...hosts.values()].map(club => [club.path, club]));
  const singleTester = !requireAccount && hosts.size === 1 && hosts.has(rehearsal?.authority);
  const enrollmentOpen = hosts.size > 0 || (hosting && requireAccount);

  function start(viewer) {
    if (!enrollmentOpen) return { kind: 'disabled' };
    if (!viewer && !singleTester) return { kind: 'sign-in' };
    const club = hosts.get(singleTester ? rehearsal.authority : viewer);
    return club ? { kind: 'setup', path: club.path + '/setup' } : { kind: 'not-enrolled' };
  }

  function lookup(path, action) {
    if (path === pilotClubPath) return { kind: 'pilot' };
    if (!hosting || !path) return undefined;
    const club = store.get(hostedClubs, path);
    if (club?.status === 'ready') return { kind: 'ready', club };
    const candidate = byPath.get(path);
    if (candidate && setupActions.has(action)
      && (!club || (club.authority === candidate.authority && club.key === candidate.key))) {
      return { kind: 'setup', club: club ?? candidate };
    }
  }

  function draft(path, accountId) {
    return accountId ? store.get(setupDrafts, `${accountId}:${path}`) : undefined;
  }

  function saveDraft(path, accountId, title, visibility, renew) {
    store.set(setupDrafts, `${accountId}:${path}`, { title, visibility, renew }, Date.now() + draftTtl);
  }

  // Runs inside consent's transaction that accepts the current host's grant.
  function hostGrantRenewed(path, accountId) {
    const saved = draft(path, accountId);
    const pending = lookup(path, 'setup');
    if (pending?.kind !== 'setup') return;
    if (saved) saveDraft(path, accountId, saved.title, saved.visibility, false);
    // An older, still running Space request can no longer publish or demand renewal.
    const club = pending.club;
    if (club.status === 'pending') store.set(hostedClubs, path, { ...club, grantVersion: (club.grantVersion ?? 0) + 1 });
  }

  async function publish({ path, title: input, visibility, viewer, accountId, isCurrent, space }) {
    function completed(outcome) {
      const rejected = ['invalid-title', 'invalid-visibility', 'unauthorized'].includes(outcome);
      log?.emit('club.publish', { outcome: rejected ? 'rejected' : outcome });
      return outcome === 'replayed' || outcome === 'published' ? 'ready' : outcome;
    }
    const title = input?.trim();
    if (!title || title.length > 80) return completed('invalid-title');
    if (!validClubVisibility(visibility)) return completed('invalid-visibility');
    const matches = club => club.title === title && club.initialVisibility === visibility;
    const resume = club => matches(club) && settings.read(path).visibility === visibility ? 'replayed' : 'conflict';

    let grantVersion;
    const initial = store.transaction(() => {
      if (!isCurrent()) return 'expired';
      const target = lookup(path, 'setup');
      if (!viewer || target?.club?.authority !== viewer) return 'unauthorized';
      if (clubSpaceRef(viewer, target.club.key).toString() !== space?.uri) return 'conflict';
      if (target.kind === 'ready') return resume(target.club);
      if (draft(path, accountId)?.renew) return 'unauthorized';
      grantVersion = target.club.grantVersion;
      if (target.club.initialVisibility !== undefined) return matches(target.club) ? 'pending' : 'conflict';
      // Pre-upgrade reservations have no audience. Bind one on explicit resubmission.
      store.set(hostedClubs, path, { ...target.club, title, initialVisibility: visibility, status: 'pending' });
      return 'reserved';
    });
    if (initial === 'reserved') log?.emit('club.publish', { outcome: 'reserved' });
    else if (initial !== 'pending') return completed(initial);

    // The PDS can commit before its response is lost. Retrying create verifies the same Space.
    let verified = false;
    let failure;
    try {
      await space.create(viewer);
      verified = true;
    } catch (error) { failure = error; }

    const result = store.transaction(() => {
      if (!isCurrent()) return 'expired';
      const current = store.get(hostedClubs, path);
      if (current?.authority !== viewer || clubSpaceRef(viewer, current.key).toString() !== space?.uri) return 'conflict';
      if (current.status === 'ready') return resume(current);
      if (current.status !== 'pending' || !matches(current) || current.grantVersion !== grantVersion) return 'conflict';
      if (!verified) {
        if (unsupportedSpaceMethod(failure)) return 'unsupported';
        if (!accountId || !grantDenied(failure)) return 'unconfirmed';
        saveDraft(path, accountId, title, visibility, true);
        return 'renew';
      }
      if (settings.read(path).revision) return 'conflict';
      if (!store.setIfStatus(hostedClubs, path, 'pending', { ...current, status: 'ready' })) return 'conflict';
      writeClubVisibility(store, path, visibility);
      if (accountId) store.delete(setupDrafts, `${accountId}:${path}`);
      return 'published';
    });
    return completed(result);
  }

  return {
    hasRehearsals: hosts.size > 0, enrollmentOpen, start, lookup, draft, hostGrantRenewed, publish,
    canStart: viewer => hosts.has(viewer) && lookup(hosts.get(viewer).path)?.kind !== 'ready',
    hostedBy: (viewer, limit) => hosting ? store.listOwned(hostedClubs, viewer, 'ready', limit) : [],
  };
}
