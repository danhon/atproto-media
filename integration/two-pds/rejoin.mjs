import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { clubPostCollection } from '../../src/club-space.mjs';

// No deletes here. If re-invitation or elapsed time restores history, both
// clubs should recover. If a new write restores the writer, only A should.
export async function compareRejoin({ begin, net, fixture, authority, member }) {
  begin('two clubs with earlier Replies across two Topics');
  const clubs = [await fixture('returna'), await fixture('returnb')];
  for (const item of clubs) {
    item.threads = [];
    for (const topic of ['kickoff', 'episode-1']) {
      const root = await item.club.post(authority, topic, 'Synthetic opening');
      const reply = await item.club.post(member, topic, 'Synthetic earlier Reply', { root, parent: root });
      item.threads.push({ topic, root, reply });
    }
  }

  const get = (space, repo, uri) => space.get(clubPostCollection, { repo, rkey: uri.split('/').at(-1) });
  async function sample({ club, hostSpace, memberSpace, threads }, invited) {
    assert.equal((await club.inviteRoster(authority)).has(member), invited);
    const root = threads[0].root;
    if (invited) {
      assert.equal((await get(memberSpace(), authority, root)).uri, root);
    } else {
      assert.deepEqual(await club.read(member, 'kickoff'), { state: 'invitation' });
      await assert.rejects(() => get(memberSpace(), authority, root), error =>
        error.status === 400 && error.error === 'SpaceNotFound'
          && (error.method?.nsid ?? error.method) === 'com.atproto.space.authorizeSpaceSync');
    }

    const host = hostSpace();
    let writer;
    for await (const entry of host.writers()) if (entry.repo === member) writer = entry.$type;
    let visible = 0;
    for (const { topic, root, reply, later } of threads) {
      const page = await club.read(authority, topic);
      assert.equal(page.state, 'ready');
      assert.equal(page.partial, false);
      assert.ok(page.posts.some(post => post.uri === root));
      if (later) assert.ok(page.posts.some(post => post.uri === later));
      if (page.posts.some(post => post.uri === reply)) visible++;
      // The Host knows the old address independently of the writer list.
      const direct = await get(host, member, reply);
      assert.equal(direct.uri, reply);
      assert.equal(direct.value.parent, root);
    }
    return { writer, visible };
  }

  async function compare(stage, invited, active) {
    begin(stage);
    await net.processAll();
    const pair = await Promise.all(clubs.map(item => sample(item, invited)));
    console.log('A/B member writer state and earlier Replies visible via TV Club (both directly readable)', pair);
    assert.deepEqual(pair, active.map(writes => writes
      ? { writer: 'com.atproto.space.defs#repoWrite', visible: 2 }
      : { writer: 'com.atproto.space.defs#repoRemoved', visible: 0 }));
  }

  await compare('original writers', true, [true, true]);
  for (const { club } of clubs) await club.member(authority, member, false);
  await compare('both removed', false, [false, false]);
  for (const { club } of clubs) await club.member(authority, member, true);
  await compare('both invited again', true, [false, false]);
  const { club, threads: [first] } = clubs[0];
  first.later = await club.post(member, first.topic, 'Synthetic new Reply', { root: first.root, parent: first.root });
  await compare('new Reply in A only', true, [true, false]);
  await sleep(2000);
  await compare('same two clubs after a further two seconds', true, [true, false]);
}
