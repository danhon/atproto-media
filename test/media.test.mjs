import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCatalogRecords, createPilotMedia, listPilotEpisodes, resolveEpisodeLink } from '../src/media.mjs';
import { validateCatalogGraph } from '../src/catalog-contract.mjs';
import { mediaCollections, parsePublicRecordUri } from '../src/record-contract.mjs';

const catalogDid = 'did:plc:abcdefghijklmnopqrstuvwx';
const catalogEpisode = `at://${catalogDid}/com.verylittlegravitas.media.episode/doctor-who-2024-73-yards`;
const appOrigin = 'https://media.example';

test('public references keep record-key case and reject aliases, incomplete paths and other collections', () => {
  const prefix = `at://${catalogDid}/${mediaCollections.episode}`;
  assert.deepEqual(parsePublicRecordUri(`${prefix}/Mixed-Key`, mediaCollections.episode), {
    did: catalogDid, collection: mediaCollections.episode, rkey: 'Mixed-Key',
  });
  for (const uri of [prefix, `${prefix}/.`, `${prefix}/id#/title`, `${prefix}/id?alias=1`, `${prefix}/extra/id`,
    `at://example.com/${mediaCollections.episode}/id`, `at:space/${catalogDid}/space/self`,
    `at://${catalogDid}/${mediaCollections.series}/id`]) {
    assert.equal(parsePublicRecordUri(uri, mediaCollections.episode), null, uri);
  }
});

test('catalog validation rejects invalid dates and parent disagreement but permits a verified foreign parent', () => {
  const foreign = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const seriesUri = `at://${catalogDid}/${mediaCollections.series}/MyShow`;
  const seasonUri = `at://${foreign}/${mediaCollections.season}/SeasonKey`;
  const episodeUri = `at://${catalogDid}/${mediaCollections.episode}/OldKey`;
  const records = new Map([
    [seriesUri, { $type: mediaCollections.series, title: 'A show' }],
    [seasonUri, { $type: mediaCollections.season, title: 'Specials', seriesUri, number: 0 }],
    [episodeUri, { $type: mediaCollections.episode, title: 'An episode', seriesUri, seasonUri, airDate: '2024-02-29' }],
  ]);
  assert.doesNotThrow(() => validateCatalogGraph(records));
  const episode = records.get(episodeUri);
  records.set(episodeUri, { ...episode, airDate: '2026-02-30' });
  assert.throws(() => validateCatalogGraph(records), /calendar date/);
  records.set(episodeUri, episode);
  records.set(seasonUri, { ...records.get(seasonUri), seriesUri: `at://${foreign}/${mediaCollections.series}/different` });
  assert.throws(() => validateCatalogGraph(records), /series|hierarchy/);
  records.delete(seasonUri);
  assert.throws(() => validateCatalogGraph(records), /season/);
});

test('the pilot issues linked AT URIs only with a configured catalog DID', () => {
  const media = createPilotMedia({ catalogDid });
  assert.equal(media.episode.uri, catalogEpisode);
  assert.equal(media.episode.seriesUri, media.series.uri);
  assert.equal(media.episode.seasonUri, media.season.uri);
  assert.equal(media.season.seriesUri, media.series.uri);
  assert.equal(createPilotMedia().episode.uri, null);
  assert.throws(() => createPilotMedia({ catalogDid: 'a-handle.example' }));
});

test('the BBC programme, iPlayer, IMDb, and episode page resolve to the same episode', () => {
  const media = createPilotMedia({ catalogDid, publicOrigin: appOrigin });
  const urls = [
    'https://www.bbc.co.uk/programmes/m001zpzs',
    'https://www.bbc.co.uk/iplayer/episode/m001zpzs/doctor-who-season-1-4-73-yards',
    'https://www.imdb.com/title/tt28704625/?ref_=tt_ov_inf',
    `${appOrigin}/episodes/73-yards`,
  ];
  for (const url of urls) {
    const match = resolveEpisodeLink(url, media);
    assert.equal(match?.episode.uri, catalogEpisode, url);
    assert.equal(match?.mapping.publisherDid, catalogDid, url);
  }
});

