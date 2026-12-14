import { refreshObserver } from './runtime-log.mjs';
import { isStringFormat } from '@atproto/lex';
import { eventCollection } from './episode-events.mjs';
import { isActorDid } from './record-contract.mjs';
import { listRepositoryRecords, publicRepoFetch, readRepositoryHead, resolvePublisher } from './publisher-repo.mjs';

export function createEventDirectory(dids, { fetcher = publicRepoFetch, log, now = Date.now } = {}) {
  const publishers = [...new Set(dids)];
  if (publishers.length > 4 || publishers.some(did => !isActorDid(did))) {
    throw new TypeError('EVENT_PUBLISHER_DIDS accepts up to four publisher DIDs');
  }
  const heads = new Map();
  const observe = refreshObserver(log, 'events');
  let cached;
  let pending;

  async function readPublisher(did) {
    const signal = AbortSignal.timeout(15_000);
    const { origin } = await resolvePublisher(did, fetcher, signal);
    const before = await readRepositoryHead(did, origin, fetcher, signal);
    const last = heads.get(did);
    if (last && (before.rev < last.rev || (before.rev === last.rev && before.cid !== last.cid))) {
      throw new Error('Event publisher returned an older or inconsistent repository head');
    }
    const records = await listRepositoryRecords({
      did, origin, collection: eventCollection, fetcher, signal, maxRecords: 1000,
    });
    const after = await readRepositoryHead(did, origin, fetcher, signal);
    if (before.rev !== after.rev || before.cid !== after.cid) throw new Error('Event repo changed while loading');
    heads.set(did, after);
    return records.filter(({ rkey, value }) => isStringFormat(rkey, 'tid') && value?.$type === eventCollection)
      .map(({ uri, value }) => ({ uri, value, pds: origin }));
  }

  async function refresh() {
    const results = await Promise.allSettled(publishers.map(readPublisher));
    const snapshot = {
      publishers: publishers.length,
      unavailable: results.filter(result => result.status === 'rejected').length,
      records: results.flatMap(result => result.status === 'fulfilled' ? result.value : []),
    };
    observe(!snapshot.unavailable ? 'ready' : snapshot.unavailable === publishers.length ? 'unavailable' : 'partial');
    cached = { snapshot, expires: now() + (snapshot.unavailable ? 5_000 : 60_000) };
    return snapshot;
  }

  return {
    current() {
      if (cached && now() < cached.expires) {
        observe('cached');
        return Promise.resolve(cached.snapshot);
      }
      if (pending) observe('coalesced');
      pending ??= refresh().finally(() => { pending = undefined; });
      return pending;
    },
  };
}
