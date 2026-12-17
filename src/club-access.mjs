// One request and one Space. Consent can be offered on the strength of the
// host's roster. Releasing member information also requires the viewer's grant.
export function createClubAccess({ space, viewer, accountMode, privateClub, legacyClub = false, isCurrent }) {
  const needsGrant = accountMode || Boolean(space?.covers);
  const standalone = !needsGrant && !privateClub && !legacyClub;
  const grant = () => needsGrant && viewer ? space?.oauth?.clubGrant?.(viewer) : undefined;

  async function onRoster() {
    if (!viewer || !space?.canReadClubProfiles) return false;
    try { return await space.canReadClubProfiles(viewer) && isCurrent(); }
    catch { return false; }
  }

  async function readDiscussion(topic, query) {
    try { return await space.read(viewer, topic, query); }
    catch { return { state: 'unavailable' }; }
  }

  // A topic-free Space read starts with the roster, then waits for the viewer's
  // credentials. Membership can change during that second round trip.
  async function verifyVisit() {
    if (!viewer || !isCurrent()) return 'invitation';
    try {
      if (needsGrant && !await grant()) return 'reauthorize';
      return (await readDiscussion()).state;
    } catch { return 'unavailable'; }
  }

  // Keep a failed roster read distinct from a revoked invitation. Older
  // adapters can expose only a boolean or rely on the fresh Space read.
  async function confirmRoster() {
    if (!viewer || !isCurrent()) return 'invitation';
    if (viewer === space?.authority) return 'ready';
    try {
      if (space?.rosterState) return await space.rosterState(viewer);
      if (!space?.canReadClubProfiles) return 'ready';
      return await space.canReadClubProfiles(viewer) ? 'ready' : 'invitation';
    }
    catch { return 'unavailable'; }
  }

  async function confirmGrant() {
    try {
      if (needsGrant && !await grant()) return 'reauthorize';
      return isCurrent() ? 'ready' : 'invitation';
    } catch { return 'unavailable'; }
  }

  async function membershipState() {
    const visit = await verifyVisit();
    if (visit !== 'ready') return visit;
    const roster = await confirmRoster();
    return roster === 'ready' ? confirmGrant() : roster;
  }
  const canReadMembersOnly = async () => await membershipState() === 'ready';
  const profilesEnabled = () => Boolean(space?.uri && space.canReadClubProfiles);
  return {
    needsGrant, grant,
    canOfferConsent: () => viewer && viewer === space?.authority ? isCurrent() : onRoster(),
    readDiscussion,
    canReadMembersOnly, membershipState,
    async canUseProfiles() {
      if (!profilesEnabled()) return false;
      return standalone ? onRoster() : canReadMembersOnly();
    },
    async releaseDiscussion(access) {
      if (access?.state !== 'ready') return { allowed: !privateClub, canEditProfile: false };
      // The standalone client also supports public Posts without member profiles.
      if (standalone) return { allowed: true, canEditProfile: profilesEnabled() && await onRoster() };
      const allowed = await canReadMembersOnly();
      return { allowed, canEditProfile: allowed && profilesEnabled() };
    },
    verifyVisit, confirmRoster, confirmGrant,
  };
}
