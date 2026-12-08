import { createSafeFetch } from '@atproto-labs/fetch-node';
import { isStringFormat } from '@atproto/lex';
import { isActorDid, parsePublicRecordUri } from './record-contract.mjs';

export const publicRepoFetch = createSafeFetch({
  allowHttp: false, allowIpHost: false, allowPrivateIps: false, allowCustomPort: false,
  timeout: 5000, responseMaxSize: 512_000,
});

export async function repoRequest(fetcher, origin, method, { query, body, token, allowMissing = false, signal } = {}) {
  const url = new URL(`/xrpc/${method}`, origin);
  if (query) url.search = new URLSearchParams(query).toString();
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetcher(url.href, {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
  });
  if (allowMissing && [400, 404].includes(response.status)) {
    const failure = await response.json();
    if (failure?.error === 'RecordNotFound') return undefined;
  }
  if (!response.ok) throw new Error(`${method} failed with HTTP ${response.status}`);
  return response.json();
}

export async function resolveHandleDid(handle, fetcher = publicRepoFetch, signal) {
  const { did } = await repoRequest(fetcher, 'https://public.api.bsky.app', 'com.atproto.identity.resolveHandle', {
    query: { handle: handle.toLowerCase() }, signal,
  });
  return did;
}

function claimedHandle(aliases) {
  if (!Array.isArray(aliases) || !aliases.every(alias => typeof alias === 'string')) return undefined;
  for (const alias of aliases) {
    if (!alias.startsWith('at://')) continue;
    const handle = alias.slice(5);
    if (isStringFormat(handle, 'handle')) return handle.toLowerCase();
  }
}

export async function resolveActorDocument(did, fetcher = publicRepoFetch, signal) {
  if (!isActorDid(did)) throw new TypeError('An AT Protocol publisher DID is required');
  const url = did.startsWith('did:plc:') ? `https://plc.directory/${did}` : `https://${did.slice(8)}/.well-known/did.json`;
  const response = await fetcher(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal });
  if (!response.ok) throw Object.assign(new Error('Publisher DID could not be resolved'), { status: response.status });
  const document = await response.json();
  if (document.id !== did) throw new Error('Publisher DID did not match');
  return document;
}

export async function resolvePublisher(did, fetcher = publicRepoFetch, signal) {
  const document = await resolveActorDocument(did, fetcher, signal);
  const services = Array.isArray(document.service)
    ? document.service.filter(service => service?.id === '#atproto_pds' || service?.id === `${did}#atproto_pds`) : [];
  if (services?.length !== 1 || services[0].type !== 'AtprotoPersonalDataServer') throw new Error('Expected one publisher PDS');
  const pds = new URL(services[0].serviceEndpoint);
  if (pds.protocol !== 'https:' || pds.port || pds.href !== `${pds.origin}/`) throw new Error('Expected a public HTTPS PDS origin');
  const hasKem = Array.isArray(document.verificationMethod) && document.verificationMethod.some(key => (
    (key?.id === `${did}#atproto_kem` || key?.id === '#atproto_kem') && typeof key.publicKeyMultibase === 'string' && key.publicKeyMultibase.length > 0
  ));
  return { origin: pds.origin, claimedHandle: claimedHandle(document.alsoKnownAs), hasKem };
}

export async function readRepositoryHead(did, origin, fetcher = publicRepoFetch, signal) {
  const [status, head] = await Promise.all(['getRepoStatus', 'getLatestCommit'].map(method => (
    repoRequest(fetcher, origin, `com.atproto.sync.${method}`, { query: { did }, signal })
  )));
  if (status.did !== did || status.active !== true || head.rev !== status.rev
    || !isStringFormat(head.rev, 'tid') || !isStringFormat(head.cid, 'cid')) {
    throw new Error('Could not confirm an active, stable repository head');
  }
  return head;
}

export async function listRepositoryRecords({ did, origin, collection, fetcher = publicRepoFetch, signal, maxRecords = 200 }) {
  const records = new Map();
  const cursors = new Set();
  let cursor;
  do {
    // A full last page can still carry a cursor. Allow one empty probe at the bound.
    const limit = Math.max(1, Math.min(100, maxRecords - records.size));
    const query = { repo: did, collection, limit };
    if (cursor !== undefined) query.cursor = cursor;
    const page = await repoRequest(fetcher, origin, 'com.atproto.repo.listRecords', { query, signal });
    if (!Array.isArray(page?.records) || page.records.length > limit || records.size + page.records.length > maxRecords) {
      throw new Error('Repository list is invalid or exceeds its record limit');
    }
    for (const entry of page.records) {
      const address = parsePublicRecordUri(entry?.uri, collection);
      if (address?.did !== did || !isStringFormat(entry.cid, 'cid') || records.has(entry.uri)) {
        throw new Error('Repository list returned an unexpected record');
      }
      records.set(entry.uri, { ...entry, rkey: address.rkey });
    }
    cursor = page.cursor;
    if (cursor !== undefined) {
      if (typeof cursor !== 'string' || !cursor || !page.records.length || cursors.has(cursor)) {
        throw new Error('Repository list returned an invalid continuation');
      }
      cursors.add(cursor);
    }
  } while (cursor !== undefined);
  return [...records.values()];
}
