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

function records(...extraBackfills) {
  const published = [
    ...buildCatalogRecords(catalogOptions),
    ...buildBackfillRecords('doctor-who', catalogOptions),
    ...buildBackfillRecords('star-trek', catalogOptions),
    ...extraBackfills.flatMap(name => buildBackfillRecords(name, catalogOptions)),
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

function putCollection(snapshot, key, kind, title, members, did = guide) {
  const root = uri(did, 'collection', key);
  snapshot.set(root, { $type: mediaNamespace + '.collection', kind, title });
  members.forEach((member, position) => putEdge(snapshot, `${key}-${position}`, root, member, { position }, did));
  return root;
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

test('Battlestar Galactica keeps separate runs and distinguishes web installments from the recut', () => {
  const snapshot = records('television-fixtures');
  const productions = ['battlestar-galactica-1978', 'battlestar-galactica-2003-miniseries', 'battlestar-galactica-2004'];
  const [original, miniseries, reboot] = productions.map(key => uri(catalogDid, 'series', key));
  const prequel = uri(catalogDid, 'series', 'battlestar-galactica-blood-and-chrome');
  const parts = [...snapshot].filter(([, record]) => record.seriesUri === prequel && record.$type === mediaNamespace + '.episode')
    .sort(([, left], [, right]) => left.episodeNumber - right.episodeNumber);
  const installments = parts.map(([address]) => address);
  assert.deepEqual(parts.map(([, record]) => record.episodeNumber), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.ok(parts.every(([, record]) => record.seasonUri === undefined));
  const web = putCollection(snapshot, 'blood-and-chrome-web', 'viewing-order', 'Blood & Chrome web release', installments);
  const reimagined = putCollection(snapshot, 'battlestar-reimagined', 'saga', 'Reimagined Battlestar Galactica', [miniseries, reboot, web]);
  const franchise = putCollection(snapshot, 'battlestar-galactica', 'franchise', 'Battlestar Galactica', [original, reimagined]);
  const recut = putEdge(snapshot, 'blood-and-chrome-tv-cut', reimagined,
    uri(catalogDid, 'film', 'blood-and-chrome-tv-cut'), { position: 3 });

  const { occurrences, issues } = indexCollections(snapshot).expand(franchise);
  assert.deepEqual(occurrences.map(entry => entry.memberUri), [original, miniseries, reboot, ...installments]);
  assert.deepEqual(issues, [{ edgeUri: recut, status: 'unsupported' }]);
  for (const key of productions) {
    const localSeason = snapshot.get(uri(catalogDid, 'season', key + '-season-1'));
    assert.equal(localSeason.seriesUri, uri(catalogDid, 'series', key));
    assert.equal(localSeason.number, 1);
  }
});

test('Detective Conan story grouping preserves the original and both remake episode addresses', () => {
  const snapshot = records('television-fixtures');
  const [original, first, second] = ['k19960408', 'k20210306', 'k20210313']
    .map(key => uri(catalogDid, 'episode', 'detective-conan-ytv-' + key));
  const remake = putCollection(snapshot, 'moonlight-sonata-2021', 'story', 'Moonlight Sonata (2021)', [first, second]);
  const story = putCollection(snapshot, 'moonlight-sonata', 'story', 'Moonlight Sonata', [original, remake]);
  const result = indexCollections(snapshot).expand(story);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.occurrences.map(entry => entry.memberUri), [original, first, second]);
  assert.deepEqual(result.occurrences.map(entry => entry.edgePath.length), [1, 2, 2]);
  assert.deepEqual([original, first, second].map(address => {
    const { seriesUri, seasonUri, episodeNumber } = snapshot.get(address);
    assert.equal(seriesUri, uri(catalogDid, 'series', 'detective-conan'));
    assert.equal(seasonUri, undefined);
    return episodeNumber;
  }), [11, 1000, 1001]);
});

test('Power Rangers viewing groups preserve local seasons, separate franchises, and a seasonless reunion', () => {
  const snapshot = records('television-fixtures');
  const dino = uri(catalogDid, 'series', 'power-rangers-dino-fury');
  const ryusoulger = uri(catalogDid, 'series', 'kishiryu-sentai-ryusoulger');
  const mighty = uri(catalogDid, 'series', 'mighty-morphin-power-rangers');
  const reunion = uri(catalogDid, 'episode', 'mighty-morphin-power-rangers-once-and-always');
  const anniversary = putCollection(snapshot, 'power-rangers-anniversary', 'specials', 'Power Rangers anniversary', [reunion]);
  const rangers = putCollection(snapshot, 'power-rangers', 'franchise', 'Power Rangers', [mighty, dino, anniversary]);
  const sentai = putCollection(snapshot, 'super-sentai', 'franchise', 'Super Sentai', [ryusoulger]);
  const dinoSeason = uri(catalogDid, 'season', 'power-rangers-dino-fury-season-1');
  const sentaiSeason = uri(catalogDid, 'season', 'kishiryu-sentai-ryusoulger-season-1');
  const comparison = putCollection(snapshot, 'dino-fury-source-viewing', 'viewing-order', 'Dino Fury and Ryusoulger', [dinoSeason, sentaiSeason]);
  const graph = indexCollections(snapshot);

  for (const [collection, expected] of [[rangers, [mighty, dino, reunion]], [sentai, [ryusoulger]], [comparison, [dinoSeason, sentaiSeason]]]) {
    const { occurrences, issues } = graph.expand(collection);
    assert.deepEqual(issues, []);
    assert.deepEqual(occurrences.map(entry => entry.memberUri), expected);
  }
  for (const [season, series] of [[dinoSeason, dino], [sentaiSeason, ryusoulger]]) {
    assert.equal(snapshot.get(season).seriesUri, series);
    assert.equal(snapshot.get(season).number, 1);
  }
  assert.equal(snapshot.get(reunion).seriesUri, mighty);
  assert.equal(snapshot.get(reunion).seasonUri, undefined);
  assert.equal(snapshot.get(reunion).episodeNumber, undefined);
});

test('Simpsons anthology and crossover collections leave episode placement and another curator intact', () => {
  const snapshot = records('television-fixtures');
  const first = uri(catalogDid, 'episode', 'the-simpsons-tvmaze-3034363');
  const second = uri(catalogDid, 'episode', 'the-simpsons-tvmaze-3047395');
  const short = uri(catalogDid, 'episode', 'the-simpsons-disney-plus-3ffb8049-a23a-4251-b0f6-8a70386919e2');
  const anthology = putCollection(snapshot, 'treehouse-of-horror', 'specials', 'Treehouse of Horror', [first, second]);
  const shorts = putCollection(snapshot, 'simpsons-shorts', 'specials', 'The Simpsons shorts', [short]);
  const crossovers = putCollection(snapshot, 'marvel-crossovers', 'specials', 'Marvel crossovers', [short], other);
  const graph = indexCollections(snapshot);
  assert.deepEqual(graph.direct(anthology).members.map(edge => [edge.memberUri, edge.position, edge.status]), [
    [first, 0, 'ready'], [second, 1, 'ready'],
  ]);
  assert.deepEqual([first, second].map(address => {
    const { seasonUri, episodeNumber } = snapshot.get(address);
    assert.equal(seasonUri, uri(catalogDid, 'season', 'the-simpsons-season-36'));
    return episodeNumber;
  }), [5, 7]);
  assert.equal(snapshot.get(short).seriesUri, uri(catalogDid, 'series', 'the-simpsons'));
  assert.equal(snapshot.get(short).seasonUri, undefined);
  const simpsonsOccurrence = graph.direct(shorts).members[0];
  const marvelOccurrence = graph.direct(crossovers).members[0];
  assert.deepEqual([simpsonsOccurrence.memberUri, marvelOccurrence.memberUri], [short, short]);
  assert.deepEqual([simpsonsOccurrence.status, marvelOccurrence.status], ['ready', 'ready']);
  snapshot.delete(simpsonsOccurrence.uri);
  const updated = indexCollections(snapshot);
  assert.deepEqual(updated.direct(shorts).members, []);
  assert.deepEqual(updated.direct(crossovers).members, [marvelOccurrence]);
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
