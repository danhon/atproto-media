import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { catalogLexicons } from '../src/catalog-contract.mjs';
import { collectionLexicons, indexCollections, validateCollectionRecord } from '../src/collection-contract.mjs';
import { buildBackfillRecords, buildCatalogRecords } from '../src/media.mjs';
import { mediaNamespace } from '../src/record-contract.mjs';

const guide = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const catalogDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const other = 'did:plc:cccccccccccccccccccccccc';
const origin = 'https://media.example.com';
const fixture = JSON.parse(await readFile(new URL('./fixtures/franchise-collections.json', import.meta.url), 'utf8'));
const uri = (did, kind, key) => 'at://' + did + '/' + mediaNamespace + '.' + kind + '/' + key;
const guideCollection = key => uri(guide, 'collection', key);
const guideEdge = key => uri(guide, 'collectionMember', key);
const memberType = mediaNamespace + '.collectionMember';
const catalogOptions = { catalogDid, publicOrigin: origin };

function records() {
  const published = [
    ...buildCatalogRecords(catalogOptions),
    ...buildBackfillRecords('doctor-who', catalogOptions),
    ...buildBackfillRecords('star-trek', catalogOptions),
  ];
  return new Map([
    ...published.map(({ collection, rkey, record }) => ['at://' + catalogDid + '/' + collection + '/' + rkey, record]),
    ...fixture.map(({ uri, value }) => [uri, value]),
  ]);
}

function putEdge(snapshot, key, collectionUri, memberUri, fields = {}, did = guide) {
  const edgeUri = uri(did, 'collectionMember', key);
  snapshot.set(edgeUri, { $type: memberType, collectionUri, memberUri, ...fields });
  return edgeUri;
}

test('candidate collection Lexicons validate sample records and leave the publication manifest at four schemas', () => {
  assert.deepEqual(collectionLexicons.map(schema => schema.id), [
    mediaNamespace + '.collection', mediaNamespace + '.collectionMember',
  ]);
  for (const { uri, value } of fixture.filter(({ value }) => collectionLexicons.some(schema => schema.id === value.$type))) {
    assert.doesNotThrow(() => validateCollectionRecord(uri, value));
  }
  assert.deepEqual(catalogLexicons.map(schema => schema.id), ['series', 'season', 'episode', 'mapping'].map(kind => mediaNamespace + '.' + kind));
});

test('franchise and special collections preserve existing media parentage and stable IDs', () => {
  const snapshot = records();
  const graph = indexCollections(snapshot);
  const who = graph.direct(guideCollection('doctor-who'));
  assert.deepEqual(who.members.map(edge => edge.memberUri), [
    uri(catalogDid, 'series', 'doctor-who-1963'),
    uri(catalogDid, 'series', 'doctor-who-2005'),
    uri(catalogDid, 'series', 'doctor-who-2024'),
    guideCollection('doctor-who-60th-anniversary-specials'),
  ]);
  const expanded = graph.expand(guideCollection('whoniverse'));
  assert.deepEqual(expanded.issues, []);
  const special = uri(catalogDid, 'episode', 'doctor-who-2024-tvmaze-2688613');
  assert.ok(expanded.occurrences.some(entry => entry.memberUri === special));
  assert.equal(snapshot.get(special).title, 'The Star Beast');
  assert.equal(snapshot.get(special).seasonUri, undefined);

  const trek = graph.direct(guideCollection('star-trek'));
  const picard = graph.direct(uri(other, 'collection', 'picard-companions'));
  const mars = uri(catalogDid, 'episode', 'star-trek-short-treks-tvmaze-1685792');
  assert.equal(trek.members.length, 3);
  assert.deepEqual(picard.members.map(edge => edge.memberUri), [
    uri(catalogDid, 'season', 'star-trek-picard-season-1'), mars,
  ]);
  assert.ok(trek.members.every(edge => edge.status === 'ready'));
  assert.ok(picard.members.every(edge => edge.status === 'ready'));
  assert.equal(snapshot.get(mars).seriesUri, uri(catalogDid, 'series', 'star-trek-short-treks'));
});

