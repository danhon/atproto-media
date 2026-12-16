import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { SpaceClient } from '@atproto/lex-space';
import { clubPostCollection as posts, clubSpaceType, createClubSpace } from '../../src/club-space.mjs';
import { compareRejoin } from './rejoin.mjs';

export async function exerciseDeparture({ begin, net, authorize, client, didResolver, authority, member }) {
  const { pds: host, extraPdses: [guest] } = net;
  async function fixture(key) {
    const scope = `space:${clubSpaceType}?skey=${key}&collection=${posts}&authority=`;
    const discussion = '&action=read&action=create';
    const manager = await authorize(host, authority, key + '-host', scope + 'self' + discussion + '&manage=create&manage=update');
    const grant = (name, actions) => authorize(guest, member, key + '-' + name, scope + encodeURIComponent(authority) + actions);
    const reader = await grant('member', discussion);
    let schema;
    const club = createClubSpace({
      authority, key, oauth: { client: client(manager, reader) },
      openSpace(type, ref, { agent }) {
        schema = type;
        return SpaceClient.openSpace(type, ref, { agent, didResolver });
      },
    });
    assert.equal(await club.create(authority), 'created');
    await club.member(authority, member, true);
    const open = (agent, uri = club.uri) => SpaceClient.openSpace(schema, uri, { agent, didResolver });
    return {
      club, hostSpace: () => open(manager), memberSpace: () => open(reader),
      writer: async () => open(await grant('writer', discussion + '&action=update')),
      cleanup: async name => open(await grant(name, '&action=read_self&action=delete')),
      open,
    };
  }

  await compareRejoin({ begin, net, fixture, authority, member });
  await cleanupPair({ begin, net, fixture, authority, member });
  await retryExperiment({ begin, net, fixture, authority, member });
  await interruptedCleanup({ begin, fixture, guest, authority, member });
}

const keyOf = uri => uri.split('/').at(-1);
const synthetic = text => ({ $type: posts, topic: 'episode-1', text, createdAt: new Date().toISOString() });
const fails = (method, status, error) => e => (e.method?.nsid ?? e.method) === 'com.atproto.space.' + method
  && e.status === status && e.error === error;

// Follow every cursor. A failed page must never produce a successful inventory.
async function inventory(space, limit = 50) {
  const seen = new Set();
  const records = new Map();
  let cursor;
  do {
    const page = await space.list(posts, { cursor, limit });
    for (const { rkey, cid, valid } of page.records) {
      assert.ok(valid && cid && !records.has(rkey));
      records.set(rkey, cid);
    }
    cursor = page.cursor;
    assert.ok(!seen.has(cursor));
    seen.add(cursor);
  } while (cursor);
  return records;
}

