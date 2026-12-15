import { l } from '@atproto/lex-schema';
import { episode, mapping, season, series } from './lexicons/com/verylittlegravitas/media.js';
import { address, httpsOrigin, maxClaims, normalizeUrl, parseSubjectUri, type SourceKey, type SubjectRef } from './references.js';

export type Evidence<T = unknown> = Readonly<{
  uri: string;
  publisherDid: string;
  cid: string;
  observedAt: number;
  revision?: string;
  value: T;
}>;
export type Candidate = {
  status: 'candidate';
  source: string;
  needs: 'publisher-and-coverage' | 'trust';
  value: unknown;
};
export type Unavailable = {
  status: 'unavailable';
  reason: 'provider' | 'canceled' | 'timeout' | 'incomplete' | 'stale' | 'unverified' | 'parent' | 'budget';
};
type Missing = { status: 'not-found' };
type Invalid = { status: 'invalid-record' };
type RecordResult = { status: 'record'; record: Evidence } | Candidate | Missing | Invalid | Unavailable;
type ClaimSet = {
  status: 'claims';
  records: Evidence[];
  complete: boolean;
  /** Earliest coverage observation, including publishers with no matching claims. */
  observedAt: number;
};
export type CatalogProvider = {
  readonly coverage: string;
  readonly appViewOrigin?: string;
  /** Recheck all mapping, subject and parent publishers for this operation. */
  supersededAuthorities?(signal: AbortSignal): Promise<ReadonlySet<string>>;
  read(ref: SubjectRef, signal: AbortSignal): Promise<RecordResult>;
  lookup(key: SourceKey, input: string, signal: AbortSignal): Promise<ClaimSet | Candidate | Unavailable>;
};
export type MappingPolicy = {
  trust(publisherDid: string, key: SourceKey): boolean;
  maxAgeMs: number;
};
type Display = series.Main | season.Main | episode.Main;
type Subject = Evidence<Display> & { ref: SubjectRef; kind: 'series' | 'season' | 'episode' };
export type Found = Subject & { status: 'found'; parents: Subject[] };
export type SubjectResult = Found | Invalid | Missing | Candidate | Unavailable | { status: 'unsupported' };
type Claim = Evidence<mapping.Main>;
type Outcome = { status: 'matched'; subject: Found; claims: Claim[] }
  | { status: 'ambiguous'; claims: Claim[] } | Candidate | Unavailable | { status: 'unresolved' };
export type Resolution = Outcome & { input: string; coverage: string };
type Options = { signal?: AbortSignal };
export type CatalogReader = {
  getSubject(ref: SubjectRef, options?: Options): Promise<SubjectResult>;
  resolveUrl(url: string, options?: Options): Promise<Resolution>;
};

const invalid = { status: 'invalid-record' } as const;
const unverified = { status: 'unavailable', reason: 'unverified' } as const;
const subjects = [episode, season, series];

function provenance(record: Evidence, ref: SubjectRef) {
  return record.uri === ref.uri && record.publisherDid === ref.did && l.isCidString(record.cid)
    && Number.isSafeInteger(record.observedAt) && record.observedAt >= 0;
}

function display(ref: SubjectRef, record: Evidence): Subject | null {
  const schema = subjects.find(s => s.$nsid === ref.collection);
  if (!schema || !provenance(record, ref)) return null;
  const result = schema.$safeParse(record.value);
  if (!result.success || !result.value.title.trim()) return null;
  const value = result.value;
  if (value.$type === episode.$nsid && value.airDate !== undefined) {
    const date = new Date(value.airDate + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value.airDate) || value.airDate.startsWith('0000')
      || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value.airDate) return null;
  }
  const kind = schema === episode ? 'episode' : schema === season ? 'season' : 'series';
  return { ...record, value, ref, kind };
}

async function read(provider: CatalogProvider, ref: SubjectRef, signal: AbortSignal,
  parentReads = new Map<string, Promise<RecordResult>>()): Promise<SubjectResult> {
  const parsed = parseSubjectUri(ref.uri);
  if (parsed.status !== 'valid' || parsed.ref.did !== ref.did || parsed.ref.collection !== ref.collection
    || parsed.ref.rkey !== ref.rkey) return invalid;
  if (!subjects.some(s => s.$nsid === ref.collection)) return { status: 'unsupported' };
  const raw = await provider.read(parsed.ref, signal);
  if (raw.status !== 'record') return raw;
  const subject = display(parsed.ref, raw.record);
  if (!subject) return invalid;
  const parents: Subject[] = [];
  const { value } = subject;
  if (value.$type !== series.$nsid) {
    const refs = [address(value.seriesUri, series.$nsid)];
    if (value.$type === episode.$nsid && value.seasonUri !== undefined) {
      refs.push(address(value.seasonUri, season.$nsid));
    }
    if (!refs.every(target => target !== null)) return invalid;
    for (const target of refs) {
      const pending = parentReads.get(target.uri) ?? provider.read(target, signal);
      parentReads.set(target.uri, pending);
      const rawParent = await pending;
      if (rawParent.status === 'invalid-record') return invalid;
      if (rawParent.status !== 'record') return { status: 'unavailable', reason: 'parent' };
      const parent = display(target, rawParent.record);
      if (!parent || (parent.value.$type === season.$nsid && parent.value.seriesUri !== value.seriesUri)) return invalid;
      parents.push(parent);
    }
  }
  return { ...subject, status: 'found', parents };
}

