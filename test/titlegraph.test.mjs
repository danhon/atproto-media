import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { jsonToLex } from '@atproto/lex';
import { LexiconIterableIndexer, LexiconSchemaBuilder } from '@atproto/lex-document';
import { readTitleGraphEpisode } from '../src/titlegraph.mjs';

const seriesDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const seasonDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const episodeDid = 'did:plc:cccccccccccccccccccccccc';
const seriesType = 'org.titlegraph.catalog.series';
const seasonType = 'org.titlegraph.catalog.season';
const episodeType = 'org.titlegraph.catalog.episode';

// Keep the raw upstream documents independent of the reader's handwritten constraints.
function catalog(directory) {
  return Object.fromEntries(['series', 'season', 'episode', 'core'].map(kind => {
    const doc = JSON.parse(readFileSync(join(directory, kind + '.json'), 'utf8'));
    assert.equal(doc.id, 'org.titlegraph.catalog.' + kind);
    return [kind, doc];
  }));
}

const pinned = catalog(fileURLToPath(new URL('./fixtures/titlegraph/0.1.16/', import.meta.url)));
const profiles = { pinned };
if (process.env.TITLEGRAPH_CANDIDATE) profiles.candidate = catalog(process.env.TITLEGRAPH_CANDIDATE);

// A changed field outside these categories must still appear in the review.
function changes(before, after, path = []) {
  if (isDeepStrictEqual(before, after)) return [];
  if ([before, after].every(value => value && typeof value === 'object' && !Array.isArray(value))) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].flatMap(key => changes(before[key], after[key], [...path, key]));
  }
  const categories = {
    key: ['key'],
    parent: ['seriesRef', 'seasonRef'],
    provider: ['proprietaryId', 'proprietaryIds', 'eidr'],
    datetime: ['releaseDate', 'releaseYear', 'createdAt', 'updatedAt'],
    status: ['productionStatus'],
    requirement: ['required', 'nullable'],
  };
  const fields = new Set(path);
  if (categories.requirement.includes(path.at(-1))) {
    const oldFields = new Set(Array.isArray(before) ? before : []);
    const newFields = new Set(Array.isArray(after) ? after : []);
    for (const field of oldFields.symmetricDifference(newFields)) fields.add(field);
  }
  const labels = Object.keys(categories).filter(label => categories[label].some(field => fields.has(field)));
  return [{ field: path.join('.'), categories: labels.length ? labels : ['other'], before, after }];
}

test('classifies candidate changes, including unfamiliar fields', () => {
  const proposed = structuredClone(pinned);
  proposed.series.defs.main.key = 'any';
  const episode = proposed.episode.defs.main.record;
  episode.properties.seriesRef.format = 'uri';
  episode.required.push('durationSeconds');
  const metadata = proposed.core.defs.metadata.properties;
  delete metadata.eidr;
  delete metadata.releaseDate.format;
  metadata.productionStatus.enum.push('planned');
  metadata.example = { type: 'string' };
  proposed.season.defs.main.record.required = ['displayLabel', 'displayNumber', 'metadata', 'schemaUrl'];
  assert.deepEqual(changes(pinned, proposed).flatMap(c => c.categories).sort(),
    ['datetime', 'key', 'other', 'parent', 'parent', 'provider', 'requirement', 'requirement', 'status']);
});

if (profiles.candidate) {
  test('review any change to the four pinned TitleGraph documents before adoption', t => {
    const diff = changes(pinned, profiles.candidate);
    for (const change of diff) t.diagnostic(JSON.stringify(change));
    assert.equal(diff.length, 0, 'Review the schema changes and fixture results before changing the pin');
  });
}

