import { Keyset, JoseKey, NodeOAuthClient, requestLocalLock } from '@atproto/oauth-client-node';
import { createOAuthClientFetch } from './oauth-fetch.mjs';
import { privateOAuthIsActive, privateOAuthNamespace } from './club-visibility.mjs';
import { mediaCollections } from './record-contract.mjs';
import { clubPath } from './club.mjs';
import { clubPostCollection, clubSpaceKey, clubSpaceType } from './club-space.mjs';
import { coverScopes } from './club-cover-pds.mjs';

export class ClubAccountMismatch extends Error {}

// The OAuth SDK wraps a storage failure with cleanup failures, then wraps that aggregate for the callback.
export function isClubAccountMismatch(error) {
  const cause = error?.cause;
  return error instanceof ClubAccountMismatch || cause instanceof ClubAccountMismatch
    || (cause instanceof AggregateError && cause.errors.some(item => item instanceof ClubAccountMismatch));
}

export class PdsRequestError extends Error {
  constructor(status) {
    super('The PDS rejected the request.');
    this.status = status;
  }
}

export const REPLY_COLLECTION = mediaCollections.reply;
export const WATCH_COLLECTION = mediaCollections.watch;
export const WATCH_SPACE = mediaCollections.watchspace;
export const clubSignupIssuer = 'https://bsky.social';

function sdkStore(store, namespace, ttl = null, isActive) {
  return {
    async get(key) { if (!isActive || isActive()) return store.get(namespace, key); },
    async set(key, value) {
      const write = () => store.set(namespace, key, value, ttl === null ? null : Date.now() + ttl);
      if (isActive) store.transaction(() => { if (isActive()) write(); });
      else write();
    },
    async del(key) { store.delete(namespace, key); },
  };
}

function isolatedSessionStore(expectedDid, session) {
  return {
    async get(did) { return did === expectedDid ? session : undefined; },
    async del(did) { if (did === expectedDid) session = undefined; },
    async set(did, value) {
      expectedDid ??= did;
      if (did !== expectedDid) throw new ClubAccountMismatch('Club authorization returned a different account');
      session = value;
    },
  };
}

function clubGrantFromToken(tokenSet, did, clubAuthority, spaceKey, covers) {
  if (!tokenSet || tokenSet.sub !== did || typeof tokenSet.scope !== 'string') return undefined;
  const scopes = tokenSet.scope.trim().split(/\s+/);
  if (!scopes.includes('atproto')) return undefined;

  const spacePrefix = `space:${clubSpaceType}?`;
  const actions = new Set();
  const management = new Set();
  const isAuthority = did === clubAuthority;
  for (const scope of scopes) {
    if (!scope.startsWith(spacePrefix)) continue;
    const permission = new URLSearchParams(scope.slice(spacePrefix.length));
    const authorities = permission.getAll('authority');
    const keys = permission.getAll('skey');
    if (authorities.length !== 1 || keys.length !== 1 || keys[0] !== spaceKey
      || !permission.getAll('collection').includes(clubPostCollection)) continue;
    if (authorities[0] !== clubAuthority && !(authorities[0] === 'self' && isAuthority)) continue;
    for (const action of permission.getAll('action')) actions.add(action);
    if (isAuthority) for (const action of permission.getAll('manage')) management.add(action);
  }
  if (!actions.has('read') || !actions.has('create')) return undefined;
  const role = management.has('create') && management.has('update') ? 'host' : 'member';
  if (covers) {
    // Providers may reorder parameters in the granted scopes. Existing post-only
    // grants must go through consent again before the app relies on cover access.
    const normalized = scope => {
      const [type, query] = scope.split('?');
      return JSON.stringify([type, [...new URLSearchParams(query)].sort()]);
    };
    const granted = new Set(scopes.map(normalized));
    if (!covers[role].every(scope => granted.has(normalized(scope)))) return undefined;
  }
  return role;
}

export function hasLegacyHostedClubOAuth(store, key) {
  const namespace = `hosted-club-oauth:${key}`;
  return store.list(`${namespace}-state`, 1).length > 0 || store.list(`${namespace}-session`, 1).length > 0;
}

