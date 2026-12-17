import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createPrivateKey, createPublicKey, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { OAuthClient } from '../../oauth-app.mjs';
import { createClubOrganizer } from '../../src/club-organizer.mjs';
import { openStore } from '../../src/store.mjs';
import club from '../../lexicons/clubspace.json' with { type: 'json' };

const key = 'welcome';
const collection = 'com.verylittlegravitas.media.clubprofile';
const scope = 'atproto space:' + club.id + '?skey=' + key + '&collection=' + collection + '&action=update';
const clientId = 'http://localhost/?' + new URLSearchParams({ redirect_uri: 'http://127.0.0.1/callback', scope });
const database = '/tmp/organizers.sqlite';
const profile = {
  $type: collection, name: 'Friday Night', welcome: 'Welcome',
  series: 'at://did:web:catalog.test/com.verylittlegravitas.media.series/series',
  season: 'at://did:web:catalog.test/com.verylittlegravitas.media.season/first',
  topics: ['introductions', 'episode-1'],
};
const edited = { ...profile, welcome: 'See you Friday' };

function success(result) {
  if (result.status !== 200) {
    console.error('Unexpected response', result.status, result.body?.error);
    throw new Error();
  }
  return result.body;
}

function restore(config, proof) {
  const client = new OAuthClient(config.issuer, clientId, config.callback);
  const privateKey = createPrivateKey({ format: 'jwk', key: proof.key });
  client.keys = { privateKey, publicKey: createPublicKey(privateKey) };
  return client;
}

function organizer(store, config) {
  return createClubOrganizer({ store, ...config, async revoke({ tokens, proof }) {
    const client = restore(config, proof);
    success(await client.form('/oauth/revoke', { token: tokens.refresh_token }));
    const refused = await client.form('/oauth/token', {
      grant_type: 'refresh_token', refresh_token: tokens.refresh_token,
    });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, 'invalid_grant');
  } });
}

function renew(config, app, actor) {
  return app.renew(actor, async ({ tokens, proof }) => {
    const next = success(await restore(config, proof).form('/oauth/token', {
      grant_type: 'refresh_token', refresh_token: tokens.refresh_token,
    }));
    assert.ok(next.refresh_token !== tokens.refresh_token);
    return next;
  });
}

// The existing personal login is represented by a trusted fixture identity.
// A browser still has to authorize every Group grant with its own account.
function actor({ person, browser }) {
  return { person, browser, current: () => true };
}

