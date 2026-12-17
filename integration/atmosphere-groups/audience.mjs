import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClubAccess } from '../../src/club-access.mjs';
import { clubPostCollection } from '../../src/club-space.mjs';

const policy = {
  $type: 'org.atgrp.policy', unlisted: true, publicRead: false,
  grants: [{ role: 'club-reader', read: true }, { role: 'club-contributor', read: true, write: true }],
};

// This client manages only fresh synthetic memberships with known initial roles.
// It does not exercise production consent or conflict handling.
async function staff({ group, members, first, checked }) {
  async function writeAsGroup(space, method, record, rkey, acting = first) {
    const manager = await acting.asGroup(group, space);
    await checked(await manager.fetchHandler('/xrpc/com.atproto.space.' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ space, repo: group, collection: record.$type, rkey, record }),
    }));
  }
  const createdAt = new Date().toISOString();
  for (const grant of policy.grants) {
    await writeAsGroup(members, 'createRecord', { $type: 'org.atgrp.role', displayName: grant.role }, grant.role);
  }
  await writeAsGroup(members, 'createRecord', {
    $type: 'org.atgrp.role', displayName: 'Organizer', canAssign: policy.grants.map(g => g.role),
    permissions: ['space:org.atgrp.members?skey=self&collection=org.atgrp.membership&action=update'],
  }, 'club-organizer');
  return {
    async admit(who) {
      await writeAsGroup('at:space/' + who.did + '/org.atgrp.inbox/self', 'createRecord',
        { $type: 'org.atgrp.invite', createdAt });
      assert.equal((await who.call('requestJoin', { group })).status, 'admitted');
    },
    assign: (who, extras, acting) => writeAsGroup(members, 'putRecord',
      { $type: 'org.atgrp.membership', roles: ['member', ...extras], createdAt }, who.did, acting),
  };
}

async function inspect({ group, space, who, reader, visible, browseControl, readerAssigned = true }) {
  const view = await who.query('getGroup', { group });
  assert.equal(view.group.displayName, 'Synthetic society');
  assert.ok(view.spaces.some(s => s.uri === browseControl));
  assert.equal(view.spaces.some(s => s.uri === space), visible);
  const roster = await who.query('listMembers', { group });
  assert.equal(roster.cursor, undefined);
  const assignment = roster.members.find(m => m.actor.did === reader.did);
  assert.ok(assignment);
  assert.equal(assignment.roles.some(r => r.role === 'club-reader'), readerAssigned);
}

async function publish({ net, group, club, contributor, item }) {
  const sample = { ...item, text: 'Synthetic club-specific Post', createdAt: new Date().toISOString() };
  const post = await (await club.fresh(contributor)).create(sample);
  await net.processAll();
  async function read(client) {
    const record = await client.get(clubPostCollection, { repo: contributor.did, rkey: post.uri.split('/').at(-1) });
    assert.equal(record.uri, post.uri);
    assert.deepEqual(record.value, sample);
    return record;
  }
  const index = who => who.query('listSpaceRecords', { group, space: club.space, collection: clubPostCollection });
  async function indexed(who) {
    // Notifications may be delayed. Empty responses never count as refusal.
    for (let attempt = 0; ; attempt++) {
      const { records } = await index(who);
      if (records.length) {
        assert.equal(records.length, 1);
        assert.equal(records[0].uri, post.uri);
        assert.deepEqual(records[0].value, sample);
        return;
      }
      assert.ok(attempt < 39, 'The host did not index the Post');
      await sleep(250);
    }
  }
  await indexed(contributor);
  async function checkSnapshot() {
    await net.processAll();
    const client = await club.fresh(contributor);
    const writers = new Map();
    let cursor;
    // The host returns a cursor even after the last nonempty page.
    for (let page = 0; ; page++) {
      assert.ok(page < 5, 'Incomplete writer list');
      const { body } = await client.listWriters({ limit: 25, cursor });
      for (const row of body.repos) writers.set(row.repo, row.$type);
      if (!body.cursor) break;
      cursor = body.cursor;
    }
    assert.equal(writers.get(contributor.did), 'com.atproto.space.defs#repoWrite');
    assert.ok([...writers.keys()].every(did => did === contributor.did || did === group));
    await indexed(contributor);
  }
  async function checkPublication() {
    // An already indexed control says nothing about delayed notifications for
    // later submissions. Recheck both views across a bounded observation window.
    for (let sample = 0; sample <= 4; sample++) {
      if (sample) await sleep(750);
      await checkSnapshot();
    }
    console.log('Only the intended Contributor appeared across five checks over at least three seconds.');
  }
  return { index, indexed, read, checkPublication, freshRead: async who => read(await club.fresh(who)) };
}

