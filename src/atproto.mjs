import { Keyset, JoseKey, NodeOAuthClient, requestLocalLock } from '@atproto/oauth-client-node';
import { mediaCollections } from './record-contract.mjs';
import { clubPath } from './club.mjs';
import { clubPostCollection, clubSpaceKey, clubSpaceType } from './club-space.mjs';

export const REPLY_COLLECTION = mediaCollections.reply;
export const WATCH_COLLECTION = mediaCollections.watch;
export const WATCH_SPACE = mediaCollections.watchspace;

function sdkStore(store, namespace, ttl = null) {
  return {
    async get(key) { return store.get(namespace, key); },
    async set(key, value) { store.set(namespace, key, value, ttl === null ? null : Date.now() + ttl); },
    async del(key) { store.delete(namespace, key); },
  };
}

export async function buildAtproto({ origin, privateJwk, store, watchSupport, watchCheck = false, clubAuthority,
  separateClubOrigin = false, hostedClub }) {
  const prefix = hostedClub?.path ?? (clubAuthority ? clubPath : watchCheck ? '/watch-check' : '');
  const clubPermission = `space:${clubSpaceType}?skey=${hostedClub?.key ?? clubSpaceKey}&collection=${clubPostCollection}&action=read&action=create`;
  const memberScope = clubAuthority ? `atproto ${clubPermission}&authority=${encodeURIComponent(clubAuthority)}` : null;
  const hostScope = clubAuthority ? `atproto ${clubPermission}&authority=self&manage=create&manage=update` : null;
  const scope = clubAuthority ? `${memberScope} ${hostScope.slice('atproto '.length)}` : (watchCheck ? [
    'atproto', `space:${WATCH_SPACE}?authority=self&skey=self&collection=${WATCH_COLLECTION}&action=read_self&action=delete`,
  ] : [
    'atproto', `repo:${REPLY_COLLECTION}`,
    ...(watchSupport ? [`space:${WATCH_SPACE}?authority=self&skey=self&collection=${WATCH_COLLECTION}&action=read_self&action=create&action=delete&manage=create`] : []),
  ]).join(' ');
  const clientMetadata = {
    client_id: `${origin}${prefix}/oauth-client-metadata.json`,
    client_name: clubAuthority ? 'Neuromancer TV Club' : watchCheck ? 'Media Discussions Watch Check' : 'Media Discussions',
    client_uri: hostedClub ? origin : `${origin}${prefix}`,
    redirect_uris: [`${origin}${prefix}/oauth/callback`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    application_type: 'web',
    scope,
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: 'ES256',
    jwks_uri: `${origin}/.well-known/jwks.json`,
    dpop_bound_access_tokens: true,
  };
  const jwk = JSON.parse(privateJwk);
  const { kty, crv, x, y, kid, d } = jwk;
  if (kty !== 'EC' || crv !== 'P-256' || ![x, y, kid, d].every(value => typeof value === 'string' && value)) {
    throw new Error('AT_OAUTH_PRIVATE_JWK must be a private ES256 JWK with a key ID');
  }
  const key = await JoseKey.fromJWK(jwk);
  const namespace = hostedClub ? `hosted-club-oauth:${hostedClub.key}`
    : clubAuthority ? (separateClubOrigin ? 'tvclub-oauth' : 'club-oauth') : watchCheck ? 'watch-check-oauth' : 'oauth';
  const stateStore = sdkStore(store, `${namespace}-state`, 10 * 60 * 1000);
  const client = new NodeOAuthClient({
    clientMetadata,
    keyset: new Keyset([key]),
    requestLock: requestLocalLock,
    stateStore,
    sessionStore: sdkStore(store, `${namespace}-session`),
  });
  const jwks = { keys: [{ kty, crv, x, y, kid, alg: 'ES256', use: 'sig' }] };
  return {
    client, clientMetadata, jwks, scope, watchSupport, memberScope, hostScope,
    async matchesBrowserState(state, browserId) {
      // The SDK stores its callback nonce separately from our browser binding.
      return Boolean(state && (await stateStore.get(state))?.appState === browserId);
    },
  };
}

export async function xrpc(session, method, body) {
  const response = await session.fetchHandler(`/xrpc/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`PDS request ${method} failed (${response.status})`);
  return response.json();
}
