// Helpers for the #141 provider probes. Every helper makes direct requests to
// the PDSes and the Group host; nothing goes through TV Club.
//   password sessions at the test PDSes, service auth, DPoP-bound Group tokens,
//   raw space credentials (delegation token -> authorizeSpaceSync), signed reads.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { P256Keypair } from '@atproto/crypto';
import { createSpaceSigHeaders } from '@atproto/space';

const STATE = process.env.STATE_DIR ?? '/state';
export const world = JSON.parse(readFileSync(join(STATE, 'network.json'), 'utf8'));
const secrets = JSON.parse(readFileSync(join(STATE, 'accounts.private.json'), 'utf8'));
export const who = (alias) => world.identities.find((i) => i.alias === alias);
const b64 = (b) => Buffer.from(b).toString('base64url');
export const M = 'com.verylittlegravitas.media.';
export const now = () => new Date().toISOString();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const spaceUri = (authority, type, skey) => `at:space/${authority}/${type}/${skey}`;
export const jwtPayload = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());

export async function xrpc(base, nsid, { method = 'GET', params, body, headers = {}, raw } = {}) {
  const url = new URL(`${base}/xrpc/${nsid}`);
  for (const [k, v] of Object.entries(params ?? {})) for (const x of [v].flat()) url.searchParams.append(k, String(x));
  let res;
  try {
    res = await fetch(url, { method, headers: { ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  } catch (e) { return { ok: false, status: 0, body: { error: `transport:${e.name}` } }; }
  const bytes = Buffer.from(await res.arrayBuffer());
  let json; try { json = bytes.length ? JSON.parse(bytes.toString()) : {}; } catch { json = { bytes }; }
  return { ok: res.ok, status: res.status, body: json, headers: res.headers };
}
export const must = (r, what = '') => { if (!r.ok) throw new Error(`${what} HTTP ${r.status}`); return r.body; };

/** A new password sign-in at the person's own PDS. */
export async function login(alias) {
  const id = who(alias);
  const s = must(await xrpc(id.pds, 'com.atproto.server.createSession', { method: 'POST', body: { identifier: secrets[alias].handle, password: secrets[alias].password } }), `login ${alias}`);
  const auth = { authorization: `Bearer ${s.accessJwt}` };
  return { ...id, auth,
    pdsCall: (nsid, o = {}) => xrpc(id.pds, nsid, { ...o, headers: { ...auth, ...o.headers } }),
    async serviceAuthRaw(lxm, { aud = world.groupHostDid, exp } = {}) {
      return xrpc(id.pds, 'com.atproto.server.getServiceAuth', { params: { aud, lxm, ...(exp ? { exp } : {}) }, headers: auth });
    },
    async serviceAuth(lxm, aud) { return must(await this.serviceAuthRaw(lxm, { aud }), 'serviceAuth').token; },
    async host(nsid, o = {}) { return xrpc(world.groupHost, nsid, { ...o, headers: { authorization: `Bearer ${await this.serviceAuth(nsid)}`, ...o.headers } }); } };
}

export class Dpop {
  constructor() { this.keys = generateKeyPairSync('ec', { namedCurve: 'P-256' }); this.nonce = undefined; }
  proof(method, url, token) {
    const jwk = this.keys.publicKey.export({ format: 'jwk' });
    const at = new URL(url);
    const claims = { jti: b64(randomBytes(12)), htm: method, htu: `${at.origin}${at.pathname}`, iat: Math.floor(Date.now() / 1000) };
    if (this.nonce) claims.nonce = this.nonce;
    if (token) claims.ath = b64(createHash('sha256').update(token).digest());
    const body = `${b64(JSON.stringify({ typ: 'dpop+jwt', alg: 'ES256', jwk }))}.${b64(JSON.stringify(claims))}`;
    return `${body}.${b64(sign('sha256', Buffer.from(body), { key: this.keys.privateKey, dsaEncoding: 'ieee-p1363' }))}`;
  }
  async send(base, nsid, { method = 'GET', params, body, token, bearer, raw, headers: extra } = {}) {
    for (let i = 0; i < 2; i++) {
      const url = new URL(`${base}/xrpc/${nsid}`);
      for (const [k, v] of Object.entries(params ?? {})) url.searchParams.append(k, String(v));
      const headers = { dpop: this.proof(method, url.href, token), ...extra };
      if (token) headers.authorization = `DPoP ${token}`;
      if (bearer) headers.authorization = `Bearer ${bearer}`;
      if (body !== undefined && !raw) headers['content-type'] = 'application/json';
      const res = await fetch(url, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      this.nonce = res.headers.get('dpop-nonce') ?? this.nonce;
      const bytes = Buffer.from(await res.arrayBuffer());
      let json; try { json = bytes.length ? JSON.parse(bytes.toString()) : {}; } catch { json = { bytes }; }
      const stale = json?.error === 'use_dpop_nonce' || res.headers.get('www-authenticate')?.includes('use_dpop_nonce');
      if (!stale) return { ok: res.ok, status: res.status, body: json };
    }
    throw new Error('nonce asked twice');
  }
}

/** A Group token for one Space, as `person`, from the host's getGroupAuth. `token.call` acts as the Group. */
export async function groupToken(person, group, space) {
  const dpop = new Dpop();
  const sa = await person.serviceAuth('org.atgrp.internal.getGroupAuth');
  const r = await dpop.send(world.groupHost, 'org.atgrp.internal.getGroupAuth', { method: 'POST', body: { group, space }, bearer: sa });
  if (!r.ok) return { ok: false, ...r };
  const token = r.body.accessJwt;
  return { ok: true, grant: r.body, token, call: (nsid, o = {}) => dpop.send(world.groupHost, nsid, { ...o, token }) };
}

/**
 * A space credential for `person` (a signed-in session), asked the way any
 * client does: a delegation token from the person's own PDS, then
 * authorizeSpaceSync at the Group host with a new key. Returns the refusal
 * instead when either step is refused.
 */
export async function spaceCredential(person, space) {
  const d = await person.pdsCall('com.atproto.space.getDelegationToken', { params: { space } });
  if (!d.ok) return { ok: false, step: 'getDelegationToken', status: d.status, error: d.body?.error };
  const key = await P256Keypair.create();
  const a = await xrpc(world.groupHost, 'com.atproto.space.authorizeSpaceSync', { method: 'POST', body: { space, credentialKey: key.did(), delegationToken: d.body.token } });
  if (!a.ok) return { ok: false, step: 'authorizeSpaceSync', status: a.status, error: a.body?.error };
  const p = jwtPayload(a.body.credential);
  return { ok: true, token: a.body.credential, key, iat: p.iat, exp: p.exp, jti: p.jti, sub: p.sub, spaceRev: a.body.spaceRev };
}

/** One request authorized by a space credential. `audience` is the repo owner's DID (or the Group's for the host). */
export async function credCall(cred, base, audience, nsid, params) {
  const { headers } = await createSpaceSigHeaders({ authorization: `Atproto-Space-Credential ${cred.token}`, audience, keypair: cred.key });
  return xrpc(base, nsid, { params, headers });
}

/** Short outcome of a response: 'served' or 'status ErrorName'. */
export const outcome = (r) => (r.ok ? 'served' : `${r.status} ${r.body?.error ?? ''}`.trim());

/** Invite a person into an invite-only Group and have them join. `admin` is a signed-in administrator. */
export async function admit(admin, group, person) {
  const inbox = spaceUri(person.did, 'org.atgrp.inbox', 'self');
  must(await (await groupToken(admin, group, inbox)).call('com.atproto.space.createRecord', { method: 'POST',
    body: { space: inbox, repo: group, collection: 'org.atgrp.invite', record: { $type: 'org.atgrp.invite', createdAt: now() } } }), `invite ${person.alias}`);
  must(await person.host('org.atgrp.requestJoin', { method: 'POST', body: { group } }), `join ${person.alias}`);
}
export const putAsGroup = (tok, space, group, collection, rkey, record) => tok.call('com.atproto.space.putRecord', { method: 'POST',
  body: { space, repo: group, collection, rkey, record: { $type: collection, ...record } } });

export async function versions() {
  return { groupHost: (await xrpc(world.groupHost, '_health')).body, pdsA: (await xrpc(world.pds[0], '_health')).body, pdsB: (await xrpc(world.pds[1], '_health')).body };
}

// ---- reads by exact address with the reference client library ----
// getRecord at a writer's PDS needs a per-request MAC exchange, so reads by
// address go through @atproto/lex-space's SpaceReader. `pinnedReader` gives it
// exactly one credential and never another: whatever asks for a renewal gets
// the same token back, so it measures that one credential and nothing newer.
import { XrpcResponseError, l } from '@atproto/lex';
import { SpaceCredential, SpaceReader, delegationTokenProviderFor } from '@atproto/lex-space';
import { createDidResolver } from '@atproto/oauth-client-node';
const didResolver = createDidResolver({ plcDirectoryUrl: world.plc, allowHttp: true });
const anySpace = (space) => l.space('any', space.split('/')[2], []);
export const errName = (e) => (e instanceof XrpcResponseError ? `${e.status ?? ''} ${e.error}`.trim() : (e?.name ?? 'Error'));
export const pinnedReader = (cred, space) => SpaceReader.openSpace(anySpace(space), space, { didResolver,
  credentialProvider: async () => SpaceCredential.parse(cred.token, cred.key, { spaceRev: cred.spaceRev }) });
/** An ordinary client: asks for its own credentials through the person's session and renews them itself. */
export const openReader = (person, space) => SpaceReader.openSpace(anySpace(space), space, { didResolver,
  delegationTokenProvider: delegationTokenProviderFor({ did: person.did, fetchHandler: (path, init) => fetch(new URL(path, person.pds), { ...init, headers: { ...Object.fromEntries(new Headers(init?.headers)), ...person.auth } }) }) });
export const readExact = async (reader, repo, collection, rkey) => { try { const { body } = await reader.getRecord(collection, rkey, { repo }); return body?.value ? 'served' : 'absent'; } catch (e) { return errName(e); } };
