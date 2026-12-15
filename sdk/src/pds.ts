import { cidForLex, type LexValue } from '@atproto/lex-cbor';
import { Client, XrpcResponseError } from '@atproto/lex-client';
import { l } from '@atproto/lex-schema';
import { allowDiscovery } from '#transport';
import type { CatalogProvider, Evidence } from './catalog.js';
import { body, transport, type Transport } from './http.js';
import { episode, mapping, season, series } from './lexicons/com/verylittlegravitas/media.js';
import { actorDid, address, episodeOriginsFor, httpsOrigin, maxClaims, normalizeUrl, type SourceKey } from './references.js';

type Head = { rev: string; cid?: string; inventory?: string; conflicted?: boolean; subjects?: Map<string, string | null> };
type Authority = { origin: string };
type Get = ReturnType<typeof transport>;
class ClaimBudgetExceeded extends Error {}

async function resolvePds(did: string, get: Get, signal: AbortSignal) {
  if (!actorDid(did)) throw new TypeError('Invalid DID');
  const url = did.startsWith('did:plc:') ? 'https://plc.directory/' + did
    : 'https://' + did.slice(8) + '/.well-known/did.json';
  const document = await body(await get(url, signal));
  if (document.id !== did || !Array.isArray(document.service)) throw new Error('Invalid DID document');
  const services = document.service.filter((s: { id?: string }) => s?.id === '#atproto_pds' || s?.id === did + '#atproto_pds');
  if (services.length !== 1 || services[0].type !== 'AtprotoPersonalDataServer') throw new Error('No unique PDS');
  return httpsOrigin(services[0].serviceEndpoint);
}

async function verify(record: { uri: string; value: LexValue; cid?: string }, publisherDid: string,
  observedAt: number, revision?: string): Promise<Evidence> {
  const { uri, value, cid } = record;
  if (!cid || String(await cidForLex(value)) !== cid) throw new Error('Incorrect record CID');
  return { uri, value, cid, publisherDid, observedAt, revision };
}

// Only inspect claims for this key. A malformed claim that purports to cover
// the key goes to the reader too, so it cannot silently remove a competitor.
function relevant(value: { source?: unknown; externalId?: unknown; url?: unknown }, key: SourceKey) {
  if (typeof value.url === 'string') {
    const origin = episodeOriginsFor(key);
    const normalized = normalizeUrl(value.url, origin);
    if (normalized?.key === key.key) return true;
    if (key.source === 'episode-page') {
      try {
        if (new URL(value.url).origin !== origin[0]) return false;
      } catch { /* check claimed external ID below */ }
    }
  }
  return value.source === key.source && value.externalId === key.externalId;
}

