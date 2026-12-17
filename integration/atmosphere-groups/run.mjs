import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { TestNetworkNoAppView } from '@atproto/dev-env';
import { createDidResolver } from '@atproto-labs/did-resolver';
import { SpaceClient } from '@atproto/lex-space';
import { JoseKey, OAuthSession } from '@atproto/oauth-client-node';
import { clubPostCollection, clubSpaceType, createClubSpace } from '../../src/club-space.mjs';

const host = 'http://localhost:2600';
const aud = 'did:web:groups.test';
const digest = value => createHash('sha256').update(value).digest('base64url');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const topic = 'episode-1';

async function checked(response) {
  const value = JSON.parse((await response.text()) || '{}');
  if (!response.ok) throw Object.assign(new Error(), { status: response.status, error: value.error });
  return value;
}

async function person(pds, handle) {
  const { did, accessJwt } = await checked(await fetch(pds.url + '/xrpc/com.atproto.server.createAccount', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ handle, email: handle + '@example.test', password: randomBytes(24).toString('hex') }),
  }));
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  let nonce;
  // Each administrator authenticates with a fresh PDS service token and
  // binds the group's token to their own ephemeral key.
  async function request(path, init, token) {
    const htu = new URL(path, host);
    assert.equal(htu.origin, host);
    htu.search = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const headers = new Headers(init.headers);
      const proof = { jti: randomUUID(), iat: Math.floor(Date.now() / 1000), htm: init.method, htu: htu.href, nonce };
      if (token) {
        headers.set('authorization', 'DPoP ' + token);
        proof.ath = digest(token);
      } else {
        const params = new URLSearchParams({ aud, lxm: htu.pathname.split('/').at(-1) });
        const auth = await checked(await fetch(pds.url + '/xrpc/com.atproto.server.getServiceAuth?' + params, {
          headers: { authorization: 'Bearer ' + accessJwt },
        }));
        headers.set('authorization', 'Bearer ' + auth.token);
      }
      const data = encode({ alg: 'ES256', typ: 'dpop+jwt', jwk }) + '.' + encode(proof);
      headers.set('dpop', data + '.' + sign('sha256', Buffer.from(data),
        { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url'));
      const response = await fetch(new URL(path, host), { ...init, headers, redirect: 'error' });
      const offered = response.headers.get('dpop-nonce');
      nonce = offered || nonce;
      if (attempt || !offered || ![400, 401].includes(response.status)) return response;
      const challenge = await response.clone().json().catch(() => null);
      if (challenge?.error !== 'use_dpop_nonce') return response;
      await response.body?.cancel();
    }
  }
  const call = async (method, body) => checked(await request('/xrpc/org.atgrp.' + method, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  async function asGroup(group, space) {
    const auth = await call('internal.getGroupAuth', { group, space });
    assert.equal(auth.did, group);
    return { did: group, fetchHandler: (path, init) => request(path, init, auth.accessJwt) };
  }
  async function indexed(group, space) {
    const params = new URLSearchParams({ group, space, collection: clubPostCollection });
    return checked(await request('/xrpc/org.atgrp.internal.listSpaceRecords?' + params, { method: 'GET' }));
  }
  return { did, pds, call, asGroup, indexed };
}

// Same local token issuer as integration/two-pds. No interactive consent.
async function personal({ pds, did }, group, skey) {
  const provider = pds.ctx.oauthProvider;
  const scope = 'atproto space:' + clubSpaceType + '?skey=' + skey + '&collection=' + clubPostCollection
    + '&action=read&action=create&authority=' + encodeURIComponent(group);
  const redirect_uri = 'http://127.0.0.1/guest';
  const client_id = 'http://localhost?' + new URLSearchParams({ redirect_uri, scope });
  const client = await provider.clientManager.getClient(client_id);
  const { account } = await provider.accountManager.getAccount(did);
  const dpopKey = await JoseKey.generate();
  const grant = await provider.tokenManager.createToken(client, { method: 'none' }, {}, account, null,
    { client_id, redirect_uri, scope, response_type: 'code', dpop_jkt: await dpopKey.deriveJwkThumbprint() }, randomUUID());
  return new OAuthSession({
    dpopKey, dpopNonces: new Map(), serverMetadata: provider.metadata, runtime: { sha256: digest },
  }, did, {
    getSession: async () => ({ tokenSet: { ...grant, aud: pds.url } }),
    async delStored() {},
  });
}

const syncRefused = error => error.status === 400 && error.error === 'SpaceNotFound'
  && error.method?.nsid === 'com.atproto.space.authorizeSpaceSync';

async function checkAudience({ net, group, members, first, second, item, setup, checkRecord }) {
  // The broad member grant above cannot show whether the narrower policy
  // separates administration and participation. Use another Space and fresh
  // users. Both routes must return the contributor's exact Post to a Reader.
  async function writeAsGroup(space, method, record, rkey) {
    const manager = await first.asGroup(group, space);
    await checked(await manager.fetchHandler('/xrpc/com.atproto.space.' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ space, repo: group, collection: record.$type, rkey, record }),
    }));
  }
  const reader = await person(net.pds, 'rae.test');
  const contributor = await person(net.extraPdses[0], 'sam.test2');
  const member = await person(net.pds, 'noor.test');
  for (const role of ['club-reader', 'club-contributor']) {
    await writeAsGroup(members, 'createRecord', { $type: 'org.atgrp.role', displayName: role }, role);
  }
  // The synthetic members have only the default role before assignment.
  const createdAt = new Date().toISOString();
  const assign = (who, ...extras) => writeAsGroup(members, 'putRecord',
    { $type: 'org.atgrp.membership', roles: ['member', ...extras], createdAt }, who.did);
  for (const who of [reader, contributor, member]) {
    await writeAsGroup('at:space/' + who.did + '/org.atgrp.inbox/self', 'createRecord',
      { $type: 'org.atgrp.invite', createdAt });
    assert.equal((await who.call('requestJoin', { group })).status, 'admitted');
  }
  await assign(contributor, 'club-contributor');
  const narrow = await setup('audience', first, {
    $type: 'org.atgrp.policy', unlisted: true, publicRead: false,
    grants: [{ role: 'club-reader', read: true }, { role: 'club-contributor', read: true, write: true }],
  });
  const sample = { ...item, text: 'Synthetic club-specific Post', createdAt: new Date().toISOString() };
  const post = await (await narrow.fresh(contributor)).create(sample);
  await net.processAll();
  const directRead = who => checkRecord(narrow, who, post.uri, contributor);
  const indexedRead = who => who.indexed(group, narrow.space);
  async function expectDenied(who, label) {
    await assert.rejects(directRead(who), syncRefused);
    await assert.rejects(indexedRead(who), error => error.status === 401 && error.error === 'NotAuthorized');
    console.log(label, 'refused by both routes');
  }
  await expectDenied(reader, 'Before Reader assignment');
  await assign(reader, 'club-reader');
  assert.deepEqual(await directRead(reader), sample);
  // Writer notifications can arrive after a successful read by address.
  for (let attempt = 0; ; attempt++) {
    const { records } = await indexedRead(reader);
    if (records.length) {
      assert.equal(records.length, 1);
      assert.equal(records[0].uri, post.uri);
      assert.deepEqual(records[0].value, sample);
      break;
    }
    assert.ok(attempt < 39, 'Reader did not receive the indexed Post');
    await sleep(250);
  }
  console.log('Contributor posted. Reader matched it by address and through the host index.');
  await expectDenied(first, 'Nonparticipating founder');
  await expectDenied(second, 'Nonparticipating administrator');
  await expectDenied(member, 'Ordinary member');
  await assign(reader);
  await expectDenied(reader, 'After Reader removal');
  assert.equal((await indexedRead(contributor)).records[0].uri, post.uri);
}

