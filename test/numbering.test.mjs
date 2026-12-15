import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { catalogLexicons, validateCatalogGraph } from '../src/catalog-contract.mjs';
import { buildBackfillRecords, catalogBackfillScopes } from '../src/media.mjs';
import { buildNumberingPreview, lookupNumbering, validateNumberingClaim } from '../src/numbering.mjs';
import { mediaCollections } from '../src/record-contract.mjs';

const catalogDid = 'did:plc:3hadxdhrffrhzzbgki2tqty5';
const options = { catalogDid, publicOrigin: 'https://media.experiments.verylittlegravitas.com' };
const preview = buildNumberingPreview(options);
const { claims, records } = preview;
const lookup = (season, episode, provider) => lookupNumbering(preview, { season, episode, provider });

test('SNL preserves the four-Lexicon export and two broadcasts of one premiere', () => {
  validateCatalogGraph(records);
  assert.equal(catalogLexicons.length, 4);
  assert.equal(catalogBackfillScopes.includes('numbering'), false);
  const manifest = buildBackfillRecords('saturday-night-live', options);
  assert.equal(createHash('sha256').update(JSON.stringify(manifest)).digest('hex'),
    '42f2e16f9f64f0074eb60f465523828824ecc0db93c04b3f47979654fe195759');
  assert.deepEqual(buildNumberingPreview(options).claims, claims);
  assert.equal(claims.length, 44);
  assert.equal(new Set(claims.map(item => item.rkey)).size, 44);
  assert.equal(new Set(claims.map(item => item.record.mappingUri)).size, 44);
  const [premiere] = lookup('1', '1').candidates;
  assert.equal(premiere.claims.length, 2);
  const events = buildBackfillRecords('episode-events', options)
    .filter(({ record }) => record.uris.some(link => link.uri === premiere.episodeUri));
  assert.equal(events.length, 2);
});

test('numbering groups identical episode targets, preserves ambiguity and represents an unnumbered special', () => {
  for (let i = 1; i <= 12; i++) {
    const result = lookup('50', String(i));
    assert.equal(result.status, 'matched');
    assert.equal(result.candidates[0].claims.length, 2);
  }
  for (let i = 13; i <= 20; i++) {
    const result = lookup('50', String(i));
    assert.equal(result.status, 'ambiguous');
    assert.equal(result.candidates.length, 2);
    assert.equal(lookup('50', String(i), 'tvmaze').candidates[0].episodeUri,
      lookup('50', String(i + 1), 'peacock').candidates[0].episodeUri);
  }
  assert.equal(lookup('50', '21', 'tvmaze').status, 'unresolved');
  const unnumbered = claims.filter(({ record }) => !record.numbered);
  assert.equal(unnumbered.length, 1);
  assert.equal(unnumbered[0].record.provider, 'tvmaze');
  assert.equal(Object.hasOwn(unnumbered[0].record, 'episodeNumber'), false);
  assert.equal(unnumbered[0].record.episodeUri, lookup('50', '13', 'peacock').candidates[0].episodeUri);
});

test('reject missing, contradictory, foreign or misdirected numbering evidence', () => {
  const { record } = lookup('50', '13', 'peacock').candidates[0].claims[0];
  const other = lookup('50', '14', 'peacock').candidates[0].claims[0].record;
  const alternate = record.seriesUri + '-other';
  const graph = new Map(records).set(alternate, records.get(record.seriesUri));
  for (const fields of [
    { numbered: false }, { episodeNumber: undefined }, { episodeNumber: -1 }, { seasonNumber: 1.5 },
    { scheme: 'alternate' }, { provider: 'unknown' }, { provider: 'tvmaze' },
    { seriesUri: alternate }, { mappingUri: other.mappingUri }, { episodeUri: other.episodeUri },
    { mappingUri: record.mappingUri.replace(catalogDid, 'did:web:other.example') },
    { $type: mediaCollections.mapping },
  ]) assert.throws(() => validateNumberingClaim({ ...record, ...fields }, catalogDid, graph));
  graph.set(record.mappingUri, { ...records.get(record.mappingUri), externalId: 'different' });
  assert.throws(() => validateNumberingClaim(record, catalogDid, graph));
});
