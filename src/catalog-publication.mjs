import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isStringFormat } from '@atproto/lex';
import { catalogLexicons, validateCatalogRecord } from './catalog-contract.mjs';
import { configuredEventCatalogOrigin } from './episode-events.mjs';
import { buildBackfillRecords, buildCatalogRecords, catalogBackfillScopes } from './media.mjs';
import { listRepositoryRecords, publicRepoFetch, readRepositoryHead, repoRequest, resolveHandleDid, resolvePublisher } from './publisher-repo.mjs';
import { lexiconCollection, mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

export { lexiconCollection } from './record-contract.mjs';

const writeBatchSize = 100;
const backfillCollectionLimit = 3_000;

function recordMatches(entry, current, did) {
  const { collection, rkey, record } = entry;
  if (current === undefined) return false;
  if (current?.uri !== `at://${did}/${collection}/${rkey}` || !isStringFormat(current.cid, 'cid') || !isDeepStrictEqual(current.value, record)) {
    throw new Error(`Existing record disagrees with the manifest at ${collection}/${rkey}`);
  }
  return true;
}

async function missingRecords(expected, { did, pds, fetcher }) {
  const missing = [];
  for (let offset = 0; offset < expected.length; offset += 8) {
    const entries = await Promise.all(expected.slice(offset, offset + 8).map(async entry => {
      const { collection, rkey } = entry;
      const current = await repoRequest(fetcher, pds, 'com.atproto.repo.getRecord', {
        query: { repo: did, collection, rkey }, allowMissing: true,
      });
      return recordMatches(entry, current, did) ? null : entry;
    }));
    missing.push(...entries.filter(Boolean));
  }
  return missing;
}

async function missingBackfillRecords(expected, { did, pds, fetcher }) {
  const collections = new Set(expected.map(({ collection }) => collection));
  const groups = await Promise.all([...collections].map(collection => listRepositoryRecords({
    did, origin: pds, collection, fetcher, maxRecords: backfillCollectionLimit,
  })));
  const current = new Map(groups.flat().map(entry => [entry.uri, entry]));
  return expected.filter(entry => !recordMatches(entry, current.get(`at://${did}/${entry.collection}/${entry.rkey}`), did));
}

async function verifyBbcTargets(mappings, { did, pds, fetcher }) {
  const entries = await listRepositoryRecords({
    did, origin: pds, collection: mediaCollections.episode, fetcher, maxRecords: backfillCollectionLimit,
  });
  const episodes = new Map(entries.map(({ uri, value }) => [uri, value]));
  for (const { record: { episodeUri } } of mappings) {
    if (!episodes.has(episodeUri)) throw new Error(`Publish the target episode before its BBC mapping. Missing ${episodeUri}`);
    validateCatalogRecord(episodeUri, episodes.get(episodeUri));
  }
}

async function verifyEpisodeEventTargets(events, { did, pds, fetcher }) {
  const targets = new Set(events.flatMap(({ record }) => record.uris
    .map(link => link.uri).filter(uri => parsePublicRecordUri(uri, mediaCollections.episode))));
  for (const uri of targets) {
    const { did: author, collection, rkey } = parsePublicRecordUri(uri, mediaCollections.episode);
    if (author !== did) throw new Error(`Unexpected episode event authority at ${uri}`);
    const published = await repoRequest(fetcher, pds, 'com.atproto.repo.getRecord', {
      query: { repo: did, collection, rkey }, allowMissing: true,
    });
    if (published?.uri !== uri) throw new Error(`Publish the episode before its calendar event. Missing ${uri}`);
    validateCatalogRecord(uri, published.value);
  }
}

function sameHead(left, right) {
  return left.cid === right.cid && left.rev === right.rev;
}

async function createRecords(entries, { did, pds, fetcher, token, head, requireCommit }) {
  let latest = head;
  for (let offset = 0; offset < entries.length; offset += writeBatchSize) {
    const batch = entries.slice(offset, offset + writeBatchSize);
    const response = await repoRequest(fetcher, pds, 'com.atproto.repo.applyWrites', {
      token,
      body: {
        repo: did, swapCommit: latest.cid,
        writes: batch.map(({ collection, rkey, record }) => ({
          $type: 'com.atproto.repo.applyWrites#create', collection, rkey, value: record,
        })),
      },
    });
    const commit = response?.commit;
    if (commit === undefined && !requireCommit && offset + batch.length === entries.length) return null;
    if (!isStringFormat(commit?.cid, 'cid') || !isStringFormat(commit?.rev, 'tid') || commit.rev <= latest.rev || commit.cid === latest.cid) {
      throw new Error('PDS write did not return an advancing commit. Run the dry run again.');
    }
    latest = commit;
  }
  return latest;
}

export async function publishCatalog({ did, handle, publicOrigin, eventCatalogOrigin, expectedPds, authorityDid, appPassword, scope, maxCreates = Infinity,
  fetcher = publicRepoFetch }) {
  if (scope !== undefined && !catalogBackfillScopes.includes(scope)) throw new Error('Unknown catalog backfill scope');
  if (maxCreates !== Infinity && (!scope || !Number.isSafeInteger(maxCreates) || maxCreates < 1)) {
    throw new Error('maxCreates must be a positive integer for a backfill');
  }
  if (!isStringFormat(handle, 'handle') || authorityDid !== did) throw new Error('Catalog handle or Lexicon DNS authority did not match');
  const base = new URL(publicOrigin);
  if (base.protocol !== 'https:' || base.href !== `${base.origin}/`) throw new Error('PUBLIC_URL must be an HTTPS origin');
  const publicationOrigin = scope === 'episode-events' ? configuredEventCatalogOrigin(eventCatalogOrigin) : undefined;
  const { origin: pds, claimedHandle } = await resolvePublisher(did, fetcher);
  if (pds !== expectedPds || claimedHandle !== handle.toLowerCase()) throw new Error('Expected catalog handle and PDS differ from the DID document');
  if (await resolveHandleDid(claimedHandle, fetcher) !== did) throw new Error('Catalog handle did not resolve to the expected DID');

  const schemas = scope ? [] : catalogLexicons.map(schema => ({
    collection: lexiconCollection,
    rkey: schema.id,
    record: { $type: lexiconCollection, ...schema },
  }));
  const catalog = { catalogDid: did, publicOrigin: base.origin, eventCatalogOrigin: publicationOrigin };
  const records = scope ? buildBackfillRecords(scope, catalog) : buildCatalogRecords(catalog);
  const manifest = [...schemas, ...records];
  const manifestHash = createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
  const repo = { did, pds, fetcher };
  let findMissing = scope && scope !== 'neuromancer' ? missingBackfillRecords : missingRecords;
  if (scope === 'bbc') {
    findMissing = async (expected, publisher) => {
      const [missing] = await Promise.all([
        missingBackfillRecords(expected, publisher),
        verifyBbcTargets(expected, publisher),
      ]);
      return missing;
    };
  }
  if (scope === 'episode-events') {
    findMissing = async (expected, publisher) => {
      const [missing] = await Promise.all([missingRecords(expected, publisher), verifyEpisodeEventTargets(expected, publisher)]);
      return missing;
    };
  }
  const head = await readRepositoryHead(did, pds, fetcher);
  const missing = await findMissing(manifest, repo);
  const confirmed = await readRepositoryHead(did, pds, fetcher);
  if (!sameHead(confirmed, head)) throw new Error('Catalog repository changed during the preflight. Run the dry run again.');

  const result = { did, pds, schemas: schemas.length, records: records.length, manifestHash, missing: missing.length };
  if (appPassword === undefined) return { ...result, status: 'dry-run' };
  if (!missing.length) return { ...result, status: 'verified', created: 0 };

  const session = await repoRequest(fetcher, pds, 'com.atproto.server.createSession', {
    body: { identifier: did, password: appPassword },
  });
  if (session.did !== did || typeof session.accessJwt !== 'string' || !session.accessJwt) throw new Error('PDS returned a session for an unexpected account');
  const batch = missing.slice(0, maxCreates);
  const committed = await createRecords(batch, { ...repo, token: session.accessJwt, head: confirmed, requireCommit: Boolean(scope) });
  const written = await readRepositoryHead(did, pds, fetcher);
  if (committed && !sameHead(committed, written)) {
    throw new Error('Catalog repository changed before verification. Run the dry run again.');
  }
  const unverified = await findMissing(manifest, repo);
  const verified = await readRepositoryHead(did, pds, fetcher);
  if (!isDeepStrictEqual(unverified, missing.slice(batch.length)) || !sameHead(verified, written)) {
    throw new Error('PDS writes could not be confirmed at a stable public repository head. Run the dry run again.');
  }
  return unverified.length
    ? { ...result, status: 'verified-partial', created: batch.length, remaining: unverified.length }
    : { ...result, status: 'verified', created: batch.length };
}
