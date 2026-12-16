import { randomBytes, randomUUID } from 'node:crypto';

import { withdrawClubCover } from './club-cover-publication.mjs';

const settings = 'club-visibility';
const oauthRoutes = 'club-private-oauth';
const oauthPrefix = '/club-oauth/';
export const privateOAuthNamespace = path => `private-club-oauth:${path}`;
export const privateOAuthIsActive = (store, club) => store.get(settings, club.path)?.oauthPath === club.oauthPath;
export const validClubVisibility = value => value === 'unlisted' || value === 'private';

// The caller holds the write transaction, including the first transition to ready.
export function writeClubVisibility(store, club, visibility) {
  const oauthPath = visibility === 'private' ? oauthPrefix + randomBytes(24).toString('hex') : undefined;
  if (oauthPath) store.set(oauthRoutes, oauthPath, club);
  store.set(settings, club, { visibility, revision: randomUUID(), oauthPath });
}

export function createClubVisibility(store) {
  const read = club => store.get(settings, club) ?? { visibility: 'unlisted', revision: '' };

  return {
    read,
    withOAuthRoute(club) {
      const { oauthPath } = read(club.path);
      return oauthPath ? { ...club, oauthPath } : club;
    },
    oauthRoute(path) {
      const match = /^(\/club-oauth\/[0-9a-f]{48})(\/(?:oauth-client-metadata\.json|oauth\/callback))$/.exec(path);
      if (!match) return;
      const [, prefix, action] = match;
      const club = store.get(oauthRoutes, prefix);
      if (club && read(club).oauthPath === prefix) return { club, action };
    },
    set(club, visibility, revision, isCurrent) {
      if (!validClubVisibility(visibility)) return 'invalid';
      return store.transaction(() => {
        if (!isCurrent()) return 'denied';
        const current = read(club);
        if (current.revision !== revision) return 'changed';
        if (current.visibility === visibility) return 'saved';
        if (current.oauthPath) {
          store.delete(oauthRoutes, current.oauthPath);
          const retired = privateOAuthNamespace(current.oauthPath);
          store.clearNamespace(retired + '-state');
          store.clearNamespace(retired + '-session');
        }
        if (visibility === 'private') withdrawClubCover(store, club);
        writeClubVisibility(store, club, visibility);
        return 'saved';
      });
    },
  };
}
