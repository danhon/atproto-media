import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isStringFormat } from '@atproto/lex';
import { catalogLexicons } from './catalog-contract.mjs';
import { buildCatalogRecords, buildDoctorWhoRecords } from './media.mjs';
import { listRepositoryRecords, publicRepoFetch, readRepositoryHead, repoRequest, resolvePublisher } from './publisher-repo.mjs';
import { lexiconCollection } from './record-contract.mjs';

export { lexiconCollection } from './record-contract.mjs';

const writeBatchSize = 100;
const backfillCollectionLimit = 2_000;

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

export async function publishCatalog({ did, handle, publicOrigin, expectedPds, authorityDid, appPassword, doctorWho = false,
  fetcher = publicRepoFetch }) {
  if (!isStringFormat(handle, 'handle') || authorityDid !== did) throw new Error('Catalog handle or Lexicon DNS authority did not match');
  const base = new URL(publicOrigin);
  if (base.protocol !== 'https:' || base.href !== `${base.origin}/`) throw new Error('PUBLIC_URL must be an HTTPS origin');
  const { origin: pds, aliases } = await resolvePublisher(did, fetcher);
  if (pds !== expectedPds || !Array.isArray(aliases) || !aliases.includes(`at://${handle}`)) throw new Error('Expected catalog handle and PDS differ from the DID document');
  const resolution = await repoRequest(fetcher, 'https://public.api.bsky.app', 'com.atproto.identity.resolveHandle', { query: { handle } });
  if (resolution.did !== did) throw new Error('Catalog handle did not resolve to the expected DID');

  const schemas = doctorWho ? [] : catalogLexicons.map(schema => ({
    collection: lexiconCollection,
    rkey: schema.id,
    record: { $type: lexiconCollection, ...schema },
  }));
  const buildRecords = doctorWho ? buildDoctorWhoRecords : buildCatalogRecords;
  const records = buildRecords({ catalogDid: did, publicOrigin: base.origin });
  const manifest = [...schemas, ...records];
  const manifestHash = createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
  const repo = { did, pds, fetcher };
  const findMissing = doctorWho ? missingBackfillRecords : missingRecords;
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
  const committed = await createRecords(missing, { ...repo, token: session.accessJwt, head: confirmed, requireCommit: doctorWho });
  const written = await readRepositoryHead(did, pds, fetcher);
  if (committed && !sameHead(committed, written)) {
    throw new Error('Catalog repository changed before verification. Run the dry run again.');
  }
  const unverified = await findMissing(manifest, repo);
  const verified = await readRepositoryHead(did, pds, fetcher);
  if (unverified.length || !sameHead(verified, written)) {
    throw new Error('PDS writes could not be confirmed at a stable public repository head. Run the dry run again.');
  }
  return { ...result, status: 'verified', created: missing.length };
}
