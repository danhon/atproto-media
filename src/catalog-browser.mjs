import { refreshObserver } from './runtime-log.mjs';
import { isStringFormat } from '@atproto/lex';
import { catalogKinds, validateCatalogRecord } from './catalog-contract.mjs';
import { isActorDid, lexiconCollection, mediaCollections } from './record-contract.mjs';
import { listRepositoryRecords, publicRepoFetch, readRepositoryHead, resolvePublisher } from './publisher-repo.mjs';

const collections = Object.freeze(Object.fromEntries([
  ...catalogKinds.map(kind => [kind, mediaCollections[kind]]), ['schema', lexiconCollection],
]));
const publicSchemas = new Set(catalogKinds.map(kind => mediaCollections[kind]));
export const catalogBrowserKinds = Object.freeze(Object.keys(collections));

export function createCatalogBrowser(did, { fetcher = publicRepoFetch, log, now = Date.now } = {}) {
  if (!isActorDid(did)) throw new TypeError('PUBLIC_CATALOG_DID must be a publisher DID');
  let lastHead;
  const observe = refreshObserver(log, 'catalog');
  let cached;
  let pending;

  async function refresh(checkedAt) {
    let snapshot = null;
    try {
      const signal = AbortSignal.timeout(15000);
      const { origin, aliases } = await resolvePublisher(did, fetcher, signal);
      const before = await readRepositoryHead(did, origin, fetcher, signal);
      if (lastHead && (before.rev < lastHead.rev || (before.rev === lastHead.rev && before.cid !== lastHead.cid))) {
        throw new Error('Catalog returned an older or inconsistent repository head');
      }
      const groups = await Promise.all(catalogBrowserKinds.map(async kind => {
        const entries = await listRepositoryRecords({
          did, origin, collection: collections[kind], fetcher, signal,
          maxRecords: { episode: 3000, mapping: 1500 }[kind],
        });
        return entries.filter(entry => kind !== 'schema' || publicSchemas.has(entry.rkey)).map(({ uri, rkey, cid, value }) => {
          if (kind === 'schema') {
            if (value?.id !== rkey || value.lexicon !== 1 || value.$type !== lexiconCollection) throw new Error('Invalid catalog Lexicon record');
          } else validateCatalogRecord(uri, value);
          return { kind, uri, rkey, cid, value };
        });
      }));
      const after = await readRepositoryHead(did, origin, fetcher, signal);
      if (before.cid !== after.cid || before.rev !== after.rev) throw new Error('Catalog changed while loading');
      lastHead = after;
      const handles = Array.isArray(aliases) ? aliases.map(alias => /^at:\/\/([^/]+)$/.exec(alias)?.[1]).filter(Boolean) : [];
      const handle = handles.find(alias => isStringFormat(alias, 'handle')) ?? null;
      snapshot = { did, origin, handle, records: groups.flat(), revision: after.rev };
    } catch {
      // An interrupted or incomplete read must not look like an empty catalog.
    }
    observe(snapshot ? 'ready' : 'unavailable');
    cached = { checkedAt, snapshot };
    return snapshot;
  }

  return {
    did,
    current() {
      const checkedAt = now();
      const age = checkedAt - (cached?.checkedAt ?? Infinity);
      if (cached && age >= 0 && age < (cached.snapshot ? 60_000 : 5_000)) {
        observe('cached');
        return Promise.resolve(cached.snapshot);
      }
      if (pending) observe('coalesced');
      pending ??= refresh(checkedAt).finally(() => { pending = undefined; });
      return pending;
    },
  };
}
