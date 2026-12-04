import { createSafeFetch } from '@atproto-labs/fetch-node';
import { isStringFormat } from '@atproto/lex';
import { isActorDid } from './record-contract.mjs';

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

export async function resolvePublisher(did, fetcher = publicRepoFetch, signal) {
  if (!isActorDid(did)) throw new TypeError('An AT Protocol publisher DID is required');
  const url = did.startsWith('did:plc:') ? `https://plc.directory/${did}` : `https://${did.slice(8)}/.well-known/did.json`;
  const response = await fetcher(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal });
  if (!response.ok) throw new Error('Publisher DID could not be resolved');
  const document = await response.json();
  if (document.id !== did) throw new Error('Publisher DID did not match');
  const services = Array.isArray(document.service)
    ? document.service.filter(service => service?.id === '#atproto_pds' || service?.id === `${did}#atproto_pds`) : [];
  if (services?.length !== 1 || services[0].type !== 'AtprotoPersonalDataServer') throw new Error('Expected one publisher PDS');
  const pds = new URL(services[0].serviceEndpoint);
  if (pds.protocol !== 'https:' || pds.port || pds.href !== `${pds.origin}/`) throw new Error('Expected a public HTTPS PDS origin');
  return { origin: pds.origin, aliases: document.alsoKnownAs ?? [] };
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
