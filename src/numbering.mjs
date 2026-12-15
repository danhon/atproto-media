import { isDeepStrictEqual } from 'node:util';
import { LexiconIterableIndexer, LexiconSchemaBuilder } from '@atproto/lex-document';
import schema from '../lexicons/numbering.json' with { type: 'json' };
import snl from '../data/television-fixtures/saturday-night-live.json' with { type: 'json' };
import { buildBackfillRecords } from './media.mjs';
import { normalizeMappingClaim } from './mappings.mjs';
import { mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

const { numbering, mapping, episode, series } = mediaCollections;
const validators = await LexiconSchemaBuilder.buildAll(new LexiconIterableIndexer([schema]));
const validator = validators.get(numbering + '#main');
const seriesKey = snl.series[0].key;
const seasons = new Map(snl.seasons.map(row => [row.key, row.number]));
const installments = new Map(snl.episodes.map(row => [row.key, row]));

// Validate evidence separately from the Lexicon's field types. The preview
// supports only the catalog owner's own mappings and primary provider lists.
export function validateNumberingClaim(record, did, records) {
  if (record?.$type !== numbering || !validator.safeParse(record).success
    || (record.numbered ? !Number.isInteger(record.episodeNumber) : Object.hasOwn(record, 'episodeNumber'))
    || record.scheme !== 'default' || !['tvmaze', 'peacock'].includes(record.provider)) {
    throw new TypeError('Invalid or unsupported numbering claim');
  }
  const target = (uri, collection) => {
    const value = records.get(uri);
    if (parsePublicRecordUri(uri, collection)?.did !== did || value?.$type !== collection) {
      throw new TypeError('Missing or foreign numbering target');
    }
    return value;
  };
  target(record.seriesUri, series);
  const subject = target(record.episodeUri, episode);
  const evidence = target(record.mappingUri, mapping);
  if (subject.seriesUri !== record.seriesUri || evidence.episodeUri !== record.episodeUri
    || evidence.source !== record.provider || !normalizeMappingClaim(evidence)) {
    throw new TypeError('Inconsistent numbering evidence');
  }
}

// The record key uses the existing provider mapping and the ordering scheme.
// Neither a changed ordinal nor a second broadcast creates a new address.
export function buildNumberingPreview(options) {
  const { catalogDid } = options;
  const records = new Map(buildBackfillRecords(seriesKey, options).map(({ collection, rkey, record }) =>
    [`at://${catalogDid}/${collection}/${rkey}`, record]));
  const claims = [];
  for (const [mappingUri, evidence] of records) {
    if (evidence.$type !== mapping) continue;
    const { episodeUri, source: provider } = evidence;
    const row = installments.get(parsePublicRecordUri(episodeUri, episode).rkey);
    const episodeNumber = provider === 'peacock' ? row.peacockNumber : row.number;
    const numbered = !(provider === 'tvmaze' && row.tvmazeUnnumbered === true);
    if (numbered !== (episodeNumber !== undefined)) throw new TypeError('Missing or conflicting source ordinal');
    const record = {
      $type: numbering, seriesUri: records.get(episodeUri).seriesUri, episodeUri, mappingUri,
      provider, scheme: 'default', seasonNumber: seasons.get(row.seasonKey), numbered,
      ...(numbered && { episodeNumber }),
    };
    validateNumberingClaim(record, catalogDid, records);
    const rkey = record.scheme + '-' + parsePublicRecordUri(mappingUri, mapping).rkey;
    claims.push({ collection: numbering, rkey, record });
  }
  return { claims, records };
}

const fields = new Set(['series', 'provider', 'season', 'episode']);
const ordinal = value => /^(0|[1-9][0-9]{0,9})$/.test(value) && Number(value) <= 2147483647;

export function parseNumberingQuery(params) {
  for (const key of params.keys()) {
    if (!fields.has(key) || params.getAll(key).length !== 1) return null;
  }
  const query = Object.fromEntries(params);
  if (query.series !== seriesKey || (query.provider !== undefined && !['peacock', 'tvmaze'].includes(query.provider))
    || (query.season !== undefined && !ordinal(query.season))
    || (query.episode !== undefined && (query.season === undefined || !ordinal(query.episode)))) return null;
  return query;
}

export function lookupNumbering({ claims, records }, query, snapshot) {
  // Avoid a false unique result if one provider's evidence was withdrawn.
  const published = snapshot && new Map(snapshot.records.map(row => [row.uri, row.value]));
  const candidates = new Map();
  for (const claim of claims) {
    const { provider, seasonNumber, episodeNumber, seriesUri, episodeUri, mappingUri } = claim.record;
    if ((query.provider !== undefined && provider !== query.provider)
      || (query.season !== undefined && seasonNumber !== Number(query.season))
      || (query.episode !== undefined && episodeNumber !== Number(query.episode))) continue;
    const backing = [seriesUri, episodeUri, mappingUri];
    const { seasonUri } = records.get(episodeUri);
    if (seasonUri) backing.push(seasonUri);
    if (published && backing.some(uri => !published.has(uri) || !isDeepStrictEqual(published.get(uri), records.get(uri)))) {
      return { status: 'evidence-unavailable' };
    }
    if (!candidates.has(episodeUri)) candidates.set(episodeUri, { episodeUri, title: records.get(episodeUri).title, claims: [] });
    candidates.get(episodeUri).claims.push({ ...claim, sourceUrl: records.get(mappingUri).url });
  }
  const status = !candidates.size ? 'unresolved' : query.episode === undefined ? 'listed'
    : candidates.size === 1 ? 'matched' : 'ambiguous';
  return { status, preview: true, evidence: published ? 'published-catalog' : 'local-import', candidates: [...candidates.values()] };
}
