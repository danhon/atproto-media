// One request and one Space. Consent can be offered on the strength of the
// host's roster. Releasing member information also requires the viewer's grant.
export function createClubAccess({ space, viewer, accountMode, privateClub, isCurrent }) {
  const needsGrant = accountMode || Boolean(space?.covers);
  const standalone = !needsGrant && !privateClub;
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

  // A topic-free Space read checks current membership and viewer credentials
  // without fetching Posts. A local grant may disappear during that round trip.
  async function memberState() {
    if (!viewer || !isCurrent()) return 'invitation';
    try {
      const { state } = await readDiscussion();
      if (state !== 'ready') return state;
      if (needsGrant && !await grant()) return 'reauthorize';
      return isCurrent() ? 'ready' : 'invitation';
    } catch { return 'unavailable'; }
  }

  const canReadMembersOnly = async () => await memberState() === 'ready';
  const profilesEnabled = () => Boolean(space?.uri && space.canReadClubProfiles);
  return {
    needsGrant, grant,
    canOfferConsent: () => viewer && viewer === space?.authority ? isCurrent() : onRoster(),
    readDiscussion,
    canReadMembersOnly,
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
    async checkVisit() {
      if (!await grant()) return 'reauthorize';
      return (await readDiscussion()).state;
    },
    // My clubs waits for a batch of independent Space reads before showing titles.
    confirmVisit: memberState,
  };
}
