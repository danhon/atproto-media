import { readFile } from 'node:fs/promises';
import { LexiconIterableIndexer, LexiconSchemaBuilder } from '@atproto/lex-document';
import { validateCatalogRecord } from './catalog-contract.mjs';
import { mediaCollections, mediaNamespace, parsePublicRecordUri } from './record-contract.mjs';

const collection = mediaNamespace + '.collection';
const member = mediaNamespace + '.collectionMember';
const televisionSubjects = new Set([mediaCollections.series, mediaCollections.season, mediaCollections.episode]);
const nonSubjects = new Set([
  mediaCollections.numbering, mediaCollections.mapping, mediaCollections.reply, mediaCollections.watch, mediaCollections.watchspace,
  mediaNamespace + '.clubpost', mediaNamespace + '.clubspace', mediaNamespace + '.clubcover', mediaNamespace + '.clubpubliccover', member,
]);

export const collectionLexicons = await Promise.all(['collection', 'collection-member'].map(kind => (
  readFile(new URL('../lexicons/' + kind + '.json', import.meta.url), 'utf8').then(JSON.parse)
)));
const validators = await LexiconSchemaBuilder.buildAll(new LexiconIterableIndexer(collectionLexicons));

export function validateCollectionRecord(uri, record) {
  const address = parsePublicRecordUri(uri);
  const validator = address && validators.get(address.collection + '#main');
  if (!validator || address.collection !== record?.$type || !validator.safeParse(record).success) {
    throw new TypeError('Invalid collection record');
  }
  if (record.sourceUrl !== undefined) {
    const source = URL.parse(record.sourceUrl);
    if (source?.protocol !== 'https:' || source.username || source.password) throw new TypeError('Invalid public collection citation');
  }
  if (address.collection === collection) {
    if (!record.title.trim() || !record.kind.trim()) throw new TypeError('Collection title and kind are required');
  } else {
    const owner = parsePublicRecordUri(record.collectionUri, collection);
    const target = parsePublicRecordUri(record.memberUri);
    if (owner?.did !== address.did) throw new TypeError('Collection member must be written by the collection owner');
    if (!target?.collection.startsWith(mediaNamespace + '.') || nonSubjects.has(target.collection)) {
      throw new TypeError('Invalid public collection member reference');
    }
  }
  return address;
}

function memberStatus(uri, records, collections) {
  const address = parsePublicRecordUri(uri);
  if (address.collection === collection) return collections.has(uri) ? 'ready' : 'unresolved';
  if (!televisionSubjects.has(address.collection)) return 'unsupported';
  try {
    validateCatalogRecord(uri, records.get(uri));
    return 'ready';
  } catch {
    return 'unresolved';
  }
}

function compareMembers(left, right) {
  const leftPosition = left.position ?? Number.MAX_SAFE_INTEGER;
  const rightPosition = right.position ?? Number.MAX_SAFE_INTEGER;
  if (leftPosition !== rightPosition) return leftPosition - rightPosition;
  if (left.uri === right.uri) return 0;
  return left.uri < right.uri ? -1 : 1;
}

export function indexCollections(records) {
  const collections = new Map();
  const memberships = [];
  for (const [uri, record] of records) {
    if (record?.$type !== collection && record?.$type !== member) continue;
    try {
      validateCollectionRecord(uri, record);
    } catch {
      continue;
    }
    if (record.$type === collection) collections.set(uri, structuredClone(record));
    else memberships.push([uri, record]);
  }

  const groups = new Map();
  for (const [uri, { collectionUri, memberUri, position, sourceUrl }] of memberships) {
    if (!collections.has(collectionUri)) continue;
    const group = groups.get(collectionUri) ?? [];
    group.push({ uri, memberUri, position, sourceUrl, status: memberStatus(memberUri, records, collections) });
    groups.set(collectionUri, group);
  }
  for (const group of groups.values()) group.sort(compareMembers);

  return {
    direct(uri) {
      const record = collections.get(uri);
      if (record) return structuredClone({ record, members: groups.get(uri) ?? [] });
    },

    expand(uri, { maxDepth = 8, maxEdges = 1000 } = {}) {
      if (!collections.has(uri)) return undefined;
      if (!Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 8
        || !Number.isInteger(maxEdges) || maxEdges < 1 || maxEdges > 1000) {
        throw new RangeError('Collection expansion exceeds supported limits');
      }

      const occurrences = [];
      const issues = [];
      const path = new Set([uri]);
      let seen = 0;

      function visit(current, edgePath) {
        for (const edge of groups.get(current) ?? []) {
          if (seen === maxEdges) {
            issues.push({ edgeUri: edge.uri, status: 'limit' });
            return false;
          }
          seen += 1;
          const nextPath = [...edgePath, edge.uri];
          if (edge.status !== 'ready') {
            issues.push({ edgeUri: edge.uri, status: edge.status });
          } else if (!collections.has(edge.memberUri)) {
            occurrences.push({ memberUri: edge.memberUri, edgePath: nextPath });
          } else if (path.has(edge.memberUri)) {
            issues.push({ edgeUri: edge.uri, status: 'cycle' });
          } else if (edgePath.length >= maxDepth) {
            issues.push({ edgeUri: edge.uri, status: 'limit' });
          } else {
            path.add(edge.memberUri);
            if (!visit(edge.memberUri, nextPath)) return false;
            path.delete(edge.memberUri);
          }
        }
        return true;
      }

      visit(uri, []);
      return { occurrences, issues };
    },
  };
}