for (const [name, docs] of Object.entries(profiles)) {
  test(name + ' TitleGraph Lexicons and the reader agree on complete and incomplete records', async () => {
    const validators = await LexiconSchemaBuilder.buildAll(new LexiconIterableIndexer(Object.values(docs)));
    const { records, seriesUri, seasonUri, episodeUri } = fixture();
    const series = records.get(seriesUri);
    series.metadata.proprietaryIds = [{ system: 'imdb', id: 'series-claim' }];
    const episode = records.get(episodeUri);
    episode.metadata.releaseDate = '2024-05-25T00:00:00+01:00';
    for (const [uri, value] of records) {
      const schema = validators.get(value.$type + '#main');
      assert.ok(schema.keySchema.safeParse(uri.split('/').at(-1)).success, uri);
      assert.ok(schema.safeParse(jsonToLex(value)).success, uri);
    }
    const result = readTitleGraphEpisode(records, episodeUri);
    for (const [kind, uri] of Object.entries({ series: seriesUri, season: seasonUri, episode: episodeUri })) {
      assert.equal(result[kind].uri, uri);
      assert.equal(result[kind].publisherDid, uri.split('/')[2]);
      assert.deepEqual(result[kind].unverifiedProviderIds, records.get(uri).metadata.proprietaryIds ?? []);
    }
    assert.equal(result.episode.seriesUri, result.season.seriesUri);
    assert.equal(result.season.seriesUri, seriesUri);
    assert.equal(result.episode.seasonUri, seasonUri);
    assert.equal(result.episode.productionStatus, 'released');
    assert.equal(result.episode.releaseDate, episode.metadata.releaseDate);

    const schema = validators.get(episodeType + '#main');
    assert.equal(schema.keySchema.safeParse('rolling-soldier-s1-e1').success, false);
    // Reproduce the two providers' missing fields separately with synthetic records.
    for (const omit of [
      value => { delete value.metadata.productionStatus; },
      value => { delete value.schemaUrl; delete value.openGraphType; },
    ]) {
      const incomplete = structuredClone(episode);
      omit(incomplete);
      records.set(episodeUri, incomplete);
      assert.equal(schema.safeParse(jsonToLex(incomplete)).success, false);
      assert.throws(() => readTitleGraphEpisode(records, episodeUri), { code: 'TITLEGRAPH_INVALID_RECORD' });
    }
  });
}

function fixture({ seriesTitle = 'Doctor Who', title = '73 Yards', episodeNumber = 4, proprietaryIds = [
  { system: 'bbc', id: 'm001zpzs' },
  { system: 'imdb', id: 'tt28704625' },
] } = {}) {
  const seriesUri = `at://${seriesDid}/${seriesType}/3n2ur3d43vc2d`;
  const seasonUri = `at://${seasonDid}/${seasonType}/3n2ur3d43vc2e`;
  const episodeUri = `at://${episodeDid}/${episodeType}/3n2ur3d43vc2f`;
  const records = new Map([
    [seriesUri, {
      $type: seriesType,
      openGraphType: 'video.tv_show',
      schemaUrl: 'https://schema.org/TVSeries',
      metadata: { title: seriesTitle, productionStatus: 'released' },
    }],
    [seasonUri, {
      $type: seasonType,
      schemaUrl: 'https://schema.org/TVSeason',
      seriesRef: seriesUri,
      displayLabel: 'Season',
      displayNumber: '1',
      metadata: { title: 'Season 1', productionStatus: 'released' },
    }],
    [episodeUri, {
      $type: episodeType,
      openGraphType: 'video.episode',
      schemaUrl: 'https://schema.org/TVEpisode',
      seriesRef: seriesUri,
      seasonRef: seasonUri,
      episodeNumber,
      metadata: { title, productionStatus: 'released', proprietaryIds },
    }],
  ]);
  // Match the JSON values returned by a PDS without making the tests depend on it.
  return { records: new Map(JSON.parse(JSON.stringify([...records]))), seriesUri, seasonUri, episodeUri };
}

