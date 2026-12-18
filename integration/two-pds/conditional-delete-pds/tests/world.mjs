// Two disposable PDSes, synthetic accounts and scoped OAuth grants.
// Everything here talks to the PDS over HTTP with DPoP-bound tokens, so the
// PDS itself verifies tokens, scopes and the delete condition. The only
// in-process shortcuts are: seeding grants at each issuer's token manager
// (no browser consent), and `storage()` for read-only inspection.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { TestNetworkNoAppView } from '@atproto/dev-env';
import { SignJWT, calculateJwkThumbprint, exportJWK, generateKeyPair } from 'jose';
import { sql } from 'kysely';

export const spaceType = 'com.example.tvclub.space';
export const collections = { post: 'com.example.tvclub.post', cover: 'com.example.tvclub.cover' };
const sha = (value, encoding) => createHash('sha256').update(value).digest(encoding);

export class XrpcError extends Error {
  constructor(method, status, body) {
    super(`${method} ${status} ${body?.error ?? ''}`);
    Object.assign(this, { method, status, error: body?.error, body });
  }
}

export async function startWorld() {
  assert.ok(Object.values(networkInterfaces()).flat().every(i => i.internal), 'Run with --network none');
  const net = await TestNetworkNoAppView.create({ extraPdses: 1 });
  const { pds: one, extraPdses: [two] } = net;
  assert.notEqual(one.port, two.port);
  return { net, one, two, close: () => net.close() };
}

// A synthetic account. `full` is its password session, used for setup only.
export async function account(pds, handle) {
  const response = await fetch(pds.url + '/xrpc/com.atproto.server.createAccount', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle, email: handle + '@example.test', password: randomBytes(24).toString('hex') }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, body.error);
  return { did: body.did, pds, full: caller(pds, { Authorization: 'Bearer ' + body.accessJwt }) };
}

// A scoped OAuth grant with its own DPoP key: an independent client.
export async function grant(owner, permission) {
  const { pds, did } = owner;
  const provider = pds.ctx.oauthProvider;
  const scope = 'atproto ' + permission;
  const redirect_uri = 'http://127.0.0.1/' + randomUUID();
  const client_id = 'http://localhost?' + new URLSearchParams({ redirect_uri, scope });
  const client = await provider.clientManager.getClient(client_id);
  const { account: holder } = await provider.accountManager.getAccount(did);
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const jwk = await exportJWK(publicKey);
  const token = await provider.tokenManager.createToken(client, { method: 'none' }, {}, holder, null,
    { client_id, redirect_uri, scope, response_type: 'code', dpop_jkt: await calculateJwkThumbprint(jwk) }, randomUUID());
  assert.equal(token.sub, did);
  assert.equal(token.token_type, 'DPoP');
  let nonce;
  async function headers(method, url) {
    const proof = await new SignJWT({
      htm: method, htu: url.origin + url.pathname, jti: randomUUID(), nonce,
      ath: sha(token.access_token, 'base64url'),
    }).setProtectedHeader({ alg: 'ES256', typ: 'dpop+jwt', jwk }).setIssuedAt().sign(privateKey);
    return { Authorization: 'DPoP ' + token.access_token, DPoP: proof };
  }
  return { did, ...caller(pds, headers, value => { nonce = value ?? nonce; }) };
}

export const anonymous = pds => caller(pds, {});

function caller(pds, auth, onNonce = () => {}) {
  async function send(method, nsid, { params, json, bytes, type } = {}, retried = false) {
    const url = new URL('/xrpc/' + nsid, pds.url);
    for (const [key, value] of Object.entries(params ?? {})) if (value !== undefined) url.searchParams.set(key, value);
    const headers = typeof auth === 'function' ? await auth(method, url) : { ...auth };
    if (json) headers['Content-Type'] = 'application/json';
    if (bytes) headers['Content-Type'] = type;
    const response = await fetch(url, { method, headers, redirect: 'error', body: json ? JSON.stringify(json) : bytes });
    onNonce(response.headers.get('dpop-nonce'));
    const binary = response.ok && !response.headers.get('content-type')?.includes('json');
    const body = binary ? Buffer.from(await response.arrayBuffer()) : await response.json().catch(() => null);
    if (response.status === 401 && body?.error === 'use_dpop_nonce' && !retried) return send(method, nsid, { params, json, bytes, type }, true);
    if (!response.ok) throw new XrpcError(nsid, response.status, body);
    return body;
  }
  return {
    get: (nsid, params) => send('GET', nsid, { params }),
    post: (nsid, json) => send('POST', nsid, { json }),
    upload: (nsid, bytes, type) => send('POST', nsid, { bytes, type }),
  };
}

// Outcome of a request without throwing: what a caller can observe.
export async function outcome(promise) {
  try {
    await promise;
    return { status: 200 };
  } catch (error) {
    if (!(error instanceof XrpcError)) throw error;
    return { status: error.status, error: error.error, message: error.body?.message };
  }
}

export async function createClub(host, skey, members = []) {
  const { space: uri } = await host.full.post('com.atproto.space.createSpace', {
    spaceType, skey,
    policy: { $type: 'com.atproto.memberspace.policy', publicRead: false, publicWrite: false, publishMembers: false },
  });
  if (members.length) {
    await host.full.post('com.atproto.memberspace.putMembers', {
      space: uri, members: members.map(member => ({ did: member.did, read: true, write: true })),
    });
  }
  return { uri, skey, authority: host.did };
}

// Scope for one Space, one collection, the listed actions.
export function scope(club, owner, collection, actions) {
  const authority = club.authority === owner.did ? 'self' : encodeURIComponent(club.authority);
  return `space:${spaceType}?skey=${club.skey}&collection=${collection}&authority=${authority}`
    + actions.map(action => '&action=' + action).join('');
}

export const address = (club, owner, collection, rkey) => ({ space: club.uri, repo: owner.did, collection, rkey });

export async function getRecord(client, at) {
  try {
    return await client.get('com.atproto.space.getRecord', at);
  } catch (error) {
    if (error.status === 400 && error.error === 'RecordNotFound') return null;
    throw error;
  }
}

export const removeIfVersion = (client, at, expectedVersion, swapRecord) =>
  client.post('com.atproto.space.deleteRecordIfVersion', { ...at, expectedVersion, swapRecord });

// Read-only view of what one account's store holds for Spaces: every row of
// the record, oplog, repo-state and blob-reference tables. For comparing
// storage before and after a refused request.
export async function storage(owner) {
  return owner.pds.ctx.actorStore.read(owner.did, async store => {
    const out = {};
    for (const table of ['space_record', 'space_record_oplog', 'space_repo', 'space_record_blob', 'blob']) {
      const { rows } = await sql`select * from ${sql.table(table)}`.execute(store.db.db);
      out[table] = rows.map(row => JSON.stringify(row, (_, v) => v instanceof Uint8Array ? sha(v, 'hex') : typeof v === 'bigint' ? String(v) : v)).sort();
    }
    return out;
  });
}
