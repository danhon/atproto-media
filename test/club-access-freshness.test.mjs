import assert from 'node:assert/strict';
import test from 'node:test';
import { createClubAccess } from '../src/club-access.mjs';
import { pilotClubPath } from '../src/club-address.mjs';
import { clubForSpace } from '../src/club-onboarding.mjs';
import { createClubPublication } from '../src/club-publication.mjs';
import { createMyClubs } from '../src/my-clubs.mjs';
import { openStore } from '../src/store.mjs';

const viewer = 'did:plc:' + 'a'.repeat(24);
const authority = 'did:plc:' + 'b'.repeat(24);
const oauth = { clubGrant: async () => 'member' };

test('My clubs offers retry for an incomplete final roster but omits revoked invitations silently', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const publication = createClubPublication({ store, hosting: true });
  let state = 'unavailable';
  const pilotSpace = {
    authority, oauth, read: async () => ({ state: 'ready' }),
    rosterState: async () => state,
    canReadClubProfiles: async () => false,
  };
  const clubs = createMyClubs({ store, publication, pilotSpace });
  clubs.recordVisit(viewer, pilotClubPath, Date.now());
  for (state of ['unavailable', 'invitation']) {
    const dashboard = await clubs.forAccount(viewer, () => true);
    assert.deepEqual(dashboard.memberClubs, []);
    assert.equal(dashboard.lastClub, undefined);
    assert.equal(dashboard.unavailable, state === 'unavailable');
  }
});

for (const during of ['viewer check', 'final roster']) {
  test('My clubs drops a membership revoked during another Space’s ' + during, async t => {
    const store = openStore(':memory:');
    t.after(() => store.close());
    const publication = createClubPublication({ store, hosting: true });
    const club = clubForSpace(authority, 'fixture');
    store.set('hosted-club', club.path, { ...club, status: 'ready', title: 'Private club' });
    let invited = true;
    const fast = {
      authority, oauth, uri: club.spaceUri,
      read: async () => ({ state: invited ? 'ready' : 'invitation' }),
      canReadClubProfiles: async () => invited,
    };
    let reads = 0;
    let clock = 0;
    const pilotSpace = {
      authority, oauth,
      async read() {
        if (++reads === 2 && during === 'viewer check') {
          await new Promise(resolve => setImmediate(resolve));
          invited = false;
        }
        return { state: 'ready' };
      },
      async rosterState() {
        if (during === 'final roster') {
          await new Promise(resolve => setImmediate(resolve));
          invited = false;
          clock += 1500;
        }
        return 'ready';
      },
    };
    const clubs = createMyClubs({ store, publication, pilotSpace, hostedClubSpace: () => fast, elapsed: () => clock });
    clubs.recordVisit(viewer, pilotClubPath, Date.now() - 1_000);
    clubs.recordVisit(viewer, club.path, Date.now());
    const dashboard = await clubs.forAccount(viewer, () => true);
    assert.deepEqual(dashboard.memberClubs.map(item => item.path), [pilotClubPath]);
    assert.equal(dashboard.lastClub.path, pilotClubPath);
    assert.equal(dashboard.unavailable, false);
  });
}

test('My clubs withholds a shortcut when a final grant check delays release', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  let elapsed = 0;
  let confirmed = false;
  const pilotSpace = {
    authority, read: async () => ({ state: 'ready' }),
    rosterState: async () => { confirmed = true; return 'ready'; },
    oauth: { async clubGrant() { if (confirmed) elapsed += 1500; return 'member'; } },
  };
  const publication = createClubPublication({ store, hosting: true });
  const clubs = createMyClubs({ store, publication, pilotSpace, elapsed: () => elapsed });
  clubs.recordVisit(viewer, pilotClubPath, Date.now());
  const dashboard = await clubs.forAccount(viewer, () => true);
  assert.deepEqual(dashboard.memberClubs, []);
  assert.equal(dashboard.lastClub, undefined);
  assert.equal(dashboard.unavailable, true);
});

test('membership can change between the roster check and the viewer credential response', async () => {
  let invited = true;
  const space = {
    authority, oauth, uri: clubForSpace(authority, 'fixture').spaceUri,
    canReadClubProfiles: async () => invited,
    async read() {
      const state = invited ? 'ready' : 'invitation';
      invited = false;
      return { state };
    },
  };
  const access = createClubAccess({ space, viewer, accountMode: true, privateClub: true, isCurrent: () => true });
  assert.deepEqual(await access.releaseDiscussion({ state: 'ready' }), { allowed: false, canEditProfile: false });
  invited = true;
  assert.equal(await access.canUseProfiles(), false);
});
