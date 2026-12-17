import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { createDidResolver } from '@atproto-labs/did-resolver';
import { l } from '@atproto/lex';
import { SpaceClient } from '@atproto/lex-space';
import { writeSpaceMetaStar } from '@atproto/space';
import club from '../../lexicons/clubspace.json' with { type: 'json' };
import posts from '../../lexicons/clubpost.json' with { type: 'json' };
import { personal } from './personal.mjs';

// The fictional founder approves a migration explicitly. This separate
// browser client is never used for TV Club organizer or personal grants.
export async function checkImported({ host, net, rowan, kai, group, members, manager, call, approve }) {
  const key = 'imported';
  const policy = { $type: 'org.atgrp.policy', unlisted: true, publicRead: false,
    grants: [{ role: 'admin', read: true, write: true }] };
  const auth = async address => (await call('org.atgrp.internal.getGroupAuth', { group, space: address })).accessJwt;
  const member = 'org.atgrp.membership';
  const assigned = await manager.call('com.atproto.space.putRecord', await auth(members), {
    repo: group, space: members, collection: member, rkey: kai.did,
    record: { $type: member, roles: ['member'], createdAt: new Date().toISOString() },
  });
  assert.equal(assigned.status, 200);
  const control = 'control';
  const address = skey => 'at:space/' + group + '/' + club.id + '/' + skey;
  for (const skey of [control, key]) {
    const setup = await manager.call('com.atproto.space.createSpace', await auth(address(skey)), {
      spaceType: club.id, skey, policy,
    });
    assert.equal(setup.body.space, address(skey));
  }
  const type = 'com.atproto.memberspace.member';
  const grant = { key: type + '/' + kai.did, value: { $type: type, read: true, write: false } };
  // Apply the same migration to both Spaces. Keep the scopes separate.
  for (const skey of [control, key]) {
    const scope = 'atproto space:' + club.id + '?skey=' + skey + '&manage=create&manage=update';
    const clientId = 'http://localhost/?' + new URLSearchParams({ redirect_uri: 'http://127.0.0.1/callback', scope });
    const policyState = skey === control ? [] : [grant];
    await approve({ clientId, state: randomUUID(), async complete(back, client) {
      const tokens = await client.exchange(back);
      assert.ok(tokens.sub === group && tokens.member === rowan.did);
      assert.equal(tokens.scope, scope);
      const result = await client.send(host + '/xrpc/com.atproto.space.importSpaceMeta', {
        method: 'POST', headers: { 'content-type': 'application/vnd.dasl.star' },
        body: await buffer(writeSpaceMetaStar({ space: address(skey), policy, policyState, writers: [] })),
      }, tokens.access_token);
      assert.ok(result.status >= 200 && result.status < 300);
      console.log('Founder approved the synthetic Space import.', skey);
    } });
  }
  const schema = l.space('any', club.id, [l.record(posts.defs.main.key, posts.id,
    l.object({ topic: l.string(), text: l.string(), createdAt: l.string() }))]);
  const didResolver = createDidResolver({ plcDirectoryUrl: net.plc.url });
  async function open({ did }, skey) {
    const session = await personal({ did, pds: net.pds }, group, skey);
    return SpaceClient.openSpace(schema, address(skey), { didResolver,
      agent: { did, fetchHandler: (...args) => session.fetchHandler(...args) } });
  }
  const method = 'org.atgrp.internal.listSpaceRecords';
  for (const skey of [control, key]) {
    const sample = { $type: posts.id, topic: 'episode-1', text: 'Fictional ' + skey, createdAt: new Date().toISOString() };
    const { uri } = await (await open(rowan, skey)).create(sample);
    await net.processAll();
    const read = async who => (await open(who, skey)).get(posts.id, { repo: rowan.did, rkey: uri.split('/').at(-1) });
    const direct = await read(rowan);
    assert.equal(direct.uri, uri);
    assert.deepEqual(direct.value, sample);
    const index = async who => manager.send(host + '/xrpc/' + method + '?'
      + new URLSearchParams({ group, space: address(skey), collection: posts.id }),
      { method: 'GET', headers: await who.service(method) });
    // The host indexes personal writes asynchronously. Establish a positive
    // read for this exact Post before interpreting a second person's denial.
    for (let attempt = 0; ; attempt++) {
      const controlRead = await index(rowan);
      assert.equal(controlRead.status, 200);
      const indexed = controlRead.body.records.find(record => record.uri === uri);
      if (indexed) {
        assert.deepEqual(indexed.value, sample);
        break;
      }
      assert.ok(attempt < 39, 'Missing indexed control Post');
      await sleep(250);
    }
    const response = await index(kai);
    assert.equal(response.status, 401);
    assert.equal(response.body.error, 'NotAuthorized');
    if (skey === control) {
      await assert.rejects(read(kai), err => err.error === 'SpaceNotFound'
        && err.method?.nsid === 'com.atproto.space.authorizeSpaceSync');
    } else {
      const record = await read(kai);
      assert.equal(record.uri, uri);
      assert.deepEqual(record.value, sample);
    }
  }
  console.log('Imported read grant applies independently of roles. Hold qualification.');
}
