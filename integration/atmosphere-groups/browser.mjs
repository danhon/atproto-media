import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as https } from 'node:https';
import { networkInterfaces } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { TestNetworkNoAppView } from '@atproto/dev-env';
import { chromium } from 'playwright-core';
import { OAuthClient } from '../../oauth-app.mjs';
import { organizerTrial } from './organizer-browser.mjs';
import club from '../../lexicons/clubspace.json' with { type: 'json' };

const host = 'http://localhost:2600';
const origin = 'https://console.group-host.internal:3301';
const aud = 'did:web:groups.test';
const handle = 'society.groups.test';
const key = 'episode';
const scope = 'atproto space:' + club.id + '?skey=' + key + '&action=read';
const callback = 'http://127.0.0.1:3302/callback';
const clientId = 'http://localhost/?' + new URLSearchParams({ redirect_uri: 'http://127.0.0.1/callback', scope });
const hash = text => createHash('sha256').update(text).digest();
const nonce = () => randomBytes(24).toString('base64url');

async function ready(url) {
  for (let n = 0; n < 80; n++) {
    const response = await fetch(url).catch(() => null);
    if (response?.ok) return;
    await sleep(100);
  }
  throw new Error();
}

async function account(pds, name) {
  const password = nonce();
  const handle = name + '.test';
  const response = await fetch(pds.url + '/xrpc/com.atproto.server.createAccount', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ handle, email: name + '@example.test', password }),
  });
  assert.equal(response.status, 200);
  const { did, accessJwt } = await response.json();
  return { handle, did, password, async service(lxm) {
    const jwt = await fetch(pds.url + '/xrpc/com.atproto.server.getServiceAuth?' + new URLSearchParams({ aud, lxm }), {
      headers: { authorization: 'Bearer ' + accessJwt },
    });
    assert.equal(jwt.status, 200);
    return { authorization: 'Bearer ' + (await jwt.json()).token };
  } };
}

// Fixture preparation uses service authorization. Neither browser gets a session from it.
async function setup(rowan, kai) {
  const manager = new OAuthClient(host);
  async function call(method, body) {
    const headers = await rowan.service(method);
    const response = await manager.send(host + '/xrpc/' + method, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal(response.status, 200);
    return response.body;
  }
  const { did: group, members } = await call('org.atgrp.internal.createGroup', {
    handle, displayName: 'Society', joinPolicy: 'invite', metaPublicRead: false, stewards: [{ did: kai.did }],
  });
  const space = 'at:space/' + group + '/' + club.id + '/' + key;
  const auth = await call('org.atgrp.internal.getGroupAuth', { group, space });
  const created = await manager.call('com.atproto.space.createSpace', auth.accessJwt, {
    spaceType: club.id, skey: key,
    policy: { $type: 'com.atproto.memberspace.policy', publicRead: false, publicWrite: false, publishMembers: false },
  });
  assert.equal(created.status, 200);
  assert.equal(created.body.space, space);
  return { group, space, manager, members, call };
}

async function authorize(browser, pds, account, group, flow) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.goto(origin + '/g/' + handle);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await page.getByRole('main').getByRole('button', { name: 'Sign in' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Handle' }).fill(account.handle);
  await dialog.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(u => u.origin === new URL(pds.url).origin);
  await page.getByRole('textbox', { name: 'Password' }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: /^(accept|authorize|allow)$/i }).click();
  await page.waitForURL(origin + '/g/' + handle);
  console.log('PDS consent complete');

  const id = flow?.clientId ?? clientId;
  const client = new OAuthClient(host, id, callback);
  const state = flow?.state ?? nonce();
  const pushed = await client.form('/oauth/par', {
    response_type: 'code', code_challenge: hash(client.verifier).toString('base64url'),
    code_challenge_method: 'S256', state, redirect_uri: callback, login_hint: group,
  });
  assert.equal(pushed.status, 201);
  await page.goto(host + '/oauth/authorize?' + new URLSearchParams({ client_id: id, request_uri: pushed.body.request_uri }));
  await page.getByRole('button', { name: 'Sign it in as Society' }).click();
  await page.waitForURL(u => u.origin + u.pathname === callback);
  const back = new URL(page.url());
  assert.equal(back.searchParams.get('iss'), host);
  assert.ok(back.searchParams.get('state') === state);
  assert.ok(back.searchParams.get('code'));
  if (flow) {
    await flow.complete(back, client);
    await context.close();
    return;
  }
  const tokens = await client.exchange(back);
  await context.close();
  verify(tokens, account.did, group);
  console.log('Group consent and exchange complete');
  return { client, tokens, approver: account.did, group };
}

function boundTo(tokens, approver, group) {
  return tokens.sub === group && tokens.member === approver;
}

function verify(tokens, approver, group) {
  assert.ok(boundTo(tokens, approver, group));
  assert.ok(tokens.access_token && tokens.refresh_token);
  assert.equal(tokens.scope, scope);
}

async function refresh(session, revoked = false) {
  const result = await session.client.form('/oauth/token', {
    grant_type: 'refresh_token', refresh_token: session.tokens.refresh_token,
  });
  if (revoked) {
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'invalid_grant');
    return;
  }
  assert.equal(result.status, 200);
  verify(result.body, session.approver, session.group);
  assert.ok(result.body.refresh_token !== session.tokens.refresh_token);
  session.tokens = result.body;
}