test('reads the two pilot catalog shapes and keeps each ID attributed to the original record', () => {
  const cases = [
    [{}, '73 Yards', 'Doctor Who', 4, [{ system: 'bbc', id: 'm001zpzs' }, { system: 'imdb', id: 'tt28704625' }]],
    [
      { seriesTitle: 'Widow’s Bay', title: 'Welcome to Widow’s Bay!', episodeNumber: 1, proprietaryIds: [
        { $type: 'org.titlegraph.catalog.core#proprietaryId', system: 'apple-tv', id: 'umc.cmc.66qky4nskhbw2mdz0dt3oc0gu' },
      ] },
      'Welcome to Widow’s Bay!', 'Widow’s Bay', 1, [{ system: 'apple-tv', id: 'umc.cmc.66qky4nskhbw2mdz0dt3oc0gu' }],
    ],
  ];
  for (const [input, episodeTitle, seriesTitle, ordinal, providerIds] of cases) {
    const { records, seriesUri, seasonUri, episodeUri } = fixture(input);
    const result = readTitleGraphEpisode(records, episodeUri);
    assert.equal(result.series.title, seriesTitle);
    assert.equal(result.series.uri, seriesUri);
    assert.equal(result.series.publisherDid, seriesDid);
    assert.equal(result.season.uri, seasonUri);
    assert.equal(result.season.seriesUri, seriesUri);
    assert.equal(result.season.publisherDid, seasonDid);
    assert.deepEqual([result.season.displayLabel, result.season.displayNumber], ['Season', '1']);
    assert.equal(result.episode.title, episodeTitle);
    assert.equal(result.episode.uri, episodeUri);
    assert.equal(result.episode.seriesUri, seriesUri);
    assert.equal(result.episode.seasonUri, seasonUri);
    assert.equal(result.episode.episodeNumber, ordinal);
    assert.equal(result.episode.publisherDid, episodeDid);
    assert.deepEqual(result.episode.unverifiedProviderIds, providerIds);
    assert.equal(result.episode.airDate, undefined);
    assert.equal(result.episode.releaseDate, undefined);
    assert.equal(result.mappings, undefined);
  }
});

test('keeps upstream datetime, display labels and source assertions without changing their meaning', () => {
  const { records, seasonUri, episodeUri } = fixture();
  const season = records.get(seasonUri);
  season.displayLabel = 'Part';
  season.displayNumber = 'VI';
  const metadata = records.get(episodeUri).metadata;
  metadata.releaseDate = '2024-05-25T00:00:00+01:00';
  metadata.url = 'https://example.org/show-page';
  metadata.eidr = '10.5240/AAAA-BBBB-CCCC-DDDD-EEEE-F';
  const { episode, season: parsedSeason } = readTitleGraphEpisode(records, episodeUri);
  assert.equal(episode.releaseDate, '2024-05-25T00:00:00+01:00');
  assert.equal(episode.airDate, undefined);
  assert.equal(episode.unverifiedUrl, 'https://example.org/show-page');
  assert.equal(episode.unverifiedEidr, '10.5240/AAAA-BBBB-CCCC-DDDD-EEEE-F');
  assert.equal(parsedSeason.displayLabel, 'Part');
  assert.equal(parsedSeason.displayNumber, 'VI');
});

test('rejects a missing record and distinguishes it from conflicting parent links', () => {
  const { records, seasonUri, episodeUri } = fixture();
  records.get(seasonUri).seriesRef = `at://${seriesDid}/${seriesType}/3n2ur3d43vc2g`;
  assert.throws(() => readTitleGraphEpisode(records, episodeUri), { code: 'TITLEGRAPH_HIERARCHY' });
  records.delete(seasonUri);
  assert.throws(() => readTitleGraphEpisode(records, episodeUri), { code: 'TITLEGRAPH_MISSING_RECORD' });
});

test('rejects the catalog and record-key deviations found in live TitleGraph examples', () => {
  const cases = [
    record => { delete record.metadata.productionStatus; },
    record => { delete record.openGraphType; delete record.schemaUrl; },
    record => { record.metadata.releaseDate = '2024-05-25'; },
    record => { record.metadata.proprietaryIds.push({ system: 'invalid' }); },
    record => { record.seasonRef = record.seriesRef; },
  ];
  for (const change of cases) {
    const { records, episodeUri } = fixture();
    change(records.get(episodeUri));
    assert.throws(() => readTitleGraphEpisode(records, episodeUri), { code: 'TITLEGRAPH_INVALID_RECORD' });
  }
  const { records, episodeUri } = fixture();
  const legacyUri = `at://${episodeDid}/${episodeType}/rolling-soldier-s1-e1`;
  records.set(legacyUri, records.get(episodeUri));
  assert.throws(() => readTitleGraphEpisode(records, legacyUri), { code: 'TITLEGRAPH_INVALID_RECORD' });
});
