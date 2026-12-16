import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { TestNetworkNoAppView } from '@atproto/dev-env';
import { createDidResolver } from '@atproto-labs/did-resolver';
import { SpaceClient } from '@atproto/lex-space';
import { JoseKey, OAuthSession } from '@atproto/oauth-client-node';
import { clubPostCollection, clubSpaceType, createClubSpace } from '../../src/club-space.mjs';
import { mediaCollections } from '../../src/record-contract.mjs';
import { personalWatch } from '../../src/watch.mjs';
import { prepareTiming } from './timing.mjs';
import { exerciseCovers } from './covers.mjs';
import { exerciseDeparture } from './departure.mjs';

const hash = (value, encoding) => createHash('sha256').update(value).digest(encoding);
let stage = 'isolation';
function begin(name) {
  stage = name;
  console.log('Checking', name);
}

async function account(pds, handle) {
  const response = await fetch(pds.url + '/xrpc/com.atproto.server.createAccount', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle, email: handle + '@example.test', password: randomBytes(24).toString('hex') }),
  });
  const { did, error } = await response.json();
  assert.equal(response.status, 200, error);
  assert.match(did, /^did:plc:/);
  return did;
}

// Seed synthetic grants at the local test issuer, leaving token verification,
// proof of possession and scope enforcement to each PDS.
async function authorize(pds, did, name, permission) {
  const provider = pds.ctx.oauthProvider;
  const scope = 'atproto ' + permission;
  const redirect_uri = 'http://127.0.0.1/' + name;
  const client_id = 'http://localhost?' + new URLSearchParams({ redirect_uri, scope });
  const client = await provider.clientManager.getClient(client_id);
  const { account } = await provider.accountManager.getAccount(did);
  const dpopKey = await JoseKey.generate();
  const grant = await provider.tokenManager.createToken(client, { method: 'none' }, {}, account, null,
    { client_id, redirect_uri, scope, response_type: 'code', dpop_jkt: await dpopKey.deriveJwkThumbprint() }, randomUUID());
  assert.equal(grant.sub, did);
  assert.equal(grant.token_type, 'DPoP');
  return new OAuthSession({
    dpopKey, dpopNonces: new Map(), serverMetadata: provider.metadata,
    runtime: { sha256: value => hash(value, 'base64url') },
  }, did, {
    getSession: async () => ({ tokenSet: { ...grant, aud: pds.url } }),
    async delStored() {}, // The fixture has no persistent session store.
  });
}

function client(...sessions) {
  return { async restore(did) {
    const session = sessions.find(item => item.did === did);
    assert.ok(session);
    return session;
  } };
}

async function privateOnly(pds, repo, collection, rkey) {
  // Probe both direct and enumerated public reads while the private record exists.
  const base = pds.url + '/xrpc/com.atproto.repo.';
  const get = await fetch(base + 'getRecord?' + new URLSearchParams({ repo, collection, rkey }));
  assert.equal(get.status, 400);
  assert.equal((await get.json()).error, 'RecordNotFound');
  const list = await fetch(base + 'listRecords?' + new URLSearchParams({ repo, collection }));
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).records, []);
}

