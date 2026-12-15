import { type Candidate, type CatalogProvider } from './catalog.js';
import { body, transport, type Transport } from './http.js';
import { episode } from './lexicons/com/verylittlegravitas/media.js';
import { actorDid, address, episodeOriginsFor, httpsOrigin, normalizeUrl } from './references.js';

export function createAppViewProvider(options: Transport & {
  origin: string;
  /** The manifest has no authority field. This DID is a lookup hint only. */
  catalogDid?: string;
  episodeIds?: Readonly<Record<string, string>>;
}): CatalogProvider {
  const origin = httpsOrigin(options.origin);
  const { catalogDid, episodeIds } = options;
  if (catalogDid !== undefined && !actorDid(catalogDid)) throw new TypeError('Invalid catalog DID');
  const get = transport(options);
  const candidate = (value: unknown): Candidate => ({
    status: 'candidate', source: origin, needs: 'publisher-and-coverage', value,
  });
  return {
    coverage: origin,
    appViewOrigin: origin,
    async read(ref, signal) {
      const id = episodeIds?.[ref.uri];
      if (id !== undefined && ref.collection === episode.$nsid) {
        if (!/^[a-z0-9-]+$/.test(id)) throw new TypeError('Invalid episode ID');
        const response = await get(origin + '/api/episodes/' + id, signal);
        const { episode: item } = await body(response);
        if (item?.id !== id || item.uri !== ref.uri) return { status: 'unavailable', reason: 'unverified' };
        return candidate(item);
      }
      if (ref.did !== catalogDid) return { status: 'unavailable', reason: 'incomplete' };
      const { records } = await body(await get(origin + '/api/catalog', signal));
      if (!Array.isArray(records)) throw new Error('Missing catalog');
      const matches = records.filter(r => r.collection === ref.collection && r.rkey === ref.rkey);
      if (matches.length !== 1 || matches[0].record?.$type !== ref.collection) {
        return { status: 'unavailable', reason: 'incomplete' };
      }
      return candidate(matches[0].record);
    },
    async lookup(key, input, signal) {
      // The current AppView turns oversized inputs into an unresolved response.
      if (input.length > 2000) return { status: 'unavailable', reason: 'budget' };
      const observedAt = Date.now();
      const response = await get(origin + '/api/resolve?' + new URLSearchParams({ url: input }), signal);
      if (response.status === 404 && (await response.json())?.status === 'unresolved') {
        return { status: 'claims', records: [], complete: true, observedAt };
      }
      if (response.status === 409) return { status: 'unavailable', reason: 'incomplete' };
      const { mapping, episode: item } = await body(response);
      const alias = key.source === 'appview-route';
      const source = normalizeUrl(mapping?.url, alias ? [origin] : episodeOriginsFor(key));
      // Canonical production paths resolve to the episode's older mapping.
      // The route slug alone cannot identify a production or its record key.
      const canonical = key.key.startsWith('episode-page:' + origin + '/shows/');
      const expected = canonical || alias ? 'episode-page:' + origin + '/episodes/' + item?.id : key.key;
      if (typeof item?.id !== 'string' || !/^[a-z0-9-]+$/.test(item.id)
        || (key.key.startsWith('episode-page:' + origin + '/episodes/') && item.id !== key.externalId)
        || (canonical && normalizeUrl(item?.canonicalUrl, [origin], origin)?.key !== key.key)
        || !source || source.key !== expected || source.source !== mapping.source || source.externalId !== mapping.externalId
        || !item || mapping.episodeUri !== item.uri || mapping.episodeId !== item.id
        || (item.uri !== null && !address(item.uri, episode.$nsid))) {
        return { status: 'unavailable', reason: 'unverified' };
      }
      return candidate({ mapping, episode: item });
    },
  };
}
