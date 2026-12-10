import { refreshObserver } from './runtime-log.mjs';
import { verifiedMappingClaim } from './mappings.mjs';
import { listRepositoryRecords, publicRepoFetch, readRepositoryHead, resolvePublisher } from './publisher-repo.mjs';
import { isActorDid, mediaCollections } from './record-contract.mjs';

const MAX_PUBLISHERS = 4;
const MAX_RECORDS = 1500;
const MAX_AGE_MS = 60_000;
const RETRY_DELAY_MS = 5000;
const unavailable = Object.freeze({ available: false, claims: Object.freeze([]) });

async function readMappingClaims(did, origin, fetcher, signal) {
  const records = await listRepositoryRecords({ did, origin, collection: mediaCollections.mapping, fetcher, signal, maxRecords: MAX_RECORDS });
  return records.map(record => verifiedMappingClaim(record, did)).filter(Boolean);
}

export function createMappingDirectory(publisherDids = [], { fetcher = publicRepoFetch, log, now = Date.now, ttl = MAX_AGE_MS } = {}) {
  const publishers = [...new Set(publisherDids)];
  if (publishers.length > MAX_PUBLISHERS || publishers.some(did => !isActorDid(did))) {
    throw new TypeError('Configure up to four valid mapping publisher DIDs');
  }
  if (!Number.isFinite(ttl) || ttl < 0) throw new TypeError('Mapping freshness requires a nonnegative duration');
  const maxAge = Math.min(ttl, MAX_AGE_MS);
  const observedHeads = new Map();
  const fetchFresh = (url, options) => fetcher(url, { ...options, cache: 'no-store', credentials: 'omit' });
  const observe = refreshObserver(log, 'mapping');
  let cached;
  let pending;

  async function snapshotPublisher(did) {
    const signal = AbortSignal.timeout(15000);
    const { origin } = await resolvePublisher(did, fetchFresh, signal);

    async function observeHead() {
      const head = await readRepositoryHead(did, origin, fetchFresh, signal);
      const previous = observedHeads.get(did);
      if (previous && (head.rev < previous.rev || (head.rev === previous.rev && head.cid !== previous.cid))) {
        throw new Error('Mapping publisher returned an older or inconsistent repository head');
      }
      observedHeads.set(did, head);
      return head;
    }

    const before = await observeHead();
    const claims = await readMappingClaims(did, origin, fetchFresh, signal);
    const after = await observeHead();
    if (before.rev !== after.rev || before.cid !== after.cid) throw new Error('Mapping repository changed during the poll');
    return claims.map(claim => Object.freeze({ ...claim, rev: before.rev }));
  }

  async function refresh(checkedAt) {
    const results = await Promise.allSettled(publishers.map(snapshotPublisher));
    // An unavailable publisher can hold a competing claim, so partial results cannot establish a match.
    const snapshot = results.some(result => result.status === 'rejected')
      ? unavailable
      : Object.freeze({ available: true, claims: Object.freeze(results.flatMap(result => result.value)) });
    observe(snapshot.available ? 'ready' : 'unavailable');
    cached = { checkedAt, snapshot };
    return snapshot;
  }

  return {
    async current() {
      const checkedAt = now();
      if (cached) {
        const age = checkedAt - cached.checkedAt;
        const freshness = cached.snapshot.available ? maxAge : Math.min(maxAge, RETRY_DELAY_MS);
        if (age >= 0 && age < freshness) {
          observe('cached');
          return cached.snapshot;
        }
      }
      if (pending) observe('coalesced');
      pending ??= refresh(checkedAt).finally(() => { pending = undefined; });
      return pending;
    },
  };
}