async function cleanupPair({ begin, net, fixture, authority, member }) {
  const control = await fixture('control');
  const other = await control.club.post(member, 'episode-1', 'Separate club');
  const otherRecord = await control.memberSpace().get(posts, { rkey: keyOf(other) });
  const clubs = [];

  for (const before of [true, false]) {
    begin(before ? 'cleanup before removal' : 'cleanup after removal');
    const { club, memberSpace, hostSpace, writer, cleanup, open } = await fixture(before ? 'before' : 'after');
    const root = await club.post(member, 'kickoff', 'Member opening', { subject: 'A title' });
    const answer = await club.post(authority, 'kickoff', 'Preserve this Reply', { root, parent: root });
    const hostPost = await club.post(authority, 'episode-1', 'Host opening');
    const reply = await club.post(member, 'episode-1', 'Member Reply', { root: hostPost, parent: hostPost });
    const controls = await inventory(hostSpace());
    assert.equal(controls.size, 2);

    // A second client pushes the oldest Posts beyond TV Club's 4 x 50 scan.
    const independent = await writer();
    for (let i = 0; i < 5; i++) {
      await independent.applyWrites(op => Array.from({ length: 40 }, (_, j) =>
        op.create(synthetic('Synthetic post ' + (i * 40 + j)))));
    }
    await net.processAll();
    const page = await club.read(authority, 'episode-1');
    assert.equal(page.state, 'ready');
    assert.equal(page.partial, true);
    const existing = await cleanup('cleanup');
    const expected = await inventory(existing);
    assert.equal(expected.size, 202);
    for (const uri of [root, reply]) assert.ok(expected.has(keyOf(uri)));
    assert.deepEqual(await inventory(independent), expected);

    begin('separate grant boundaries');
    await assert.rejects(existing.get(posts, { repo: authority, rkey: keyOf(hostPost) }),
      fails('getDelegationToken', 403, 'ScopeMissingError'));
    await assert.rejects(existing.create(synthetic('Creation denied')), fails('createRecord', 403, 'ScopeMissingError'));
    await assert.rejects(memberSpace().delete(posts, { rkey: keyOf(reply) }), fails('deleteRecord', 403, 'ScopeMissingError'));
    const outside = open(existing.agent, control.club.uri);
    await assert.rejects(outside.list(posts), fails('listRecords', 403, 'ScopeMissingError'));
    await assert.rejects(outside.delete(posts, { rkey: keyOf(other) }), fails('deleteRecord', 403, 'ScopeMissingError'));

    async function revoke() {
      await club.member(authority, member, false);
      assert.equal((await club.inviteRoster(authority)).has(member), false);
      assert.deepEqual(await club.read(member, 'kickoff'), { state: 'invitation' });
      await assert.rejects(memberSpace().get(posts, { repo: authority, rkey: keyOf(hostPost) }),
        fails('authorizeSpaceSync', 400, 'SpaceNotFound'));
    }
    if (!before) await revoke();
    begin('complete author inventory and deletion with independent readback');
    assert.deepEqual(await inventory(existing), expected);
    const renewed = await cleanup('renewed');
    assert.deepEqual(await inventory(renewed), expected);
    const keys = [...expected.keys()];
    await existing.delete(posts, { rkey: keys.shift() });
    for (let i = 0; i < keys.length; i += 40) {
      await renewed.applyWrites(op => keys.slice(i, i + 40).map(rkey => op.delete(posts, { rkey })));
    }
    if (before) await revoke();
    await net.processAll();
    assert.equal((await inventory(independent)).size, 0);
    assert.equal((await inventory(renewed)).size, 0);
    for (const uri of [root, reply]) {
      await assert.rejects(hostSpace().get(posts, { repo: member, rkey: keyOf(uri) }),
        fails('getRecord', 400, 'RecordNotFound'));
    }
    assert.deepEqual(await inventory(hostSpace()), controls);
    assert.equal((await hostSpace().get(posts, { rkey: keyOf(answer) })).value.parent, root);
    assert.deepEqual(await control.memberSpace().get(posts, { rkey: keyOf(other) }), otherRecord);
    assert.deepEqual(await club.read(member, 'episode-1'), { state: 'invitation' });
    console.log('202 author Posts cleared', before ? 'before' : 'after', 'revocation. Other author and club intact.');
    clubs.push({ club, memberSpace, answer, hostPost });
  }

  begin('rejoining after verified deletion and writing in one club');
  for (const { club } of clubs) await club.member(authority, member, true);
  const [a] = clubs;
  const later = await a.club.post(member, 'episode-1', 'New Reply', { root: a.hostPost, parent: a.hostPost });
  await net.processAll();
  for (const delay of [0, 2000]) {
    await sleep(delay);
    for (const { club, memberSpace, answer, hostPost } of clubs) {
      const records = await inventory(memberSpace());
      assert.deepEqual([...records.keys()], club === a.club ? [keyOf(later)] : []);
      for (const [topic, retained] of [['kickoff', answer], ['episode-1', hostPost]]) {
        const page = await club.read(authority, topic);
        assert.equal(page.partial, false);
        assert.ok(page.posts.some(row => row.uri === retained));
        assert.deepEqual(page.posts.filter(row => row.author === member).map(row => row.uri),
          club === a.club && topic === 'episode-1' ? [later] : []);
      }
    }
  }
  console.log('No old Posts returned. The surviving Host Reply still references the former author.');
}