async function exercise(net) {
  const { pds: host, extraPdses: [guest] } = net;
  assert.notEqual(host.port, guest.port);
  begin('two ready servers');
  for (const pds of [host, guest]) {
    const health = await fetch(pds.url + '/xrpc/_health');
    assert.equal(health.status, 200);
    assert.ok((await health.json()).version);
  }
  begin('synthetic accounts');
  const authority = await account(host, 'rowan.test');
  const member = await account(guest, 'kai.test2');
  assert.notEqual(member, authority);
  const didResolver = createDidResolver({ plcDirectoryUrl: net.plc.url });
  if (process.argv.includes('--departure')) {
    return exerciseDeparture({ begin, net, authorize, client, didResolver, authority, member });
  }
  begin('separate club grants');
  const key = 'fixture';
  const clubScope = `space:${clubSpaceType}?skey=${key}&collection=${clubPostCollection}&action=read&action=create&authority=`;
  const hostSession = await authorize(host, authority, 'host', clubScope + 'self&manage=create&manage=update');
  const memberSession = await authorize(guest, member, 'member', clubScope + encodeURIComponent(authority));
  let freshMember;
  const club = createClubSpace({
    authority, key, oauth: { client: client(hostSession, memberSession) },
    openSpace(schema, ref, { agent }) {
      const open = () => SpaceClient.openSpace(schema, ref, { agent, didResolver });
      if (agent.did === member) freshMember = open;
      return open();
    },
  });

  begin('invitation and private post');
  assert.equal(await club.create(authority), 'created');
  const topic = 'episode-1';
  assert.equal((await club.read(member, topic)).state, 'invitation');
  await club.member(authority, member, true);
  const root = await club.post(authority, topic, 'Synthetic opening post');
  await net.processAll();
  begin('cross-PDS read and reply');
  const thread = await club.read(member, topic);
  assert.equal(thread.state, 'ready');
  assert.equal(thread.partial, false);
  assert.equal(thread.posts[0].uri, root);
  assert.equal(thread.posts[0].text, 'Synthetic opening post');
  const reply = await club.post(member, topic, 'Synthetic response', { root, parent: root });
  await net.processAll();
  const result = await club.read(authority, topic);
  assert.equal(result.state, 'ready');
  assert.equal(result.partial, false);
  const response = result.posts.find(post => post.uri === reply);
  assert.ok(response);
  assert.equal(response.author, member);
  assert.equal(response.text, 'Synthetic response');
  assert.equal(response.parent, root);
  assert.equal(response.root, root);
  await privateOnly(host, authority, clubPostCollection, root.split('/').at(-1));
  await privateOnly(guest, member, clubPostCollection, reply.split('/').at(-1));

  begin('revocation and fresh authorization');
  const readRoot = space => space.get(clubPostCollection, { repo: authority, rkey: root.split('/').at(-1) });
  const warm = freshMember();
  assert.equal((await readRoot(warm)).uri, root);
  const measure = process.argv.includes('--measure-revocation')
    ? await prepareTiming({ warm, freshMember, didResolver, readRoot, host, authority, root })
    : null;
  await club.member(authority, member, false);
  const removed = Date.now();
  assert.equal((await club.inviteRoster(authority)).has(member), false);
  assert.deepEqual(await club.read(member, topic), { state: 'invitation' });
  // This provider masks the existence of an invitation-only Space. Check the
  // same record as the authority so an actual deletion cannot pass this test.
  const denied = error =>
    error.status === 400 && error.error === 'SpaceNotFound'
      && (error.method?.nsid ?? error.method) === 'com.atproto.space.authorizeSpaceSync';
  await assert.rejects(() => readRoot(freshMember()), denied);
  if (measure) console.log('Roster, TV Club and fresh credential denied by ms', Date.now() - removed);
  const retained = await club.read(authority, topic);
  assert.ok(retained.posts.some(post => post.uri === root));
  try {
    assert.equal((await readRoot(warm)).uri, root);
    console.log('Previously issued credential still reads the root');
  } catch (error) {
    if (!denied(error)) throw error;
    console.log('Previously issued credential required reauthorization and was denied');
  }

  begin('private post after removal');
  const later = await club.post(authority, topic, 'Posted after removal');
  await privateOnly(host, authority, clubPostCollection, later.split('/').at(-1));
  if (measure) {
    begin('retained credentials until expiry');
    await measure({ removed, later, denied });
  }
  const current = await club.read(authority, topic);
  for (const uri of [root, later]) assert.ok(current.posts.some(post => post.uri === uri));
  assert.deepEqual(await club.read(member, topic), { state: 'invitation' });
  await assert.rejects(() => readRoot(freshMember()), denied);
  console.log('Authority still reads both posts. TV Club and fresh credentials still deny the member.');

  begin('independent Personal Space clients');
  const watch = `space:${mediaCollections.watchspace}?authority=self&skey=self&collection=${mediaCollections.watch}&action=read_self&action=delete`;
  const writer = client(await authorize(guest, member, 'writer', watch + '&action=create&manage=create'));
  const checker = client(await authorize(guest, member, 'checker', watch));
  const viewer = { did: member };
  const media = { episode: { uri: `at://${authority}/${mediaCollections.episode}/sample` } };
  await personalWatch.set(viewer, media, true, writer);
  assert.equal(await personalWatch.get(viewer, media, checker), true);
  await privateOnly(guest, member, mediaCollections.watch, hash(media.episode.uri, 'hex'));
  await personalWatch.set(viewer, media, false, checker);
  assert.equal(await personalWatch.get(viewer, media, writer), false);
  await assert.rejects(() => personalWatch.set(viewer, media, true, checker),
    error => error.status === 403 && (error.method?.nsid ?? error.method) === 'com.atproto.space.createRecord');
  assert.equal(await personalWatch.get(viewer, media, writer), false);
  if (!measure) {
    await exerciseCovers({ begin, net, account, authorize, client, privateOnly, didResolver, denied });
  }
}

try {
  assert.ok(Object.values(networkInterfaces()).flat().every(iface => iface.internal), 'Run with --network none');
  begin('network startup');
  const net = await TestNetworkNoAppView.create({ extraPdses: 1 });
  try {
    await exercise(net);
  } finally {
    await net.close();
  }
  console.log(process.argv.includes('--departure')
    ? 'DONE departure experiment, including teardown. Unsafe deletion reproduced. Alpha blocked.'
    : 'PASS two PDSes, including teardown');
} catch (error) {
  // Avoid dumping request headers, bodies, tokens or the assertion's values.
  const cause = error.actual ?? error;
  const location = error.stack?.match(/(?:run|timing|covers|departure|rejoin)\.mjs:\d+:\d+/)?.[0];
  console.error('FAIL', stage, error.name, location, cause?.error ?? '', cause?.status ?? '');
  process.exitCode = 1;
}
