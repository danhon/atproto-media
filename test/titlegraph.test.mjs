import assert from 'node:assert/strict';
import test from 'node:test';
import { readTitleGraphEpisode } from '../src/titlegraph.mjs';

const seriesDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const seasonDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const episodeDid = 'did:plc:cccccccccccccccccccccccc';
const seriesType = 'org.titlegraph.catalog.series';
const seasonType = 'org.titlegraph.catalog.season';
const episodeType = 'org.titlegraph.catalog.episode';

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