export async function checkAudience({ net, group, members, first, second, item, setup, person, checked, syncRefused, browseControl }) {
  const reader = await person(net.pds, 'rae.test');
  const contributor = await person(net.extraPdses[0], 'sam.test2');
  const member = await person(net.pds, 'noor.test');
  const organizer = await person(net.extraPdses[0], 'lee.test2');
  const people = [reader, contributor, member, organizer];
  const manager = await staff({ group, members, first, checked });
  for (const who of people) await manager.admit(who);
  await manager.assign(contributor, ['club-contributor']);
  await manager.assign(organizer, ['club-organizer']);
  const narrow = await setup('audience', first, policy);
  const post = await publish({ net, group, club: narrow, contributor, item });
  async function expectDenied(target, who, label) {
    await assert.rejects(target.freshRead(who), syncRefused);
    await assert.rejects(target.index(who), error => error.status === 401 && error.error === 'NotAuthorized');
    console.log(label, 'refused by both routes');
  }
  await expectDenied(post, reader, 'Before Reader assignment');
  await manager.assign(reader, ['club-reader'], organizer);
  const retained = await narrow.fresh(reader);
  await post.read(retained);
  await post.indexed(reader);
  console.log('Contributor posted. Reader matched it by address and through the host index.');
  const excluded = [[first, 'Founder'], [second, 'Admin'], [organizer, 'Organizer'], [member, 'Ordinary member']];
  for (const [who, label] of excluded) await expectDenied(post, who, label);
  for (const who of [...people, first, second]) {
    await inspect({ group, space: narrow.space, who, reader, visible: [reader, contributor].includes(who), browseControl });
  }
  console.log('Members see assignments. Only participants see the restricted Space in their group view.');
  await manager.assign(organizer, ['club-organizer', 'club-reader']);
  await post.freshRead(organizer);
  await post.indexed(organizer);
  await manager.assign(organizer, ['club-organizer']);
  await expectDenied(post, organizer, 'Organizer after removing just Reader');

  // Everyone has a personal read/create grant for this Space and collection.
  // Distinguish a local write receipt from publication to fellow readers.
  async function checkWrite(club, who, label) {
    const client = await club.fresh(who);
    try {
      await client.create({ ...item, createdAt: new Date().toISOString() });
      console.log(label, 'personal PDS accepted create');
    } catch (error) {
      console.log(label, 'personal write result', error.status, error.error, error.method?.nsid);
      assert.equal(error.method?.nsid, 'com.atproto.space.createRecord');
      assert.equal(error.error, 'SpaceNotFound');
    }
  }
  for (const [who, label] of [...excluded, [reader, 'Reader']]) await checkWrite(narrow, who, label);
  await post.checkPublication();
  await post.indexed(reader);

  const other = await first.call('internal.createGroup', {
    handle: 'society-two.test', displayName: 'Synthetic society', joinPolicy: 'invite', metaPublicRead: false,
  });
  assert.notEqual(other.did, group);
  const otherManager = await staff({ group: other.did, members: other.members, first, checked });
  await otherManager.admit(member);
  await otherManager.assign(member, ['club-contributor']);
  const twin = await setup('audience', first, policy, other.did);
  const alternate = await publish({ net, group: other.did, club: twin, contributor: member, item });
  const guest = await reader.query('getGroup', { group: other.did });
  assert.equal(guest.spaces, undefined);
  assert.equal(guest.roles, undefined);
  await assert.rejects(reader.query('listMembers', { group: other.did }),
    error => error.status === 403 && error.error === 'Forbidden');
  await otherManager.admit(reader);
  assert.equal((await reader.query('getGroup', { group: other.did })).group.displayName, 'Synthetic society');
  await expectDenied(alternate, reader, 'First club Reader in second club');
  await expectDenied(alternate, contributor, 'First club Contributor outside second Group');
  await checkWrite(twin, reader, 'First club Reader in second club');
  await alternate.checkPublication();
  await post.freshRead(reader);

  // The discussion has returned, but has not yet been sent to the browser.
  // Supply a test-only native adapter for TV Club's actual final access check.
  const access = createClubAccess({
    privateClub: true, viewer: reader.did, isCurrent: () => true,
    space: {
      async read() {
        const record = await post.freshRead(reader);
        return { state: 'ready', posts: [record] };
      },
      async rosterState() {
        await post.indexed(reader);
        return 'ready';
      },
    },
  });
  const pending = await access.readDiscussion(item.topic);
  assert.equal(pending.state, 'ready');
  assert.equal((await access.releaseDiscussion(pending)).allowed, true);
  await manager.assign(reader, [], organizer);
  await expectDenied(post, reader, 'After Reader removal');
  assert.equal((await access.releaseDiscussion(pending)).allowed, false);
  await inspect({ group, space: narrow.space, who: reader, reader, visible: false, browseControl, readerAssigned: false });
  console.log('TV Club release check withheld the buffered result after external role loss');
  try {
    await post.read(retained);
    console.log('Retained personal client could still read. Stop qualification.');
  } catch (error) {
    if (!syncRefused(error)) throw error;
    console.log('Retained client refused');
  }
  await checkWrite(narrow, reader, 'Removed Reader');
  await post.checkPublication();
}
