import { createSafeFetch } from '@atproto-labs/fetch-node';
import { REPLY_COLLECTION } from './atproto.mjs';

const resolveUrl = 'https://slingshot.microcosm.blue/xrpc/com.bad-example.identity.resolveMiniDoc';
const permittedPublicFetch = createSafeFetch({
  allowHttp: false, allowIpHost: false, allowPrivateIps: false, allowCustomPort: false,
  timeout: 2500, responseMaxSize: 100_000,
});
const hiddenLabels = new Set(['!hide', '!no-unauthenticated']);

async function getPublicRecord(fetchImpl, origin, repo, collection, rkey, signal) {
  const params = new URLSearchParams({ repo, collection, rkey });
  const response = await fetchImpl(`${origin}/xrpc/com.atproto.repo.getRecord?${params}`, { signal, redirect: 'error' });
  if (response.status === 400 || response.status === 404) {
    if ((await response.json()).error === 'RecordNotFound') return null;
  }
  if (!response.ok) throw new Error('Public PDS record could not be verified');
  const record = await response.json();
  if (record.uri !== `at://${repo}/${collection}/${rkey}`) throw new Error('Unexpected public record URI');
  return record.value;
}

export async function readPublicReaction(entry, episode, publicFetch = fetch, pdsFetch = permittedPublicFetch) {
  const signal = AbortSignal.timeout(2500);
  const id = new URLSearchParams({ identifier: entry.did });
  const result = await publicFetch(`${resolveUrl}?${id}`, { signal, redirect: 'error' });
  if (!result.ok) return null;
  const identity = await result.json();
  if (identity.did !== entry.did || typeof identity.pds !== 'string') return null;
  const pds = new URL(identity.pds);
  if (pds.protocol !== 'https:' || pds.href !== `${pds.origin}/`) return null;
  const rkey = entry.uri.split('/').at(-1);
  const [profile, reaction] = await Promise.all([
    getPublicRecord(pdsFetch, pds.origin, entry.did, 'app.bsky.actor.profile', 'self', signal),
    getPublicRecord(pdsFetch, pds.origin, entry.did, REPLY_COLLECTION, rkey, signal),
  ]);
  const labels = profile?.labels?.values;
  if (labels?.some(label => hiddenLabels.has(label.val))) return null;
  if (reaction?.$type !== REPLY_COLLECTION || reaction.episode !== episode.uri || typeof reaction.text !== 'string' || Buffer.byteLength(reaction.text) > 4000) return null;
  return { key: entry.key, author: identity.handle || entry.did, text: reaction.text, createdAt: reaction.createdAt };
}
