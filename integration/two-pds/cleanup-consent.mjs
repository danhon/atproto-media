import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { TestNetworkNoAppView } from '@atproto/dev-env';
import { createDidResolver } from '@atproto-labs/did-resolver';
import { SpaceClient } from '@atproto/lex-space';
import { JoseKey, OAuthServerAgent, OAuthSession } from '@atproto/oauth-client-node';
import { chromium } from 'playwright-core';
import { clubPostCollection as posts, clubSpaceType, createClubSpace } from '../../src/club-space.mjs';

const nonce = () => randomBytes(32).toString('base64url');
const runtime = { sha256: bytes => createHash('sha256').update(bytes).digest('base64url') };
const callback = 'http://127.0.0.1:3344/cleanup';
let stage;
function checking(name) { stage = name; console.log('Checking', name); }

async function account(pds, handle) {
  const password = nonce();
  const response = await fetch(pds.url + '/xrpc/com.atproto.server.createAccount', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ handle, email: handle + '@example.test', password }),
  });
  assert.equal(response.status, 200);
  return { did: (await response.json()).did, handle, password };
}

function session(server, tokenSet) {
  return new OAuthSession(server, tokenSet.sub, {
    getSession: async () => ({ tokenSet }), async delStored() {},
  });
}

// Seed the two regular discussion grants only. Neither may delete.
async function discussion(pds, did, scope) {
  const provider = pds.ctx.oauthProvider;
  const redirect_uri = 'http://127.0.0.1/discussion';
  const client_id = 'http://localhost?' + new URLSearchParams({ redirect_uri, scope });
  const client = await provider.clientManager.getClient(client_id);
  const { account } = await provider.accountManager.getAccount(did);
  const dpopKey = await JoseKey.generate();
  const grant = await provider.tokenManager.createToken(client, { method: 'none' }, {}, account, null,
    { client_id, redirect_uri, scope, response_type: 'code', dpop_jkt: await dpopKey.deriveJwkThumbprint() }, randomUUID());
  return session({ dpopKey, dpopNonces: new Map(), serverMetadata: provider.metadata, runtime },
    { ...grant, aud: pds.url });
}

async function requestCleanup(browser, pds, member, scope) {
  const metadata = pds.ctx.oauthProvider.metadata;
  const client_id = 'http://localhost?' + new URLSearchParams({ redirect_uri: 'http://127.0.0.1/cleanup', scope });
  const resolver = { async resolveFromIdentity(did) {
    assert.equal(did, member.did);
    return { metadata, pds: new URL(pds.url) };
  } };
  const server = new OAuthServerAgent({ method: 'none' }, await JoseKey.generate(), metadata,
    { client_id, redirect_uris: [callback] }, new Map(), resolver, runtime);
  const verifier = nonce();
  const state = nonce();
  const pushed = await server.request('pushed_authorization_request', {
    client_id, redirect_uri: callback, scope, login_hint: member.handle, state, response_type: 'code',
    code_challenge_method: 'S256', code_challenge: runtime.sha256(verifier),
  });
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(metadata.authorization_endpoint + '?' + new URLSearchParams({ client_id, request_uri: pushed.request_uri }));
    await page.getByRole('textbox', { name: 'Password' }).fill(member.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const allow = page.getByRole('button', { name: /^(accept|authorize|allow)$/i });
    await allow.waitFor();
    const boxes = page.getByRole('checkbox', { name: /spaces terms of service.*spaces privacy policy/i });
    if (await boxes.count()) await boxes.check();
    await allow.click();
    await page.waitForURL(url => url.origin + url.pathname === callback);
    const back = new URL(page.url()).searchParams;
    assert.equal(back.get('iss'), metadata.issuer);
    assert.ok(back.get('state') === state && back.get('code'));
    const grant = await server.exchangeCode(back.get('code'), verifier);
    assert.equal(grant.sub, member.did);
    assert.equal(grant.scope, scope);
    return { server, grant };
  } finally { await context.close(); }
}