export async function buildAtproto({ origin, privateJwk, store, watchSupport, watchCheck = false, clubAuthority,
  separateClubOrigin = false, hostedClub, clubAccount = false, pdsCovers = false }) {
  const hasClubGrant = !clubAccount && Boolean(clubAuthority);
  const prefix = clubAccount ? '/account' : hostedClub?.oauthPath ?? hostedClub?.path ?? (clubAuthority ? clubPath : watchCheck ? '/watch-check' : '');
  const clubKey = hostedClub?.key ?? clubSpaceKey;
  const clubPermission = `space:${clubSpaceType}?skey=${clubKey}&collection=${clubPostCollection}&action=read&action=create`;
  const covers = hasClubGrant && pdsCovers ? coverScopes(clubSpaceType, clubKey, clubAuthority) : undefined;
  const memberScope = hasClubGrant ? [`atproto ${clubPermission}&authority=${encodeURIComponent(clubAuthority)}`,
    ...(covers?.member ?? [])].join(' ') : null;
  const hostScope = hasClubGrant ? [`atproto ${clubPermission}&authority=self&manage=create&manage=update`,
    ...(covers?.host ?? [])].join(' ') : null;
  const scope = clubAccount ? 'atproto' : hasClubGrant ? `${memberScope} ${hostScope.slice('atproto '.length)}` : (watchCheck ? [
    'atproto', `space:${WATCH_SPACE}?authority=self&skey=self&collection=${WATCH_COLLECTION}&action=read_self&action=delete`,
  ] : [
    'atproto', `repo:${REPLY_COLLECTION}`,
    ...(watchSupport ? [`space:${WATCH_SPACE}?authority=self&skey=self&collection=${WATCH_COLLECTION}&action=read_self&action=create&action=delete&manage=create`] : []),
  ]).join(' ');
  const clientMetadata = {
    client_id: `${origin}${prefix}/oauth-client-metadata.json`,
    client_name: clubAccount || hostedClub?.oauthPath ? 'TV Club' : clubAuthority ? 'Neuromancer TV Club' : watchCheck ? 'Media Discussions Watch Check' : 'Media Discussions',
    client_uri: clubAccount || hostedClub ? origin : `${origin}${prefix}`,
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
  const isActive = hostedClub?.oauthPath ? () => privateOAuthIsActive(store, hostedClub) : undefined;
  const namespace = clubAccount ? 'tvclub-account-oauth' : hostedClub?.oauthPath ? privateOAuthNamespace(hostedClub.oauthPath)
    : hostedClub ? `hosted-club-oauth:${hostedClub.spaceUri ?? hostedClub.key}`
    : clubAuthority ? (separateClubOrigin ? 'tvclub-oauth' : 'club-oauth') : watchCheck ? 'watch-check-oauth' : 'oauth';
  const stateStore = sdkStore(store, `${namespace}-state`, 10 * 60 * 1000, isActive);
  const sessionNamespace = `${namespace}-session`;
  const sessionStore = clubAccount ? isolatedSessionStore() : sdkStore(store, sessionNamespace, null, isActive);
  const options = {
    clientMetadata,
    fetch: clubAccount || hasClubGrant ? createOAuthClientFetch(fetch) : undefined,
    keyset: new Keyset([key]),
    requestLock: requestLocalLock,
    stateStore,
    sessionStore,
  };
  const client = new NodeOAuthClient(options);
  const jwks = { keys: [{ kty, crv, x, y, kid, alg: 'ES256', use: 'sig' }] };
  return {
    client, clientMetadata, jwks, scope, watchSupport, memberScope, hostScope,
    ...(clubAccount ? {
      async startAccountSignup(state) {
        const signal = AbortSignal.timeout(5000);
        const signupClient = new NodeOAuthClient({ ...options, fetch(input, init) {
          const requestSignal = init?.signal ?? input.signal;
          return options.fetch(input, { ...init, signal: requestSignal ? AbortSignal.any([signal, requestSignal]) : signal });
        } });
        const { metadata } = await signupClient.oauthResolver.resolve(clubSignupIssuer, { signal });
        if (metadata.issuer !== clubSignupIssuer || !metadata.prompt_values_supported?.includes('create')) {
          throw new Error('The account provider does not support hosted signup');
        }
        const url = await signupClient.authorize(clubSignupIssuer, { state, scope: 'atproto', prompt: 'create', signal });
        if (url.origin !== clubSignupIssuer) throw new Error('Unexpected account signup destination');
        return url;
      },
      async completeAccountCallback(params) {
        // Account sign-in only needs the verified DID. Keep the temporary lease out of SQLite.
        const callbackClient = new NodeOAuthClient({ ...options, sessionStore: isolatedSessionStore() });
        const { state, session } = await callbackClient.callback(params);
        const did = session.did;
        await session.signOut().catch(() => {});
        return { state, did };
      },
    } : hasClubGrant ? {
      async completeClubCallback(params, { expectedDid, intent, commit }) {
        // The SDK revokes any session it can see for the returned subject during exchange.
        const stagedStore = isolatedSessionStore(expectedDid);
        const callbackClient = new NodeOAuthClient({ ...options, sessionStore: stagedStore });
        const result = await callbackClient.callback(params);
        const did = result.session.did;
        const staged = await stagedStore.get(did);
        const token = staged?.tokenSet;
        let accepted;
        try {
          const grant = clubGrantFromToken(token, did, clubAuthority, clubKey, covers);
          if (expectedDid && did !== expectedDid) throw new ClubAccountMismatch('Club authorization returned a different account');
          if (!grant || (intent === 'host' && grant !== 'host')) {
            throw new Error('Club authorization did not grant the required permissions');
          }
          // Serialize replacement with the SDK's refresh of this subject. The caller checks
          // and updates its browser records in the same synchronous transaction as install.
          accepted = await requestLocalLock(`@atproto-oauth-client-${did}`, () => commit(result, () => {
            const previous = store.get(sessionNamespace, did);
            store.set(sessionNamespace, did, staged);
            return previous;
          }));
        } finally {
          if (!accepted) await result.session.signOut().catch(() => {});
        }
        if (!accepted) return undefined;

        const previous = accepted.previous;
        const priorToken = previous?.tokenSet;
        if (priorToken?.sub === did && priorToken.access_token && priorToken.access_token !== token.access_token
          && (!priorToken.refresh_token || priorToken.refresh_token !== token.refresh_token)) {
          const priorClient = new NodeOAuthClient({ ...options, sessionStore: isolatedSessionStore(did, previous) });
          void priorClient.revoke(did).catch(() => {});
        }
        return result;
      },
      async clubGrant(did) {
        // Read the persisted grant without refreshing the session. Space operations still check live access.
        const session = await sessionStore.get(did);
        return clubGrantFromToken(session?.tokenSet, did, clubAuthority, clubKey, covers);
      },
    } : {}),
    async matchesBrowserState(state, browserId, issuer) {
      // The SDK stores its callback nonce separately from our browser binding.
      const attempt = state ? await stateStore.get(state) : undefined;
      return Boolean(attempt && attempt.appState === browserId && (!issuer || attempt.iss === issuer));
    },
  };
}

export async function xrpc(session, method, body) {
  const response = await session.fetchHandler(`/xrpc/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new PdsRequestError(response.status);
  return response.json();
}