// Characterize the pinned address-only API. These interleavings deliberately
// exercise unsafe retries on disposable records. Never replay them in TV Club.
async function retryExperiment({ begin, net, fixture, authority, member }) {
  begin('edit between inventory and deletion');
  const { club, cleanup, writer } = await fixture('retry');
  const owner = await writer();
  const old = await cleanup('original');
  const initial = await owner.create(synthetic('Original'));
  const rkey = keyOf(initial.uri);
  const saved = await old.get(posts, { rkey });
  assert.equal(saved.cid, initial.cid);
  const edit = await owner.put(synthetic('Concurrent edit'), { rkey });
  assert.notEqual(edit.cid, saved.cid);
  assert.equal((await owner.get(posts, { rkey })).cid, edit.cid);
  await old.delete(posts, { rkey });
  await assert.rejects(owner.get(posts, { rkey }), fails('getRecord', 400, 'RecordNotFound'));
  console.log('BLOCKER address-only deletion removed the concurrent edit.');

  for (const identical of [false, true]) {
    begin(identical ? 'key reuse with identical bytes' : 'lost acknowledgement and key reuse after rejoining');
    const value = synthetic('Before departure');
    const original = await owner.create(value);
    const key = keyOf(original.uri);
    await net.processAll();
    await club.member(authority, member, false);
    const remove = () => old.delete(posts, { rkey: key });
    await remove(); // Discard the successful result. A separate observer verifies the commit.
    assert.equal((await inventory(owner)).size, 0);
    await club.member(authority, member, true);
    assert.equal((await club.inviteRoster(authority)).has(member), true);
    const replacement = await owner.create(identical ? value : synthetic('After rejoining'), { rkey: key });
    assert.equal(replacement.uri, original.uri);
    assert.equal(replacement.cid === original.cid, identical);
    assert.equal((await owner.get(posts, { rkey: key })).cid, replacement.cid);
    await remove();
    await assert.rejects(owner.get(posts, { rkey: key }), fails('getRecord', 400, 'RecordNotFound'));
    console.log('BLOCKER old delete removed the replacement with', identical ? 'the same CID.' : 'a different CID.');
  }
}

async function interruptedCleanup({ begin, fixture, guest, authority, member }) {
  begin('interrupted inventory and withdrawn cleanup grant');
  const { club, cleanup, memberSpace } = await fixture('interrupted');
  const author = memberSpace();
  await author.create(synthetic('First'));
  await author.create(synthetic('Second'));
  const old = await cleanup('original');
  const expected = await inventory(old);
  assert.equal(expected.size, 2);
  await club.member(authority, member, false);
  // Inject an outage after a real first page. Inventory must reject instead of
  // returning a partial set. Do the same with actual grant withdrawal below.
  const interrupted = interrupt => inventory({
    async list(collection, options) {
      if (options.cursor) await interrupt();
      return old.list(collection, options);
    },
  }, 1);
  const outage = new DOMException('Fixture timeout', 'TimeoutError');
  await assert.rejects(interrupted(() => { throw outage; }), error => error === outage);
  const issuer = guest.ctx.oauthProvider.tokenManager;
  const token = await issuer.findToken((await old.agent.getTokenSet()).access_token);
  assert.ok(token?.id);
  await assert.rejects(interrupted(() => issuer.deleteToken(token.id)), error => error.status === 401);
  assert.equal(await issuer.getTokenInfo(token.id), null);
  await assert.rejects(old.delete(posts, { rkey: expected.keys().next().value }), error => error.status === 401);
  console.log('Timeout aborted inventory. Issuer revocation denied the next page and deletion.');
  const fresh = await cleanup('fresh');
  assert.deepEqual(await inventory(fresh), expected);
  assert.deepEqual(await club.read(member, 'episode-1'), { state: 'invitation' });
  console.log('A new seeded cleanup grant listed all Posts while access remained revoked.');
}
