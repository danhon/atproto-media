import { parsePublicRecordUri } from './record-contract.mjs';
import { publicRepoFetch, repoRequest } from './publisher-repo.mjs';

const collection = 'app.bsky.feed.post';
const linkPaths = [
  'facets[].features[app.bsky.richtext.facet#link].uri',
  'embed[app.bsky.embed.external].external.uri',
  'embed.external.uri',
  'embed[app.bsky.embed.recordWithMedia].media[app.bsky.embed.external].external.uri',
  'embed.media.external.uri',
];

export function createBlueskyMentionDiscovery(origin = 'https://constellation.microcosm.blue', {
  fetcher = publicRepoFetch, now = Date.now, log,
} = {}) {
  const service = new URL(origin);
  if (service.protocol !== 'https:' || service.href !== service.origin + '/') {
    throw new TypeError('MENTION_INDEX_URL must be a public HTTPS origin');
  }
  const lookups = new Map();
  const fetchIndex = (url, options) => fetcher(url, {
    ...options, headers: { ...options.headers, 'User-Agent': 'Media Discussions (https://github.com/danhon/atproto-media)' },
  });

  async function forTarget(target, signal) {
    const indexUrl = new URL('/links/all', service);
    indexUrl.search = new URLSearchParams({ target });
    const response = await fetchIndex(indexUrl.href, { credentials: 'omit', redirect: 'error', signal });
    if (!response.ok) throw new Error('Backlink index unavailable');
    const paths = (await response.json()).links?.[collection];
    const groups = await Promise.allSettled(linkPaths.filter(path => paths?.['.' + path]?.records > 0).map(path =>
      repoRequest(fetchIndex, service, 'blue.microcosm.links.getBacklinks', {
        query: { subject: target, source: `${collection}:${path}`, limit: '8', reverse: 'true' }, signal,
      })));
    return {
      incomplete: groups.some(result => result.status === 'rejected'),
      records: groups.flatMap(result => result.status === 'fulfilled' && Array.isArray(result.value?.records)
        ? result.value.records.slice(0, 8) : []),
    };
  }

  async function find(targets) {
    const signal = AbortSignal.timeout(4_500);
    const results = await Promise.allSettled(targets.map(target => forTarget(target, signal)));
    const candidates = new Map();
    const incomplete = results.some(result => result.status === 'rejected' || result.value.incomplete);
    log?.emit('directory.review', { operation: 'discover', outcome: incomplete ? 'unavailable' : 'ready' });
    for (const record of results.flatMap(result => result.status === 'fulfilled' ? result.value.records : [])) {
      if (record?.collection !== collection) continue;
      const uri = `at://${record.did}/${collection}/${record.rkey}`;
      const address = parsePublicRecordUri(uri, collection);
      if (address) candidates.set(uri, { uri, url: `https://bsky.app/profile/${address.did}/post/${address.rkey}` });
    }
    return [...candidates.values()].sort((a, b) => b.uri.split('/').at(-1).localeCompare(a.uri.split('/').at(-1)));
  }

  return function discover(urls) {
    const targets = [...new Set(urls)].slice(0, 10);
    const key = JSON.stringify(targets);
    const existing = lookups.get(key);
    const time = now();
    if (existing && time < existing.until) return existing.result;
    lookups.delete(key);
    if (lookups.size >= 128) lookups.delete(lookups.keys().next().value);
    const result = find(targets);
    lookups.set(key, { result, until: time + 60_000 });
    return result;
  };
}