export async function organizerTrial({ host, callback, group, members, manager, call, rowan, kai, approve }) {
  const space = 'at:space/' + group + '/' + club.id + '/' + key;
  const config = { issuer: host, clientId, callback, group, space, scope };
  const auth = async space => (await call('org.atgrp.internal.getGroupAuth', { group, space })).accessJwt;
  const putMember = async (name, rkey, fields) => {
    const type = 'org.atgrp.' + name;
    success(await manager.call('com.atproto.space.putRecord', await auth(members), {
      repo: group, space: members, collection: type, rkey, record: { $type: type, ...fields },
    }));
  };
  const createdAt = new Date().toISOString();
  const assign = roles => putMember('membership', kai.did, { roles, createdAt });
  await putMember('role', 'organizer', { displayName: 'Organizer' });
  // The founder prepares and verifies the club separately. Kai can update
  // only the club profile, with no personal discussion access.
  async function prepare(skey) {
    const address = 'at:space/' + group + '/' + club.id + '/' + skey;
    const grant = await auth(address);
    const created = success(await manager.call('com.atproto.space.createSpace', grant, {
      spaceType: club.id, skey, policy: {
        $type: 'org.atgrp.policy', publicRead: false, unlisted: true,
        grants: [
          { role: 'admin', read: true, permissions: ['space:' + club.id + '?collection=' + collection] },
          ...(skey === key ? [{ role: 'organizer', permissions: [scope.slice('atproto '.length)] }] : []),
        ],
      },
    }));
    assert.equal(created.space, address);
    const target = { repo: group, space: address, collection, rkey: 'self' };
    success(await manager.call('com.atproto.space.createRecord', await auth(address), { ...target, record: profile }));
    const read = async () => success(await manager.send(host + '/xrpc/com.atproto.space.getRecord?'
      + new URLSearchParams(target), { method: 'GET' }, await auth(address))).value;
    assert.deepEqual(await read(), profile);
    return read;
  }
  const read = await prepare(key);
  const readControl = await prepare('other');
  await assign(['member', 'organizer']);
  const method = 'org.atgrp.internal.listSpaceRecords';
  const personalIndex = async person => manager.send(host + '/xrpc/' + method + '?'
    + new URLSearchParams({ group, space, collection }), { method: 'GET', headers: await person.service(method) });
  assert.equal(success(await personalIndex(rowan)).records[0].uri, space + '/' + group + '/' + collection + '/self');
  const denied = await personalIndex(kai);
  assert.equal(denied.status, 401);
  assert.equal(denied.body.error, 'NotAuthorized');
  console.log('Reader control succeeded. Organizer has no personal index access.');
  const store = openStore(database);
  const app = organizer(store, config);
  const people = [];
  try {
    for (const account of [rowan, kai]) {
      const user = actor({ person: account.did, browser: randomUUID() });
      people.push({ person: user.person, browser: user.browser });
      await approve(account, {
        clientId, state: app.begin(user),
        complete: (back, client) => app.complete(user, back, async () => ({
          tokens: await client.exchange(back),
          proof: { key: client.keys.privateKey.export({ format: 'jwk' }) },
        })),
      });
      await renew(config, app, user);
      console.log('Organizer approval and first renewal complete');
    }
  } finally { store.close(); }

  // New Node process with only client configuration and synthetic signed-in
  // identities. Each grant and its proof key must be restored from SQLite.
  const worker = fork(new URL(import.meta.url));
  try {
    const done = once(worker, 'exit');
    const ready = once(worker, 'message');
    worker.send({ config, people });
    assert.equal(await Promise.race([ready.then(([message]) => message), done.then(() => 'exited')]), 'demote');
    assert.deepEqual(await read(), edited);
    assert.deepEqual(await readControl(), profile);
    await assign(['member']);
    worker.send('demoted');
    assert.equal((await done)[0], 0);
    assert.deepEqual(await read(), edited);
    assert.deepEqual(await readControl(), profile);
    console.log('PASS independent organizer approvals, restart, disconnect, welcome edit and demotion');
  } finally {
    if (worker.exitCode === null) worker.kill();
  }
}

async function restart({ config, people }) {
  const store = openStore(database);
  const app = organizer(store, config);
  const [first, second] = people.map(actor);
  try {
    await renew(config, app, first);
    await app.disconnect(first);
    await renew(config, app, second);
    console.log('Reopened organizer grants in a new process. Second renewed after first disconnected.');
    async function edit(record, demote) {
      return app.editWelcome(second, async ({ tokens, proof, group, space, collection, rkey, current }) => {
        if (demote) {
          const response = once(process, 'message');
          process.send('demote');
          assert.equal((await response)[0], 'demoted');
        }
        assert.ok(current());
        return restore(config, proof).call('com.atproto.space.putRecord', tokens.access_token,
          { repo: group, space, collection, rkey, record });
      });
    }
    const result = success(await edit(edited, false));
    assert.equal(result.uri, config.space + '/' + config.group + '/' + collection + '/self');
    console.log('Club welcome updated');
    const blocked = await edit({ ...profile, welcome: 'Should never be published' }, true);
    console.log('Provider response after organizer demotion', blocked.status, blocked.body?.error);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error, 'Forbidden');
  } finally { store.close(); }
}

if (process.send) {
  process.once('message', async payload => {
    try { await restart(payload); }
    catch (error) {
      console.error('FAIL', error.name, error.stack?.match(/organizer-browser.mjs:\d+:\d+/)?.[0]);
      process.exitCode = 1;
    } finally { process.disconnect(); }
  });
}