test('Marvel phases use season subjects while viewing orders retain repeated occurrences', () => {
  const graph = indexCollections(records());
  const first = uri(catalogDid, 'season', 'loki-season-1');
  const second = uri(catalogDid, 'season', 'loki-season-2');
  const saga = guideCollection('multiverse-saga');
  const displayCopy = graph.direct(saga);
  displayCopy.members.reverse();
  displayCopy.members[0].memberUri = guideCollection('phase-four');
  assert.deepEqual(graph.expand(saga).occurrences.map(entry => entry.memberUri), [first, second]);
  const timeline = graph.expand(uri(other, 'collection', 'marvel-timeline')).occurrences;
  assert.deepEqual(timeline.map(entry => entry.memberUri), [first, second, first]);
  assert.notDeepEqual(timeline[0].edgePath, timeline[2].edgePath);
});

test('only a collection owner can assert membership and both endpoints must be public typed records', () => {
  const snapshot = records();
  const root = guideCollection('phase-five');
  const season = uri(catalogDid, 'season', 'loki-season-2');
  const forged = putEdge(snapshot, 'forged', root, season, {}, other);
  const missing = putEdge(snapshot, 'unresolved', root, uri(catalogDid, 'season', 'removed-season'));
  const unsupported = putEdge(snapshot, 'unsupported', root, uri(catalogDid, 'film', 'pending-work'));
  const malformed = [
    putEdge(snapshot, 'private', root, 'at:space/' + guide + '/com.example.private/club/' + catalogDid + '/com.example.private.post/private'),
    putEdge(snapshot, 'handle', root, 'at://catalog.example.com/' + mediaNamespace + '.season/s1'),
    putEdge(snapshot, 'public-post', root, 'at://' + catalogDid + '/app.bsky.feed.post/post'),
    putEdge(snapshot, 'wrong-root', uri(guide, 'series', 'wrong-root'), season),
    putEdge(snapshot, 'private-evidence', root, season, { sourceUrl: 'https://user:pass@example.com/hidden' }),
  ];
  for (const edgeUri of [...malformed, forged]) assert.throws(() => validateCollectionRecord(edgeUri, snapshot.get(edgeUri)));
  for (const edgeUri of [missing, unsupported]) assert.doesNotThrow(() => validateCollectionRecord(edgeUri, snapshot.get(edgeUri)));

  const graph = indexCollections(snapshot);
  assert.deepEqual(graph.direct(root).members.map(edge => [edge.uri, edge.status]), [
    [guideEdge('phase-five-loki'), 'ready'], [missing, 'unresolved'], [unsupported, 'unsupported'],
  ]);
  snapshot.set(season, { $type: mediaNamespace + '.series', title: 'Wrong record type' });
  assert.equal(indexCollections(snapshot).direct(root).members[0].status, 'unresolved');
});

test('full URIs, stable ordering, deletion, and path-local cycle detection hold across curators', () => {
  const snapshot = records();
  const root = guideCollection('whoniverse');
  const otherRoot = uri(other, 'collection', 'whoniverse');
  const who = guideCollection('doctor-who');
  snapshot.set(otherRoot, { $type: mediaNamespace + '.collection', kind: 'franchise', title: 'Other Whoniverse' });
  const foreign = putEdge(snapshot, 'a-shared-key', otherRoot, who, { position: 0 }, other);
  const earlier = putEdge(snapshot, 'a-shared-key', root, otherRoot, { position: 0 });
  const later = putEdge(snapshot, 'z-loop', root, root, { position: 0 });
  const back = putEdge(snapshot, 'return', otherRoot, root, { position: 1 }, other);
  const graph = indexCollections(snapshot);
  assert.deepEqual(graph.direct(root).members.map(edge => edge.uri), [earlier, later, guideEdge('whoniverse-programme')]);
  assert.deepEqual(graph.direct(otherRoot).members.map(edge => edge.uri), [foreign, back]);
  assert.deepEqual(graph.expand(root).issues.map(issue => [issue.edgeUri, issue.status]), [[back, 'cycle'], [later, 'cycle']]);
  assert.equal(graph.expand(root).occurrences.length, 12);
  assert.deepEqual(graph.expand(root, { maxDepth: 0 }).issues.map(issue => issue.status), ['limit', 'cycle', 'limit']);
  assert.equal(graph.expand(root, { maxEdges: 1 }).issues[0].status, 'limit');
  snapshot.delete(earlier);
  snapshot.delete(who);
  const updated = indexCollections(snapshot);
  assert.equal(updated.direct(root).members.length, 2);
  assert.equal(updated.direct(root).members.at(-1).status, 'unresolved');
  assert.equal(updated.direct(who), undefined);
});