test('malformed links, untrusted hosts and related pages do not count as episode links', () => {
  const media = createPilotMedia({ catalogDid });
  const urls = [
    'not a link',
    'https://www.bbc.co.uk.example.org/programmes/m001zpzs',
    'https://www.imdb.com@elsewhere.example/title/tt28704625/',
    'https://user@www.imdb.com/title/tt28704625/',
    'https://www.imdb.com:8888/title/tt28704625/',
    'https://www.imdb.com/title/tt28704625/reviews/',
    'https://www.imdb.com/title/tt01234567/',
  ];
  for (const url of urls) {
    assert.equal(resolveEpisodeLink(url, media), null, url);
  }
});

test('untrusted claims are ignored and conflicting trusted claims remain unresolved', () => {
  const original = createPilotMedia({ catalogDid });
  const alternateDid = 'did:plc:zyxwvutsrqponmlkjihgfedc';
  const imdbClaim = original.mappings.find(({ source }) => source === 'imdb');
  const alternateClaim = { ...imdbClaim, publisherDid: alternateDid, episodeUri: `at://${alternateDid}/com.example.episode/a-different-episode` };
  const candidates = { ...original, mappings: [...original.mappings, alternateClaim] };
  assert.equal(resolveEpisodeLink(imdbClaim.url, candidates).episode.uri, catalogEpisode);
  assert.equal(resolveEpisodeLink(imdbClaim.url, { ...candidates, trustedPublishers: [catalogDid, alternateDid] }), null);
});

test('trusted published claims use the AT URI without requiring a local slug', () => {
  const media = createPilotMedia({ catalogDid });
  const imdbClaim = media.mappings.find(({ source }) => source === 'imdb');
  const { episodeId, ...publicClaim } = imdbClaim;
  assert.equal(resolveEpisodeLink(publicClaim.url, { ...media, mappings: [publicClaim] }).episode.uri, catalogEpisode);
});

test('all ten Widow’s Bay episodes have distinct official Apple TV pages', () => {
  const entries = listPilotEpisodes({ catalogDid }).filter(({ series }) => series.id === 'widows-bay');
  assert.deepEqual(entries.map(({ episode }) => episode.episodeNumber), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(new Set(entries.map(({ episode }) => episode.uri)).size, 10);
  const links = entries.map(({ episode }) => episode.sources.find(({ source }) => source === 'apple-tv').url);
  assert.equal(new Set(links).size, 10);
  for (const [index, entry] of entries.entries()) {
    assert.equal(entry.episode.watchUrl, links[index]);
    assert.equal(resolveEpisodeLink(links[index], entry)?.episode.uri, entry.episode.uri);
    assert.equal(resolveEpisodeLink(links[(index + 1) % links.length], entry), null);
  }
  assert.equal(createPilotMedia({ episodeId: 'widows-bay-s01e10' }).episode.title, 'We Hope You Enjoyed Your Time!');
  assert.equal(createPilotMedia({ episodeId: 'missing-episode' }), null);
});

test('the published catalog deduplicates hierarchy records and references published episode records', () => {
  const records = buildCatalogRecords({ catalogDid, publicOrigin: appOrigin });
  const address = ({ collection, rkey }) => `at://${catalogDid}/${collection}/${rkey}`;
  const addresses = new Set(records.map(address));
  assert.equal(addresses.size, records.length);
  assert.equal(records.filter(({ collection }) => collection.endsWith('.series')).length, 2);
  assert.equal(records.filter(({ collection }) => collection.endsWith('.season')).length, 2);
  assert.equal(records.filter(({ collection }) => collection.endsWith('.episode')).length, 11);
  assert.equal(records.filter(({ collection }) => collection.endsWith('.mapping')).length, 23);
  for (const { collection, record } of records) {
    assert.equal(collection, record.$type);
    for (const uri of [record.episodeUri, record.seriesUri, record.seasonUri].filter(Boolean)) {
      assert.ok(addresses.has(uri), uri);
    }
  }
  assert.throws(() => buildCatalogRecords(), /catalog DID/);
});
