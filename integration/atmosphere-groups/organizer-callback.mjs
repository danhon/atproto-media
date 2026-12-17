// Characterize the personal-host client before adding a Groups client. A pass
// reproduces the baseline limitations. It does not qualify organizer access.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { JoseKey } from '@atproto/oauth-client-node';
import { buildAtproto, isClubAccountMismatch } from '../../src/atproto.mjs';
import { openStore } from '../../src/store.mjs';

const group = 'did:web:lantern.test';
const rowan = 'did:web:rowan.test';
const kai = 'did:web:kai.test';
const issuer = 'https://groups.test';
const metadata = {
  issuer, token_endpoint: issuer + '/token', revocation_endpoint: issuer + '/revoke',
  token_endpoint_auth_methods_supported: ['private_key_jwt'],
  dpop_signing_alg_values_supported: ['ES256'],
};
const hostedClub = { key: 'lantern', path: '/clubs/lantern' };
const namespace = 'hosted-club-oauth:' + hostedClub.key;

// Only discovery, pre-callback state and provider responses are synthetic.
// Exercise the installed SDK's callback, token conversion, storage, refresh
// and revoke through the app's own confidential client. No network requests.
async function rehearsal(t) {
  const directory = mkdtempSync(join(tmpdir(), 'tvclub-organizers-'));
  let store, club, response;
  t.after(() => {
    store?.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const revoked = [];
  const firstRevoke = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init);
    const form = new URLSearchParams(await request.text());
    assert.equal(form.get('client_id'), club.clientMetadata.client_id);
    assert.ok(form.has('client_assertion') && request.headers.has('DPoP'));
    if (request.url === metadata.revocation_endpoint) {
      revoked.push(form.get('token'));
      firstRevoke.resolve();
      return Response.json({});
    }
    assert.equal(request.url, metadata.token_endpoint);
    const { member, id, previous, scope = club.hostScope } = response;
    if (previous) {
      assert.equal(form.get('grant_type'), 'refresh_token');
      assert.equal(form.get('refresh_token'), 'refresh-' + previous);
    } else {
      assert.equal(form.get('grant_type'), 'authorization_code');
      assert.equal(form.get('code'), id);
    }
    return Response.json({
      token_type: 'DPoP', sub: group, member, scope, expires_in: 300,
      access_token: 'access-' + id, refresh_token: 'refresh-' + id,
    });
  });

  const key = await JoseKey.generate(['ES256'], 'test-key');
  async function restart() {
    store?.close();
    store = openStore(join(directory, 'sessions.sqlite'));
    club = await buildAtproto({ origin: 'https://tvclub.test', hostedClub, clubAuthority: group,
      store, privateJwk: JSON.stringify(key.privateJwk) });
  }
  await restart();
  const resolver = Object.getPrototypeOf(club.client.oauthResolver);
  t.mock.method(resolver, 'getAuthorizationServerMetadata', async iss => {
    assert.equal(iss, issuer);
    return metadata;
  });
  t.mock.method(resolver, 'resolveFromIdentity', async did => {
    assert.equal(did, group);
    return { metadata, pds: new URL(issuer) };
  });

  return {
    restart, revoked, firstRevoke: firstRevoke.promise,
    sessions: () => store.list(namespace + '-session').map(row => row.tokenSet),
    async approve(browser, id, member, expectedDid, scope) {
      response = { member, id, scope };
      const state = 'state-' + id;
      await club.client.stateStore.set(state, {
        iss: issuer, verifier: 'fictional', appState: browser, dpopKey: await JoseKey.generate(),
        authMethod: { method: 'private_key_jwt', kid: 'test-key' },
      });
      assert.equal(await club.matchesBrowserState(state, browser, issuer), true);
      assert.equal(await club.matchesBrowserState(state, 'other-browser', issuer), false);
      await club.completeClubCallback(new URLSearchParams({ state, iss: issuer, code: id }), {
        expectedDid, intent: 'host',
        commit(candidate, install) {
          assert.equal(candidate.state, browser);
          return store.transaction(() => ({ previous: install() }));
        },
      });
    },
    async renew(previous, id, member) {
      response = { previous, id, member };
      await club.client.restore(group, true);
    },
    disconnect: did => club.client.revoke(did),
    managementOnly: club.hostScope.replace('&action=read&action=create', ''),
  };
}

test('the personal callback refuses a Group subject for a person and refuses management alone', async t => {
  const app = await rehearsal(t);
  await assert.rejects(app.approve('first', 'a', rowan, rowan), isClubAccountMismatch);
  await assert.rejects(app.approve('first', 'b', rowan, group, app.managementOnly), /permissions/);
  assert.deepEqual(app.sessions(), []);
});

// Counterfactual only. Supply the Group as the expected subject and the full
// personal Host scope to expose what a simple DID substitution would do.
test('substituting the Group replaces the first session and leaves no independent disconnect', { timeout: 10000 }, async t => {
  const app = await rehearsal(t);
  await app.approve('first', 'a', rowan, group);
  assert.equal(app.sessions()[0].member, undefined);
  await app.restart();
  await app.renew('a', 'a2', rowan);
  await app.approve('second', 'b', kai, group);
  await app.firstRevoke;
  assert.deepEqual(app.revoked, ['access-a2']);
  await app.restart();
  assert.deepEqual(app.sessions().map(token => token.access_token), ['access-b']);
  await app.renew('b', 'b2', kai);
  await app.disconnect(rowan);
  assert.deepEqual(app.revoked, ['access-a2']);
  await app.disconnect(group);
  assert.deepEqual(app.revoked, ['access-a2', 'access-b2']);
  await app.restart();
  assert.deepEqual(app.sessions(), []);
});

for (const [kind, member] of [['missing', undefined], ['swapped', kai]]) {
  test(`Group subject alone cannot detect a ${kind} approver on exchange or renewal`, async t => {
    const app = await rehearsal(t);
    await app.approve('rowan-browser', 'a', member, group);
    assert.equal(app.sessions()[0].member, undefined);
    await app.disconnect(group);
    await app.approve('rowan-browser', 'valid', rowan, group);
    await app.renew('valid', 'b', member);
    const [renewed] = app.sessions();
    assert.equal(renewed.access_token, 'access-b');
    assert.equal(renewed.member, undefined);
  });
}
