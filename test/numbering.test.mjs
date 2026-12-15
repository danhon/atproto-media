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

test('The Simpsons preserves existing addresses, all regular slots and distinct special orders', () => {
  const full = buildNumberingPreview(options, 'the-simpsons');
  const find = (season, episode, provider) => lookupNumbering(full, { season, episode, provider }).candidates;
  assert.equal(full.records.size, 2640);
  assert.equal(full.claims.length, 1715);
  assert.equal(new Set(full.claims.map(c => c.rkey)).size, 1715);
  assert.equal(full.claims.filter(c => !c.record.numbered).length, 3);
  assert.equal(full.claims.filter(c => c.record.scheme === 'specials').length, 15);
  const legacy = buildBackfillRecords('television-fixtures', options).filter(r => r.rkey.startsWith('the-simpsons'));
  assert.equal(legacy.length, 5);
  for (const { collection, rkey, record } of legacy) {
    assert.deepEqual(full.records.get(`at://${catalogDid}/${collection}/${rkey}`), record);
  }
  const all = find();
  assert.equal(all.length, 886);
  const slots = new Map();
  for (const { episodeUri, claims } of all) {
    const { seasonNumber, episodeNumber } = full.records.get(episodeUri);
    if (episodeNumber === undefined) continue;
    if (!slots.has(seasonNumber)) slots.set(seasonNumber, []);
    slots.get(seasonNumber).push(episodeNumber);
    assert.deepEqual(claims.map(c => c.record.provider).sort(), ['tvdb', 'tvmaze']);
    for (const { record } of claims) {
      assert.equal(record.seasonNumber, seasonNumber);
      assert.equal(record.episodeNumber, episodeNumber);
    }
  }
  assert.equal(slots.size, 38);
  assert.equal([...slots.values()].flat().length, 812);
  for (const numbers of slots.values()) {
    assert.deepEqual(numbers.sort((a, b) => a - b), numbers.map((_, i) => i + 1));
  }
  for (const [season, episode, scheme] of [[1, 1, 'specials'], [2021, 2, 'default']]) {
    const { record } = find(season, episode, 'tvmaze')[0].claims[0];
    assert.throws(() => validateNumberingClaim({ ...record, scheme }, catalogDid, full.records));
  }
  assert.equal(find(38, 11)[0].title, 'Bog');
  assert.equal(find(38, 12).length, 0);
  assert.equal(find(0, 50).length, 0);
  assert.equal(find(0, 57)[0].episodeUri.endsWith('-5554'), true);
  assert.equal(find(0, 66, 'tvdb')[0].episodeUri, find(2021, 2, 'tvmaze')[0].episodeUri);
});