async function read(session, space, revoked = false) {
  const result = await session.client.send(host + '/xrpc/com.atproto.space.getSpace?' + new URLSearchParams({ space }),
    { method: 'GET' }, session.tokens.access_token);
  if (revoked) {
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'invalid_token');
    return;
  }
  assert.equal(result.status, 200);
  assert.equal(result.body.space, space);
  assert.equal(result.body.policy.$type, 'com.atproto.memberspace.policy');
  assert.equal(result.body.policy.publicRead, false);
  assert.equal(result.body.policy.publicWrite, false);
  assert.equal(result.body.policy.publishMembers, false);
}

async function trial(browser, net) {
  const { pds } = net;
  const rowan = await account(pds, 'rowan');
  const kai = await account(pds, 'kai');
  const fixture = await setup(rowan, kai);
  const { group, space } = fixture;
  console.log('Prepared group and private TV Club Space');
  if (process.env.TRIAL === 'imported') {
    const { checkImported } = await import('./imported.mjs');
    return checkImported({ ...fixture, host, net, rowan, kai,
      approve: flow => authorize(browser, pds, rowan, group, flow) });
  }
  const first = await authorize(browser, pds, rowan, group);
  const second = await authorize(browser, pds, kai, group);
  assert.notEqual(first.approver, second.approver);
  assert.ok(first.tokens.access_token !== second.tokens.access_token);
  for (const session of [first, second]) {
    await read(session, space);
    await refresh(session);
    await read(session, space);
  }
  // Group identity alone cannot distinguish these grants. The comparison
  // belongs in the client against the expected organizer on each return.
  assert.ok(!boundTo(first.tokens, kai.did, group));
  assert.ok(!boundTo(second.tokens, rowan.did, group));
  await read(first, space);
  console.log('Both grants read the policy before and after refresh');
  const result = await first.client.form('/oauth/revoke', { token: first.tokens.refresh_token });
  assert.equal(result.status, 200);
  await read(first, space, true);
  await refresh(first, true);
  await read(second, space);
  await refresh(second);
  await read(second, space);
  console.log('First grant revoked. Second grant still reads and refreshes.');
  await organizerTrial({ ...fixture, host, callback, rowan, kai,
    approve: (account, flow) => authorize(browser, pds, account, group, flow) });
}

async function main() {
  assert.ok(Object.values(networkInterfaces()).flat().every(iface => iface.internal));
  const cert = readFileSync('cert.pem');
  const pinned = hash(new X509Certificate(cert).publicKey.export({ format: 'der', type: 'spki' })).toString('base64');
  const net = await TestNetworkNoAppView.create({ pds: { hostname: 'localhost' } });
  const proxy = https({ cert, key: readFileSync('key.pem') }, (req, res) => {
    const upstream = request({ host: '127.0.0.1', port: 3300, path: req.url, method: req.method, headers: req.headers },
      r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  }).listen(3301, '127.0.0.1');
  const listener = createServer((req, res) => {
    const destination = new URL(req.url, callback);
    res.writeHead(destination.pathname === '/callback' ? 200 : 404, { 'cache-control': 'no-store' });
    res.end('Returned');
  }).listen(3302, '127.0.0.1');
  const server = spawn('usr/local/bin/group-host', [], { stdio: 'ignore', env: {
    DATA_DIR: '/tmp/data', PUBLIC_URL: host, CONSOLE_URL: origin, PLC_URL: net.plc.url, SERVICE_DID: aud,
    HANDLE_DOMAIN: '.groups.test', HANDLE_RESOLVERS: net.pds.url, DID_WEB_SCHEME: 'http',
    DNS_SERVERS: '127.0.0.1:1', INVITE_REQUIRED: 'false', RUST_LOG: 'off',
  } });
  const web = spawn(process.execPath, ['build'], { cwd: 'app', stdio: 'ignore', env: {
    PORT: '3300', HOST: '127.0.0.1', GROUP_HOST: 'http://127.0.0.1:2600', ORIGIN: origin,
  } });
  let browser;
  try {
    await ready(host + '/xrpc/com.atproto.server.describeServer');
    await ready(origin);
    browser = await chromium.launch({ executablePath: '/usr/bin/chromium-headless-shell',
      args: ['--ignore-certificate-errors-spki-list=' + pinned] });
    await trial(browser, net);
  } finally {
    await browser?.close();
    server.kill();
    web.kill();
    proxy.close();
    listener.close();
    await net.close();
  }
}

main().catch(error => {
  console.error('FAIL', error.name, error.stack?.match(/(?:organizer-browser|browser|personal|imported)\.mjs:\d+:\d+/)?.[0], error.status);
  process.exitCode = 1;
});