export function createPdsProvider(options: Transport & { publishers?: readonly string[] } = {}): CatalogProvider {
  if (!allowDiscovery && !options.fetch) throw new Error('PDS discovery needs a server transport');
  const publishers = [...new Set(options.publishers)];
  if (publishers.length > 4 || !publishers.every(actorDid)) throw new TypeError('Expected up to four publisher DIDs');
  const get = transport(options);
  const client = (origin: string, signal: AbortSignal) => new Client({ fetchHandler: path => get(origin + path, signal) });
  // Retain revision high-water marks across deletions, never cached matches.
  const observed = new Map<string, Head>();
  const inactive = new Map<string, string | undefined>();
  // Pin configured publishers and bound replay history for all other DIDs.
  const authorities = new Map<l.DidString, Authority>();
  const operations = new WeakMap<AbortSignal, Map<l.DidString, Authority>>();
  const revisions = new WeakMap<AbortSignal, Map<l.DidString, Head>>();
  function rememberSubject(head: Head, uri: string, cid: string | null) {
    const subjects = head.subjects ??= new Map<string, string | null>();
    if (subjects.has(uri) && subjects.get(uri) !== cid) {
      head.conflicted = true;
      throw new Error('Conflicting record at one repository revision');
    }
    subjects.delete(uri);
    subjects.set(uri, cid);
    if (subjects.size > 256) subjects.delete(subjects.keys().next().value!);
  }
  async function authority(did: l.DidString, signal: AbortSignal) {
    const origin = await resolvePds(did, get, signal);
    const operation = operations.get(signal) ?? new Map<l.DidString, Authority>();
    operations.set(signal, operation);
    const earlier = operation.get(did);
    const prior = authorities.get(did);
    const endpoint = prior?.origin === origin ? prior : { origin };
    authorities.delete(did);
    authorities.set(did, endpoint);
    if (authorities.size > 128 + publishers.length) {
      for (const oldest of authorities.keys()) {
        if (publishers.includes(oldest)) continue;
        authorities.delete(oldest);
        observed.delete(oldest);
        inactive.delete(oldest);
        break;
      }
    }
    if (earlier && earlier !== endpoint) throw new Error('PDS changed during read');
    operation.set(did, endpoint);
    return endpoint;
  }

  async function supersededAuthorities(signal: AbortSignal) {
    const moved = new Set<string>();
    // Recheck all authorities, including mapping publishers whose claims
    // refer to a subject in a different repository.
    for (const did of [...(operations.get(signal)?.keys() ?? [])].reverse()) {
      try {
        const endpoint = await authority(did, signal);
        const previous = revisions.get(signal)?.get(did);
        if (previous) {
          const current = await observe(did, endpoint, signal);
          if (current.rev !== previous.rev || current.cid !== previous.cid) moved.add(did);
        }
      }
      catch {
        signal.throwIfAborted();
        moved.add(did);
      }
    }
    checkAuthorities(signal, moved);
    return moved;
  }
  function checkAuthorities(signal: AbortSignal, excluded: Set<string>) {
    for (const [did, endpoint] of operations.get(signal) ?? []) {
      if (authorities.get(did) !== endpoint) excluded.add(did);
      const first = revisions.get(signal)?.get(did);
      if (first && observed.has(did) && (first !== observed.get(did) || first.conflicted || inactive.has(did))) {
        excluded.add(did);
      }
    }
  }
  // A status and the next commit may describe different revisions.
  // Keep the newest valid observation even when a full scan cannot finish.
  function remember(did: string, rev: string, cid?: string): Head {
    if (!l.isStringFormat(rev, 'tid')) throw new Error('Invalid revision');
    const prior = observed.get(did);
    if (!prior || rev > prior.rev) {
      const next = { rev, cid };
      observed.set(did, next);
      return next;
    }
    if (rev === prior.rev && cid && prior.cid && cid !== prior.cid) prior.conflicted = true;
    if (rev < prior.rev || prior.conflicted) {
      throw new Error('Replayed or conflicting repository head');
    }
    if (cid) prior.cid = cid;
    return prior;
  }

  async function observe(did: l.DidString, endpoint: Authority, signal: AbortSignal) {
    const sync = async (method: string) => {
      const data = await body(await get(endpoint.origin + '/xrpc/com.atproto.sync.' + method
        + '?' + new URLSearchParams({ did }), signal));
      if (authorities.get(did) !== endpoint) throw new Error('Publisher moved');
      return data;
    };
    const status = await sync('getRepoStatus');
    if (status.did !== did) throw new Error('Unexpected repository');
    if (status.active === false) {
      // An inactive response can omit rev. Preserve the last observed floor.
      const floor = l.isStringFormat(status.rev, 'tid') ? remember(did, status.rev).rev : observed.get(did)?.rev;
      inactive.set(did, floor);
      throw new Error('Inactive repository');
    }
    if (status.active !== true) throw new Error('Missing account status');
    remember(did, status.rev);
    const latest = await sync('getLatestCommit');
    if (!l.isCidString(latest.cid)) throw new Error('Invalid commit CID');
    const current = remember(did, latest.rev, latest.cid);
    if (status.rev !== latest.rev) throw new Error('Inconsistent repository');
    if (inactive.has(did)) {
      const floor = inactive.get(did);
      // With no prior revision, one stable active observation establishes
      // the baseline. Only a later advance demonstrates recovery.
      if (!floor) inactive.set(did, current.rev);
      if (!floor || current.rev <= floor) throw new Error('Reactivation uncertain');
      inactive.delete(did);
    }
    return current;
  }

  async function scan(did: l.DidString, key: SourceKey, signal: AbortSignal, budget: { remaining: number }) {
    const endpoint = await authority(did, signal);
    const repo = client(endpoint.origin, signal);
    const observedAt = Date.now();
    const before = await observe(did, endpoint, signal);
    let cursor: string | undefined;
    const records: Evidence[] = [];
    const seen = new Map<string, string>();
    const cursors = new Set<string>();
    // Match the AppView's 3,000-row budget. A full last page may need
    // one more request to establish that its cursor leads to no rows.
    for (let page = 0; page <= 30; page++) {
      const limit = page === 30 ? 1 : 100;
      const result = await repo.listRecords(mapping.$nsid, { repo: did, limit, cursor, signal });
      if (result.body.records.length > limit || (page === 30 && result.body.records.length)) {
        throw new Error('Mapping budget exceeded');
      }
      for (const record of result.body.records) {
        if (address(record.uri, mapping.$nsid)?.did !== did || seen.has(record.uri)) throw new Error('Invalid row');
        const matches = relevant(record.value, key);
        if (matches && budget.remaining-- === 0) throw new ClaimBudgetExceeded();
        const checked = await verify(record, did, observedAt, before.rev);
        seen.set(record.uri, checked.cid);
        if (matches) records.push(checked);
      }
      cursor = result.body.cursor;
      if (cursor === undefined) break;
      if (!cursor || cursors.has(cursor) || !result.body.records.length) throw new Error('Invalid continuation');
      cursors.add(cursor);
    }
    // Pin the entire mapping inventory, including absence, at each head.
    const inventory = String(await cidForLex([...seen].sort()));
    const after = await observe(did, await authority(did, signal), signal);
    if (after !== before) throw new Error('Mapping snapshot changed');
    if (after.inventory && after.inventory !== inventory) {
      after.conflicted = true;
      throw new Error('Conflicting inventories at one repository revision');
    }
    after.inventory = inventory;
    return { records, complete: cursor === undefined, head: after };
  }

  return {
    coverage: 'PDS mappings: ' + (publishers.join(', ') || 'none'),
    supersededAuthorities,
    async read(ref, signal) {
      if (![series, season, episode].some(s => s.$nsid === ref.collection)
        || address(ref.uri, ref.collection)?.did !== ref.did) return { status: 'invalid-record' };
      const endpoint = await authority(ref.did, signal);
      const observedAt = Date.now();
      const heads = revisions.get(signal) ?? new Map<l.DidString, Head>();
      revisions.set(signal, heads);
      const first = heads.get(ref.did) ?? await observe(ref.did, endpoint, signal);
      heads.set(ref.did, first);
      try {
        const { body: record } = await client(endpoint.origin, signal).getRecord(ref.collection, ref.rkey, { repo: ref.did, signal });
        if (record.uri !== ref.uri) return { status: 'invalid-record' };
        const checked = await verify(record, ref.did, observedAt, first.rev);
        rememberSubject(first, ref.uri, checked.cid);
        return { status: 'record', record: checked };
      } catch (error) {
        if (error instanceof XrpcResponseError && (error.status === 400 || error.status === 404)
          && error.error === 'RecordNotFound') {
          rememberSubject(first, ref.uri, null);
          return { status: 'not-found' };
        }
        throw error;
      }
    },
    async lookup(key, _input, signal) {
      const records: Evidence[] = [];
      const budget = { remaining: maxClaims };
      const heads = new Map<l.DidString, Head>();
      revisions.set(signal, heads);
      const observedAt = Date.now();
      let complete = publishers.length > 0;
      for (const did of publishers) {
        try {
          const page = await scan(did, key, signal, budget);
          records.push(...page.records);
          heads.set(did, page.head);
          complete &&= page.complete;
        } catch (error) {
          signal.throwIfAborted();
          if (error instanceof ClaimBudgetExceeded) return { status: 'unavailable', reason: 'budget' };
          // Only a newer, conflicting or inactive observation invalidates
          // another lookup. A failed scan cannot supersede a newer one.
          complete = false;
        }
      }
      return { status: 'claims', records, complete, observedAt };
    },
  };
}
