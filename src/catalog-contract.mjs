import { readFile } from 'node:fs/promises';
import { LexiconIterableIndexer, LexiconSchemaBuilder } from '@atproto/lex-document';
import { isCalendarDate, mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

export const catalogKinds = Object.freeze(['series', 'season', 'episode', 'mapping']);
export const catalogLexicons = await Promise.all(catalogKinds.map(async kind => (
  JSON.parse(await readFile(new URL(`../lexicons/${kind}.json`, import.meta.url), 'utf8'))
)));
const validators = await LexiconSchemaBuilder.buildAll(new LexiconIterableIndexer(catalogLexicons));
const { series, season, episode, mapping } = mediaCollections;

export function validateCatalogRecord(uri, record) {
  const address = parsePublicRecordUri(uri);
  const validator = validators.get(`${address?.collection}#main`);
  if (!validator || address.collection !== record?.$type || !validator.safeParse(record).success) {
    throw new TypeError(`Invalid catalog record at ${uri}`);
  }
  if (address.collection !== mapping && !record.title.trim()) throw new TypeError(`Missing display title at ${uri}`);
  if (address.collection === episode && record.airDate !== undefined && !isCalendarDate(record.airDate)) {
    throw new TypeError(`Invalid calendar date at ${uri}`);
  }
  return address;
}

export function validateCatalogGraph(records) {
  function verifiedTarget(uri, collection) {
    if (!parsePublicRecordUri(uri, collection) || records.get(uri)?.$type !== collection) {
      throw new TypeError(`Unverified ${collection.split('.').at(-1)} reference`);
    }
    return records.get(uri);
  }

  for (const [uri, record] of records) {
    const { collection } = validateCatalogRecord(uri, record);
    if (collection === season || collection === episode) verifiedTarget(record.seriesUri, series);
    if (collection === episode && record.seasonUri !== undefined) {
      const parent = verifiedTarget(record.seasonUri, season);
      if (parent.seriesUri !== record.seriesUri) throw new TypeError(`Inconsistent series hierarchy at ${uri}`);
    }
    if (collection === mapping) verifiedTarget(record.episodeUri, episode);
  }
}
