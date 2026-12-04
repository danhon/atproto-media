import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isStringFormat } from '@atproto/lex';
import { catalogLexicons } from './catalog-contract.mjs';
import { buildCatalogRecords } from './media.mjs';
import { publicRepoFetch, readRepositoryHead, repoRequest, resolvePublisher } from './publisher-repo.mjs';
import { lexiconCollection } from './record-contract.mjs';

export { lexiconCollection } from './record-contract.mjs';

async function missingRecords(expected, { did, pds, fetcher }) {
  const missing = [];
  for (let offset = 0; offset < expected.length; offset += 8) {
    const entries = await Promise.all(expected.slice(offset, offset + 8).map(async entry => {
      const { collection, rkey, record } = entry;
      const current = await repoRequest(fetcher, pds, 'com.atproto.repo.getRecord', {
        query: { repo: did, collection, rkey }, allowMissing: true,
      });
      if (current === undefined) return entry;
      if (current?.uri !== `at://${did}/${collection}/${rkey}` || !isStringFormat(current.cid, 'cid') || !isDeepStrictEqual(current.value, record)) {
        throw new Error(`Existing record disagrees with the manifest at ${collection}/${rkey}`);
      }
      return null;
    }));
    missing.push(...entries.filter(Boolean));
  }
  return missing;
}

export async function publishCatalog({ did, handle, publicOrigin, expectedPds, authorityDid, appPassword, fetcher = publicRepoFetch }) {
  if (!isStringFormat(handle, 'handle') || authorityDid !== did) throw new Error('Catalog handle or Lexicon DNS authority did not match');
  const base = new URL(publicOrigin);
  if (base.protocol !== 'https:' || base.href !== `${base.origin}/`) throw new Error('PUBLIC_URL must be an HTTPS origin');
  const { origin: pds, aliases } = await resolvePublisher(did, fetcher);
  if (pds !== expectedPds || !Array.isArray(aliases) || !aliases.includes(`at://${handle}`)) throw new Error('Expected catalog handle and PDS differ from the DID document');
  const resolution = await repoRequest(fetcher, 'https://public.api.bsky.app', 'com.atproto.identity.resolveHandle', { query: { handle } });
  if (resolution.did !== did) throw new Error('Catalog handle did not resolve to the expected DID');

  const schemas = catalogLexicons.map(schema => ({
    collection: lexiconCollection,
    rkey: schema.id,
    record: { $type: lexiconCollection, ...schema },
  }));
  const records = buildCatalogRecords({ catalogDid: did, publicOrigin: base.origin });
  const manifest = [...schemas, ...records];
  const manifestHash = createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
  const repo = { did, pds, fetcher };
  const head = await readRepositoryHead(did, pds, fetcher);
  const missing = await missingRecords(manifest, repo);
  const confirmed = await readRepositoryHead(did, pds, fetcher);
  if (confirmed.cid !== head.cid || confirmed.rev !== head.rev) throw new Error('Catalog repository changed during the preflight. Run the dry run again.');

  const result = { did, pds, schemas: schemas.length, records: records.length, manifestHash, missing: missing.length };
  if (appPassword === undefined) return { ...result, status: 'dry-run' };
  if (!missing.length) return { ...result, status: 'verified', created: 0 };

  const session = await repoRequest(fetcher, pds, 'com.atproto.server.createSession', {
    body: { identifier: did, password: appPassword },
  });
  if (session.did !== did || typeof session.accessJwt !== 'string' || !session.accessJwt) throw new Error('PDS returned a session for an unexpected account');
  await repoRequest(fetcher, pds, 'com.atproto.repo.applyWrites', {
    token: session.accessJwt,
    body: {
      repo: did, swapCommit: confirmed.cid,
      writes: missing.map(({ collection, rkey, record }) => ({
        $type: 'com.atproto.repo.applyWrites#create', collection, rkey, value: record,
      })),
    },
  });
  const written = await readRepositoryHead(did, pds, fetcher);
  const unverified = await missingRecords(manifest, repo);
  const verified = await readRepositoryHead(did, pds, fetcher);
  if (unverified.length || verified.cid !== written.cid || verified.rev !== written.rev) {
    throw new Error('PDS writes could not be confirmed at a stable public repository head. Run the dry run again.');
  }
  return { ...result, status: 'verified', created: missing.length };
}