async function trial(net) {
  const first = await person(net.pds, 'rowan.test');
  const second = await person(net.extraPdses[0], 'kai.test2');
  console.log('Creating group');
  const { did: group, members } = await first.call('internal.createGroup', {
    handle: 'society.test', displayName: 'Synthetic society', joinPolicy: 'invite',
    metaPublicRead: false, stewards: [{ did: second.did }],
  });
  assert.match(group, /^did:plc:/);
  const didResolver = createDidResolver({ plcDirectoryUrl: net.plc.url });
  async function setup(key, admin, policy) {
    console.log('Creating', key);
    const space = 'at:space/' + group + '/' + clubSpaceType + '/' + key;
    const adminSession = await admin.asGroup(group, space);
    const created = await checked(await adminSession.fetchHandler('/xrpc/com.atproto.space.createSpace', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spaceType: clubSpaceType, skey: key, policy }),
    }));
    assert.equal(created.space, space);
    const manager = await first.asGroup(group, space);
    let observed;
    const observedManager = {
      did: group,
      async fetchHandler(path, init) {
        const response = await manager.fetchHandler(path, init);
        if (response.ok && new URL(path, host).pathname === '/xrpc/com.atproto.space.getSpace') {
          observed = await response.clone().json();
        }
        return response;
      },
    };
    const sessions = [observedManager, await personal(first, group, key), await personal(second, group, key)];
    let open;
    const club = createClubSpace({
      authority: group, key, oauth: { client: { restore: did => sessions.find(s => s.did === did) } },
      openSpace(schema, ref, { agent }) {
        open = session => SpaceClient.openSpace(schema, ref, { agent: {
          did: session.did, fetchHandler: (...args) => session.fetchHandler(...args),
        }, didResolver });
        return SpaceClient.openSpace(schema, ref, { agent, didResolver });
      },
    });
    // Capture the app's schema and reference even if its roster check refuses
    // this policy. Probe protocol access separately with fresh personal grants.
    async function checkRoster(expected) {
      observed = undefined;
      const state = await club.rosterState(second.did);
      // An unavailable response alone could also mean the host was unreachable.
      assert.equal(observed?.space, space);
      assert.equal(observed.policy.$type, policy.$type);
      if (policy.grants) assert.deepEqual(observed.policy.grants, policy.grants);
      if (policy.unlisted) {
        assert.equal(observed.policy.unlisted, true);
        assert.equal(observed.policy.publicRead ?? false, false);
      }
      assert.equal(state, expected);
    }
    await checkRoster(key === 'direct' ? 'invitation' : 'unavailable');
    return { space, club, checkRoster, fresh: async who => open(await personal(who, group, key)) };
  }
  const direct = await setup('direct', first, {
    $type: 'com.atproto.memberspace.policy', publicRead: false, publicWrite: false, publishMembers: false,
  });
  const roles = await setup('roles', second, {
    $type: 'org.atgrp.policy', grants: [{ role: 'member', read: true, write: true }],
  });
  console.log('Adding direct grants');
  await direct.club.member(group, first.did, true);
  await direct.club.member(group, second.did, true);
  await direct.checkRoster('ready');
  console.log('Posting');
  const uri = await direct.club.post(first.did, topic, 'Synthetic opening');
  await net.processAll();
  async function checkRecord(fixture, viewer, address, author) {
    const client = await fixture.fresh(viewer);
    const record = await client.get(clubPostCollection, { repo: author.did, rkey: address.split('/').at(-1) });
    assert.equal(record.uri, address);
    return record.value;
  }
  async function checkWriters(fixture) {
    // PDS writer notifications are asynchronous. Never treat an empty
    // discussion as proof that the records were inaccessible.
    const client = await fixture.fresh(second);
    for (let i = 0; i < 40; i++) {
      const { body } = await client.listWriters({ limit: 25 });
      const writers = new Set(body.repos.map(row => row.repo));
      if (writers.has(first.did) && writers.has(second.did)) return;
      await sleep(250);
    }
    assert.fail('Missing writer notifications');
  }
  await checkRecord(direct, second, uri, first);
  const reply = await direct.club.post(second.did, topic, 'Synthetic reply', { root: uri, parent: uri });
  await net.processAll();
  await checkRecord(direct, first, reply, second);
  await checkWriters(direct);
  const result = await direct.club.read(second.did, topic);
  assert.equal(result.state, 'ready');
  assert.equal(result.partial, false);
  assert.equal(result.posts.length, 2);
  const opening = result.posts.find(post => post.uri === uri);
  const answer = result.posts.find(post => post.uri === reply);
  assert.equal(opening.author, first.did);
  assert.equal(answer.author, second.did);
  assert.equal(answer.root, uri);
  assert.equal(answer.parent, uri);
  console.log('Direct grants passed TV Club history and Reply checks');

  const item = { $type: clubPostCollection, topic: opening.topic, text: 'Group roles', createdAt: new Date().toISOString() };
  const created = await (await roles.fresh(first)).create(item);
  await net.processAll();
  const roleOpening = await checkRecord(roles, second, created.uri, first);
  assert.deepEqual(roleOpening, item);
  const roleReply = {
    ...item, root: created.uri, parent: created.uri, text: 'Role reply', createdAt: new Date().toISOString(),
  };
  const response = await (await roles.fresh(second)).create(roleReply);
  await net.processAll();
  assert.deepEqual(await checkRecord(roles, first, response.uri, second), roleReply);
  await checkWriters(roles);
  await roles.checkRoster('unavailable');
  console.log('Native roles passed protocol reads and writes. TV Club refused this policy.');

  await checkAudience({ net, group, members, first, second, item, setup, checkRecord });

  await second.call('leaveGroup', { group });
  assert.ok((await direct.club.inviteRoster(group)).has(second.did));
  await checkRecord(direct, second, uri, first);
  await assert.rejects(checkRecord(roles, second, created.uri, first), syncRefused);
  await checkRecord(roles, first, created.uri, first);
  console.log('Group departure ended fresh role access and left the direct grant intact');

  await direct.club.member(group, second.did, false);
  await assert.rejects(checkRecord(direct, second, uri, first), syncRefused);
  await checkRecord(direct, first, uri, first);
  console.log('Club removal ended fresh direct access. Founder retained direct and default-role access.');
}

async function main() {
  assert.ok(Object.values(networkInterfaces()).flat().every(iface => iface.internal));
  const net = await TestNetworkNoAppView.create({ extraPdses: 1 });
  const server = spawn('/tmp/group-host', [], { stdio: 'ignore', env: {
    DATA_DIR: '/tmp/data', PLC_URL: net.plc.url, PUBLIC_URL: host, SERVICE_DID: aud,
    DID_WEB_SCHEME: 'http', INVITE_REQUIRED: 'false', RUST_LOG: 'off',
  } });
  const exited = new Promise(resolve => server.once('close', resolve));
  let failed = false;
  server.once('error', () => { failed = true; });
  try {
    for (let i = 0; i < 50; i++) {
      if (failed || server.exitCode !== null) throw new Error();
      const response = await fetch(host + '/xrpc/com.atproto.server.describeServer').catch(() => null);
      if (response?.ok) return await trial(net);
      await sleep(100);
    }
    throw new Error();
  } finally {
    server.kill('SIGTERM');
    await exited;
    await net.close();
  }
}

main().catch(error => {
  console.error('FAIL', error.name, error.stack?.match(/run.mjs:\d+:\d+/)?.[0], error.error, error.status, error.method?.nsid);
  process.exitCode = 1;
});