export function createCatalogReader({ provider, mappingPolicy: policy, episodeOrigins = [], timeoutMs = 12000 }: {
  provider: CatalogProvider;
  mappingPolicy?: MappingPolicy;
  episodeOrigins?: readonly string[];
  timeoutMs?: number;
}): CatalogReader {
  const origins = episodeOrigins.map(httpsOrigin);
  if (policy && (!Number.isSafeInteger(policy.maxAgeMs) || policy.maxAgeMs < 0)) throw new TypeError('Invalid age');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw new TypeError('Invalid timeout');

  async function resolve(input: string, signal: AbortSignal): Promise<Outcome> {
    const key = normalizeUrl(input, origins, provider.appViewOrigin);
    if (!key) return { status: 'unresolved' };
    const result = await provider.lookup(key, input, signal);
    if (result.status !== 'claims') return result;
    if (result.records.length > maxClaims) return { status: 'unavailable', reason: 'budget' };
    const candidates: Claim[] = [];
    const trusted: Claim[] = [];
    const targets = new Map<string, SubjectRef>();
    const counts = new Map<string, number>();
    for (const { uri } of result.records) counts.set(uri, (counts.get(uri) ?? 0) + 1);
    const decisions = new Map<string, boolean>();
    let failure: Unavailable | undefined = result.complete ? undefined : { status: 'unavailable', reason: 'incomplete' };
    for (const record of result.records) {
      const ref = address(record.uri, mapping.$nsid);
      if (!ref || !provenance(record, ref) || counts.get(record.uri) !== 1) {
        failure = unverified;
        continue;
      }
      const parsed = mapping.$safeParse(record.value);
      const target = parsed.success && address(parsed.value.episodeUri, episode.$nsid);
      const eligible = decisions.get(ref.did) ?? (policy?.trust(ref.did, key) === true);
      decisions.set(ref.did, eligible);
      if (!parsed.success || !target || parsed.value.source !== key.source || parsed.value.externalId !== key.externalId
        || normalizeUrl(parsed.value.url, origins)?.key !== key.key) {
        if (eligible) failure = unverified;
        continue;
      }
      const claim = { ...record, value: parsed.value };
      candidates.push(claim);
      if (!eligible || !policy) continue;
      const age = Date.now() - record.observedAt;
      if (age < 0 || age > policy.maxAgeMs) {
        failure = { status: 'unavailable', reason: 'stale' };
        continue;
      }
      trusted.push(claim);
      targets.set(target.uri, target);
    }
    if (targets.size > 8) return { status: 'unavailable', reason: 'budget' };
    const found: Found[] = [];
    // Competing subjects must agree against one observation of each shared parent.
    const parentReads = new Map<string, Promise<RecordResult>>();
    for (const target of targets.values()) {
      try {
        const subject = await read(provider, target, signal, parentReads);
        if (subject.status === 'found') found.push(subject);
        else failure = unverified;
      } catch {
        signal.throwIfAborted();
        failure = unverified;
      }
    }
    // Both membership in the trust set and repository state can change
    // while resolving the subjects and their parents.
    const moved = await provider.supersededAuthorities?.(signal);
    const excluded = new Set(moved);
    for (const [did, eligible] of decisions) {
      if ((policy?.trust(did, key) === true) !== eligible) excluded.add(did);
    }
    if (excluded.size) failure = { status: 'unavailable', reason: 'stale' };
    const now = Date.now();
    const fresh = (e: Evidence) => policy && now >= e.observedAt && now - e.observedAt <= policy.maxAgeMs;
    const eligible = trusted.filter(c => !excluded.has(c.publisherDid) && fresh(c));
    const verified = found.filter(subject => [subject, ...subject.parents].every(e => !moved?.has(e.publisherDid) && fresh(e))
      && eligible.some(c => c.value.episodeUri === subject.uri));
    if (verified.length >= 2) return { status: 'ambiguous', claims: eligible.filter(c =>
      verified.some(s => s.uri === c.value.episodeUri)) };
    if (failure) return failure;
    if (policy && (!Number.isSafeInteger(result.observedAt)
      || now < result.observedAt || now - result.observedAt > policy.maxAgeMs)) {
      return { status: 'unavailable', reason: 'stale' };
    }
    if (found.length !== verified.length || !trusted.every(fresh)) return { status: 'unavailable', reason: 'stale' };
    if (verified.length) return { status: 'matched', subject: verified[0], claims: trusted };
    if (candidates.length) return { status: 'candidate', source: provider.coverage, needs: 'trust', value: candidates };
    return { status: 'unresolved' };
  }

  async function run<T>(signal: AbortSignal | undefined, operation: (signal: AbortSignal) => Promise<T>): Promise<T | Unavailable> {
    const deadline = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      combined.throwIfAborted();
      const result = await operation(combined);
      combined.throwIfAborted();
      return result;
    } catch {
      return { status: 'unavailable', reason: signal?.aborted ? 'canceled' : deadline.aborted ? 'timeout' : 'provider' };
    }
  }
  return {
    getSubject: (ref, options) => run<SubjectResult>(options?.signal, async signal => {
      const result = await read(provider, ref, signal);
      if ((await provider.supersededAuthorities?.(signal))?.size) {
        return { status: 'unavailable', reason: 'stale' };
      }
      return result;
    }),
    async resolveUrl(input, options) {
      const result = await run(options?.signal, signal => resolve(input, signal));
      return { ...result, input, coverage: provider.coverage };
    },
  };
}
