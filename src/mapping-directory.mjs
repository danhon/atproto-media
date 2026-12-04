import { isStringFormat } from '@atproto/lex';
import { verifiedMappingClaim } from './mappings.mjs';
import { publicRepoFetch, readRepositoryHead, repoRequest, resolvePublisher } from './publisher-repo.mjs';
import { isActorDid, mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

const MAX_PUBLISHERS = 4;
const MAX_RECORDS = 200;
const MAX_PAGE_SIZE = 100;
const MAX_AGE_MS = 60_000;
const RETRY_DELAY_MS = 5000;
const unavailable = Object.freeze({ available: false, claims: Object.freeze([]) });

async function readMappingClaims(did, origin, fetcher, signal) {
  const claims = [];
  const uris = new Set();
  const cursors = new Set();
  let cursor;
  do {
    // A PDS can return a cursor on its last populated page. Probe for an empty page at the cap.
    const limit = Math.max(1, Math.min(MAX_PAGE_SIZE, MAX_RECORDS - uris.size));
    const query = { repo: did, collection: mediaCollections.mapping, limit };
    if (cursor !== undefined) query.cursor = cursor;
    const page = await repoRequest(fetcher, origin, 'com.atproto.repo.listRecords', { query, signal });
    if (!Array.isArray(page?.records) || page.records.length > limit || uris.size + page.records.length > MAX_RECORDS) {
      throw new Error('Mapping list is invalid or exceeds the record limit');
    }

    for (const record of page.records) {
      const address = parsePublicRecordUri(record?.uri, mediaCollections.mapping);
      if (address?.did !== did || !isStringFormat(record.cid, 'cid') || uris.has(record.uri)) {
        throw new Error('Mapping list returned an unexpected record');
      }
      uris.add(record.uri);
      const claim = verifiedMappingClaim(record, did);
      if (claim) claims.push(claim);
    }

    cursor = page.cursor;
    if (cursor !== undefined) {
      if (typeof cursor !== 'string' || !cursor || page.records.length === 0 || cursors.has(cursor)) {
        throw new Error('Mapping list returned an invalid continuation');
      }
      cursors.add(cursor);
    }
  } while (cursor !== undefined);
  return claims;
}

export function createMappingDirectory(publisherDids = [], { fetcher = publicRepoFetch, now = Date.now, ttl = MAX_AGE_MS } = {}) {
  const publishers = [...new Set(publisherDids)];
  if (publishers.length > MAX_PUBLISHERS || publishers.some(did => !isActorDid(did))) {
    throw new TypeError('Configure up to four valid mapping publisher DIDs');
  }
  if (!Number.isFinite(ttl) || ttl < 0) throw new TypeError('Mapping freshness requires a nonnegative duration');
  const maxAge = Math.min(ttl, MAX_AGE_MS);
  const observedHeads = new Map();
  const fetchFresh = (url, options) => fetcher(url, { ...options, cache: 'no-store', credentials: 'omit' });
  let cached;
  let pending;

  async function snapshotPublisher(did) {
    const signal = AbortSignal.timeout(6000);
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
    cached = { checkedAt, snapshot };
    return snapshot;
  }

  return {
    async current() {
      const checkedAt = now();
      if (cached) {
        const age = checkedAt - cached.checkedAt;
        const freshness = cached.snapshot.available ? maxAge : Math.min(maxAge, RETRY_DELAY_MS);
        if (age >= 0 && age < freshness) return cached.snapshot;
      }
      pending ??= refresh(checkedAt).finally(() => { pending = undefined; });
      return pending;
    },
  };
}
