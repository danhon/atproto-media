import { jsonToLex, l } from '@atproto/lex';
import { parsePublicRecordUri } from './record-contract.mjs';

const types = {
  series: 'org.titlegraph.catalog.series',
  season: 'org.titlegraph.catalog.season',
  episode: 'org.titlegraph.catalog.episode',
};

// Catalog constraints from TitleGraph 0.1.16, commit d530c4b87dd4425464e19f710444094a31b3982e.
const { array, blob, boolean, integer, literal, object, optional, string } = l;
const atUri = string({ format: 'at-uri' });
const url = string({ format: 'uri' });
const datetime = string({ format: 'datetime' });
const image = blob({ accept: ['image/jpeg', 'image/png', 'image/webp'] });
const proprietaryId = object({ system: string(), id: string() });
const credit = object({
  role: string(),
  name: string(),
  character: optional(string({ maxLength: 300 })),
  order: optional(integer()),
  did: optional(string({ format: 'did' })),
  proprietaryIds: optional(array(proprietaryId)),
});
const technicalSpecs = object({
  resolutions: optional(array(string())),
  aspectRatios: optional(array(string())),
  primaryLanguages: optional(array(string())),
  dubbedLanguages: optional(array(string())),
  subtitleLanguages: optional(array(string())),
  accessibilityFeatures: optional(array(string())),
});
const metadata = object({
  title: string({ maxLength: 500 }),
  productionStatus: l.enum([
    'pitch', 'script', 'development', 'pre-production', 'production', 'post-production', 'completed', 'released',
  ]),
  canonicalRef: optional(atUri),
  sourceRefs: optional(array(atUri)),
  curatedBy: optional(string({ format: 'did' })),
  originalTitle: optional(string({ maxLength: 500 })),
  description: optional(string({ maxLength: 10000 })),
  localizedDescriptions: optional(array(object({
    lang: string({ maxLength: 20 }),
    text: string({ maxLength: 10000 }),
  }))),
  url: optional(url),
  synopsis: optional(string({ maxLength: 1000 })),
  releaseYear: optional(integer()),
  releaseDate: optional(datetime),
  countriesOfOrigin: optional(array(string({ maxLength: 10 }))),
  contentRating: optional(string()),
  genres: optional(array(string())),
  eidr: optional(string()),
  proprietaryIds: optional(array(proprietaryId)),
  technicalSpecs: optional(technicalSpecs),
  imagePortrait: optional(image),
  imagePortraitUrl: optional(url),
  imageLandscape: optional(image),
  imageLandscapeUrl: optional(url),
  imageBackground: optional(image),
  imageBackgroundUrl: optional(url),
  titleTreatment: optional(blob({ accept: ['image/png', 'image/webp'] })),
  titleTreatmentUrl: optional(url),
  seeking: optional(array(string({ maxLength: 50 }))),
  pitchMaterialsUrl: optional(url),
  credits: optional(array(credit)),
});
const timestamps = { createdAt: optional(datetime), updatedAt: optional(datetime) };
const schemas = {
  series: l.record('tid', types.series, object({
    openGraphType: literal('video.tv_show'),
    schemaUrl: literal('https://schema.org/TVSeries'),
    metadata,
    totalSeasons: optional(integer()),
    isOngoing: optional(boolean()),
    trailerUrl: optional(url),
    ...timestamps,
  })),
  season: l.record('tid', types.season, object({
    schemaUrl: literal('https://schema.org/TVSeason'),
    seriesRef: atUri,
    displayLabel: string({ maxLength: 50 }),
    displayNumber: string({ maxLength: 20 }),
    totalEpisodes: optional(integer()),
    metadata,
    trailerUrl: optional(url),
    ...timestamps,
  })),
  episode: l.record('tid', types.episode, object({
    openGraphType: literal('video.episode'),
    schemaUrl: literal('https://schema.org/TVEpisode'),
    seriesRef: atUri,
    seasonRef: atUri,
    episodeNumber: integer(),
    metadata,
    durationSeconds: optional(integer({ minimum: 1 })),
    ...timestamps,
  })),
};
const tid = l.recordKey('tid');

function readRecord(records, uri, kind) {
  const invalidRecord = () => Object.assign(new TypeError(`Invalid TitleGraph ${kind} record at ${uri}`), {
    code: 'TITLEGRAPH_INVALID_RECORD',
  });
  const address = parsePublicRecordUri(uri, types[kind]);
  if (!address || !tid.safeParse(address.rkey).success) throw invalidRecord();
  if (!records.has(uri)) {
    throw Object.assign(new TypeError(`Missing TitleGraph ${kind} record at ${uri}`), {
      code: 'TITLEGRAPH_MISSING_RECORD',
    });
  }
  let value;
  try {
    value = jsonToLex(records.get(uri));
  } catch {
    throw invalidRecord();
  }
  const parsed = schemas[kind].safeParse(value);
  if (!parsed.success) throw invalidRecord();
  return { uri, publisherDid: address.did, value: parsed.value };
}

function describe({ uri, publisherDid, value: { metadata } }) {
  const { title, description, productionStatus, releaseDate, url, eidr, proprietaryIds = [] } = metadata;
  return {
    uri,
    publisherDid,
    title,
    description,
    productionStatus,
    releaseDate,
    unverifiedUrl: url,
    unverifiedEidr: eidr,
    unverifiedProviderIds: proprietaryIds.map(({ system, id }) => ({ system, id })),
  };
}

// The caller supplies PDS record values keyed by their original DID-based AT URIs.
export function readTitleGraphEpisode(records, episodeUri) {
  const episode = readRecord(records, episodeUri, 'episode');
  const { seriesRef, seasonRef, episodeNumber, durationSeconds } = episode.value;
  const season = readRecord(records, seasonRef, 'season');
  const series = readRecord(records, seriesRef, 'series');
  if (season.value.seriesRef !== series.uri) {
    throw Object.assign(new TypeError(`Inconsistent TitleGraph series references at ${season.uri} and ${episode.uri}`), {
      code: 'TITLEGRAPH_HIERARCHY',
    });
  }

  return {
    series: describe(series),
    season: {
      ...describe(season),
      seriesUri: series.uri,
      displayLabel: season.value.displayLabel,
      displayNumber: season.value.displayNumber,
    },
    episode: {
      ...describe(episode),
      seriesUri: series.uri,
      seasonUri: season.uri,
      episodeNumber,
      durationSeconds,
    },
  };
}
