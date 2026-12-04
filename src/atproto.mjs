import { Keyset, JoseKey, NodeOAuthClient, requestLocalLock } from '@atproto/oauth-client-node';

export const REPLY_COLLECTION = 'com.danhon.atprotomedia.reply';
export const WATCH_COLLECTION = 'com.danhon.atprotomedia.watch';
export const WATCH_SPACE = 'com.danhon.atprotomedia.watchspace';

function sdkStore(store, namespace, ttl = null) {
  return {
    async get(key) { return store.get(namespace, key); },
    async set(key, value) { store.set(namespace, key, value, ttl === null ? null : Date.now() + ttl); },
    async del(key) { store.delete(namespace, key); },
  };
}

export async function buildAtproto({ origin, privateJwk, store, watchSupport }) {
  const scope = [
    'atproto', `repo:${REPLY_COLLECTION}`,
    ...(watchSupport ? [`space:${WATCH_SPACE}?authority=self&collection=${WATCH_COLLECTION}&action=read_self&action=create&action=update&action=delete&manage=create`] : []),
  ].join(' ');
  const clientMetadata = {
    client_id: `${origin}/oauth-client-metadata.json`,
    client_name: 'Media Discussions',
    client_uri: origin,
    redirect_uris: [`${origin}/oauth/callback`],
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
  const client = new NodeOAuthClient({
    clientMetadata,
    keyset: new Keyset([key]),
    requestLock: requestLocalLock,
    stateStore: sdkStore(store, 'oauth-state', 10 * 60 * 1000),
    sessionStore: sdkStore(store, 'oauth-session'),
  });
  const jwks = { keys: [{ kty, crv, x, y, kid, alg: 'ES256', use: 'sig' }] };
  return { client, clientMetadata, jwks, scope, watchSupport };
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