async function trial(net, browser) {
  const { pds: host, extraPdses: [guest] } = net;
  const { did: authority } = await account(host, 'rowan.test');
  const member = await account(guest, 'kai.test2');
  const key = 'consent';
  const scope = 'atproto space:' + clubSpaceType + '?skey=' + key + '&collection=' + posts + '&authority=';
  const own = scope + encodeURIComponent(authority);
  const cleanup = own + '&action=read_self&action=delete';
  const manager = await discussion(host, authority, scope + 'self&action=read&action=create&manage=create&manage=update');
  const reader = await discussion(guest, member.did, own + '&action=read&action=create');
  const didResolver = createDidResolver({ plcDirectoryUrl: net.plc.url });
  let schema;
  const club = createClubSpace({
    authority, key, oauth: { client: { restore: async did => [manager, reader].find(agent => agent.did === did) } },
    openSpace(type, ref, { agent }) {
      schema = type;
      return SpaceClient.openSpace(type, ref, { agent, didResolver });
    },
  });
  assert.equal(await club.create(authority), 'created');
  await club.member(authority, member.did, true);
  const root = await club.post(authority, 'episode-1', 'Synthetic host post');
  const reply = await club.post(member.did, 'episode-1', 'Synthetic reply', { root, parent: root });
  await net.processAll();
  const open = (server, grant) => SpaceClient.openSpace(schema, club.uri, { agent: session(server, grant), didResolver });
  async function verify(server, grant) {
    assert.equal(grant.sub, member.did);
    assert.equal(grant.scope, cleanup);
    const space = open(server, grant);
    assert.deepEqual((await space.list(posts)).records.map(record => record.rkey), [reply.split('/').at(-1)]);
    await assert.rejects(space.get(posts, { repo: authority, rkey: root.split('/').at(-1) }),
      e => e.status === 403 && e.error === 'ScopeMissingError');
  }
  checking('browser cleanup consent while a member');
  const { server, grant } = await requestCleanup(browser, guest, member, cleanup);
  await verify(server, grant);

  checking('original and refreshed permission after roster removal');
  await club.member(authority, member.did, false);
  assert.equal((await club.inviteRoster(authority)).has(member.did), false);
  await verify(server, grant);
  const renewed = await server.refresh(grant);
  await verify(server, renewed);
  await server.request('revocation', { token: renewed.refresh_token });
  await assert.rejects(server.refresh(renewed), e => e.error === 'invalid_grant');
  checking('fresh browser consent after removal and grant revocation');
  const fresh = await requestCleanup(browser, guest, member, cleanup);
  await verify(fresh.server, fresh.grant);
  assert.equal((await club.inviteRoster(authority)).has(member.did), false);
  assert.equal((await club.read(member.did, 'episode-1')).state, 'invitation');
}

async function main() {
  assert.ok(Object.values(networkInterfaces()).flat().every(iface => iface.internal));
  checking('disposable network and synthetic accounts');
  const net = await TestNetworkNoAppView.create({ pds: { hostname: 'localhost' }, extraPdses: 1 });
  const listener = createServer((req, res) => res.writeHead(200, { 'cache-control': 'no-store' }).end())
    .listen(3344, '127.0.0.1');
  let browser;
  try {
    browser = await chromium.launch({ executablePath: '/usr/bin/chromium-headless-shell' });
    await trial(net, browser);
  } finally {
    await browser?.close();
    listener.close();
    await net.close();
  }
  console.log('PASS author-only browser grant, renewal and fresh consent after removal');
}
main().catch(error => {
  console.error('FAIL', stage, error.name, error.stack?.match(/cleanup-consent.mjs:\d+:\d+/)?.[0], error.status,
    ['invalid_scope', 'invalid_request', 'invalid_client', 'invalid_grant', 'access_denied'].includes(error.error)
      ? error.error : '');
  process.exitCode = 1;
});
