import { isStringFormat } from '@atproto/lex';

export const mediaNamespace = 'com.verylittlegravitas.media';
export const lexiconCollection = 'com.atproto.lexicon.schema';
export const mediaCollections = Object.freeze({
  series: `${mediaNamespace}.series`,
  season: `${mediaNamespace}.season`,
  episode: `${mediaNamespace}.episode`,
  numbering: `${mediaNamespace}.numbering`,
  mapping: `${mediaNamespace}.mapping`,
  reply: `${mediaNamespace}.reply`,
  watch: `${mediaNamespace}.watch`,
  watchspace: `${mediaNamespace}.watchspace`,
});

export function isActorDid(value) {
  return typeof value === 'string' && value.length <= 2048 && (
    /^did:plc:[a-z2-7]{24}$/.test(value)
    || /^did:web:(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(value)
  );
}

export function parsePublicRecordUri(input, expectedCollection) {
  if (typeof input !== 'string' || input.length > 8192) return null;
  const parts = /^at:\/\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)$/.exec(input);
  if (!parts) return null;
  const [, did, collection, rkey] = parts;
  if (!isActorDid(did) || !isStringFormat(collection, 'nsid') || !isStringFormat(rkey, 'record-key')) return null;
  if (expectedCollection !== undefined && collection !== expectedCollection) return null;
  return { did, collection, rkey };
}

export function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
