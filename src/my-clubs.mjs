import { readClubTitle } from './club-appearance.mjs';
import { createClubAccess } from './club-access.mjs';
import { pilotClubPath } from './club-address.mjs';
import { clubSpaceRef } from './club-space.mjs';
import { clubPath } from './episode-events.mjs';

const visitStore = 'club-recent-visit';
const perClubVisitStore = 'club-recent-visit-by-path';
const knownClubsStore = 'club-known-visit';
const visitLifetime = 30 * 24 * 60 * 60 * 1000;
const clubLimit = 10;
// Limit time spent waiting on other Spaces after a roster answer. Independent
// providers cannot supply an atomic snapshot. Refresh once, then omit and retry.
const rosterWaitLimitMs = 1000;

// Run inside the same transaction that ends membership.
export function forgetClubVisit(store, viewer, path) {
  if (store.get(visitStore, viewer)?.path === path) store.delete(visitStore, viewer);
  store.delete(perClubVisitStore, viewer + path);
  const known = store.get(knownClubsStore, viewer);
  if (known?.includes(path)) store.set(knownClubsStore, viewer, known.filter(item => item !== path));
}

export function createMyClubs({ store, publication, pilotSpace, hostedClubSpace, visibilityFor = () => undefined,
  mayVisit = () => true, elapsed = () => performance.now() }) {
  function knownPaths(viewer, latest = store.get(visitStore, viewer)) {
    const known = store.get(knownClubsStore, viewer) ?? [];
    return latest && !known.includes(latest.path) ? [latest.path, ...known].slice(0, clubLimit) : known;
  }

  function key(viewer, path) {
    return viewer + path;
  }

  function visitTime(viewer, path, latest) {
    return Math.max(store.get(perClubVisitStore, key(viewer, path)) ?? 0,
      latest?.path === path ? latest.startedAt : 0);
  }

  // The caller records the visit in the same transaction that verifies the current session.
  function recordVisit(viewer, path, startedAt) {
    const previous = store.getWithExpiry(visitStore, viewer);
    const latest = previous?.value;
    if (visitTime(viewer, path, latest) >= startedAt) return;
    const expires = startedAt + visitLifetime;
    if (expires > Date.now()) {
      store.set(perClubVisitStore, key(viewer, path), startedAt, expires);
      // Keep the expiring single-visit record so earlier releases can still use it.
      if (startedAt > (latest?.startedAt ?? 0)) {
        // A legacy latest visit may be its club's only timestamp.
        if (latest && latest.path !== path && previous.expires !== null) {
          const previousKey = key(viewer, latest.path);
          if (latest.startedAt > (store.get(perClubVisitStore, previousKey) ?? 0)) {
            store.set(perClubVisitStore, previousKey, latest.startedAt, previous.expires);
          }
        }
        store.set(visitStore, viewer, { path, startedAt }, expires);
      }
    }
    const ordered = [...new Set([path, ...knownPaths(viewer, latest)])]
      .map(path => ({ path, time: visitTime(viewer, path, latest) })).sort((a, b) => b.time - a.time);
    store.set(knownClubsStore, viewer, ordered.slice(0, clubLimit).map(entry => entry.path));
    for (const entry of ordered.slice(clubLimit)) store.delete(perClubVisitStore, key(viewer, entry.path));
  }

  function card(path, club) {
    return {
      path, title: readClubTitle(store, club?.path ?? clubPath, club?.title),
      handle: club?.handle, authority: club?.authority ?? pilotSpace?.authority,
    };
  }

  function distinguishSameNames(clubs) {
    const nameKey = title => title.trim().replace(/\s+/g, ' ').toLowerCase();
    const nameCounts = new Map();
    for (const { title } of clubs) {
      const name = nameKey(title);
      nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    }
    return clubs.map(club => {
      if (nameCounts.get(nameKey(club.title)) === 1) return club;
      const [alias] = store.clubAliases(club.path);
      const host = club.handle ? '@' + club.handle : club.authority;
      const clubId = club.path.split('/').at(-1);
      return { ...club, detail: alias?.slice(1) ?? [host, clubId].filter(Boolean).join(' · ') };
    });
  }

  async function readableClub(path, viewer) {
    try {
      const visibility = visibilityFor(path);
      const target = publication.lookup(path);
      if (!target) return { path, state: 'invitation' };
      const club = target.club;
      const space = target.kind === 'pilot' ? pilotSpace : await hostedClubSpace(club);
      if (!space || (club && space.uri !== clubSpaceRef(club.authority, club.key).toString())) return { path, state: 'unavailable' };
      if (!mayVisit(space, viewer)) return { path, state: 'invitation' };
      const access = createClubAccess({ space, viewer, accountMode: true, isCurrent: () => visibilityFor(path) === visibility });
      return { state: await access.verifyVisit(), access, path, club, visibility, space };
    } catch {
      return { path, state: 'unavailable' };
    }
  }

  async function forAccount(viewer, isCurrent) {
    const paths = knownPaths(viewer);
    const checked = await Promise.all(paths.map(path => readableClub(path, viewer)));
    const initial = new Set(paths);
    const added = knownPaths(viewer).filter(path => !initial.has(path));
    // One more bounded pass covers first visits completed during the initial Space checks.
    if (added.length) checked.push(...await Promise.all(added.map(path => readableClub(path, viewer))));
    // Wait for every viewer credential before rechecking invitations. Wait for
    // all the Host PDSes before the final local grant and visibility checks.
    async function confirm(entries, check) {
      return Promise.all(entries.map(async entry => entry.state === 'ready'
        ? { ...entry, state: await check(entry.access) } : entry));
    }
    const verified = await confirm(checked, access => access.verifyVisit());
    async function roster(entry) {
      if (entry.state !== 'ready') return entry;
      const state = await entry.access.confirmRoster();
      return { ...entry, state, checkedAt: elapsed() };
    }
    const delayed = entry => entry.state === 'ready' && elapsed() - entry.checkedAt >= rosterWaitLimitMs;
    const invited = await Promise.all(verified.map(roster));
    const refreshed = await Promise.all(invited.map(entry => delayed(entry) ? roster(entry) : entry));
    const current = await confirm(refreshed, access => access.confirmGrant());
    for (const entry of current) if (delayed(entry)) entry.state = 'unavailable';
    const latest = store.get(visitStore, viewer);
    const retained = new Set(knownPaths(viewer, latest));
    const visited = current.filter(entry => entry.state === 'ready' && retained.has(entry.path)
      && visibilityFor(entry.path) === entry.visibility && mayVisit(entry.space, viewer));
    if (latest && visited.some(club => club.path === latest.path) && !store.get(knownClubsStore, viewer)?.includes(latest.path)) {
      // An older release may update the shortcut without updating the known club list.
      store.transaction(() => {
        const currentLatest = store.get(visitStore, viewer);
        if (isCurrent?.() && currentLatest?.path === latest.path) {
          store.set(knownClubsStore, viewer, knownPaths(viewer, currentLatest));
        }
      });
    }
    const hostClubs = publication.hostedBy(viewer, clubLimit).map(club => card(club.path, club));
    if (pilotSpace?.authority === viewer) hostClubs.unshift(card(pilotClubPath));
    const hostPaths = new Set(hostClubs.map(club => club.path));
    const memberClubs = visited.filter(({ path }) => !hostPaths.has(path)).map(({ path, club }) => card(path, club));
    const namedClubs = distinguishSameNames([...hostClubs, ...memberClubs]);
    let lastPath;
    let lastTime = 0;
    for (const club of visited) {
      const time = visitTime(viewer, club.path, latest);
      if (time <= lastTime) continue;
      lastPath = club.path;
      lastTime = time;
    }
    return {
      hostClubs: namedClubs.slice(0, hostClubs.length),
      memberClubs: namedClubs.slice(hostClubs.length),
      lastClub: namedClubs.find(club => club.path === lastPath),
      unavailable: current.some(entry => ['unavailable', 'unsupported'].includes(entry.state) && retained.has(entry.path)),
      canStart: publication.canStart(viewer),
    };
  }

  return { recordVisit, lastVisit: viewer => store.get(visitStore, viewer)?.path, forAccount };
}
