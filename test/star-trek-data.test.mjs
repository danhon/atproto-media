import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isCalendarDate } from '../src/record-contract.mjs';

const catalog = () => readFile(new URL('../data/star-trek/television.json', import.meta.url), 'utf8').then(JSON.parse);

test('the Star Trek snapshot covers each released television and web series', async () => {
  const { series, seasons, episodes } = await catalog();
  const actual = Object.fromEntries(series.map(({ key }) => [key, [
    seasons.filter(season => season.seriesKey === key).length,
    episodes.filter(episode => episode.seriesKey === key).length,
  ]]));
  assert.deepEqual(actual, {
    'star-trek-original-series': [3, 80],
    'star-trek-animated-series': [2, 22],
    'star-trek-next-generation': [7, 178],
    'star-trek-deep-space-nine': [7, 176],
    'star-trek-voyager': [7, 172],
    'star-trek-enterprise': [4, 98],
    'star-trek-fables-and-folklore': [0, 1],
    'star-trek-discovery': [5, 65],
    'star-trek-short-treks': [2, 10],
    'star-trek-picard': [3, 30],
    'star-trek-lower-decks': [5, 50],
    'star-trek-prodigy': [2, 39],
    'star-trek-strange-new-worlds': [4, 40],
    'star-trek-very-short-treks': [0, 5],
    'star-trek-scouts': [2, 28],
    'star-trek-starfleet-academy': [1, 10],
  });
  assert.equal(new Set(episodes.map(({ key }) => key)).size, episodes.length);
  const sources = episodes.map(({ sourceIds }) => sourceIds.tvmaze).filter(Boolean);
  assert.equal(new Set(sources).size, sources.length);

  const seasonParents = new Map(seasons.map(({ key, seriesKey }) => [key, seriesKey]));
  for (const { seriesKey, seasonKey, firstAired, sourceUrl } of episodes) {
    assert.ok(Object.hasOwn(actual, seriesKey));
    if (seasonKey) assert.equal(seasonParents.get(seasonKey), seriesKey);
    assert.ok(isCalendarDate(firstAired));
    assert.ok(firstAired <= '2026-12-04');
    assert.equal(new URL(sourceUrl).protocol, 'https:');
  }
});

test('alternate edits and placements retain the identities of numbered releases', async () => {
  const { episodes } = await catalog();
  const cage = episodes.find(({ key }) => key === 'star-trek-original-series-tvmaze-44376');
  assert.equal(cage.title, 'The Cage');
  assert.equal(cage.kind, 'special');
  assert.equal(cage.seasonKey, undefined);
  assert.equal(cage.number, undefined);

  const farpoint = episodes.filter(({ title }) => title === 'Encounter at Farpoint');
  assert.deepEqual(farpoint.map(({ key, number, firstAired }) => [key, number, firstAired]), [
    ['star-trek-next-generation-tvmaze-44456', 1, '1987-09-28'],
    ['star-trek-next-generation-tvmaze-44457', 2, '1987-09-28'],
  ]);

  const prodigyPremiere = episodes.filter(({ seriesKey, title }) => seriesKey === 'star-trek-prodigy' && title.startsWith('Lost and Found'));
  assert.deepEqual(prodigyPremiere.map(({ number, firstAired }) => [number, firstAired]), [[1, '2021-10-28']]);
});

test('named shorts have their own series and individually sourced release records', async () => {
  const { episodes } = await catalog();
  const mars = episodes.find(({ title }) => title === 'Children of Mars');
  assert.equal(mars.seriesKey, 'star-trek-short-treks');
  assert.equal(mars.kind, 'short');

  const modern = episodes.filter(({ seriesKey }) => seriesKey === 'star-trek-very-short-treks');
  assert.deepEqual(modern.map(({ title, firstAired }) => [title, firstAired]), [
    ['Skin a Cat', '2023-09-08'], ['Holiday Party', '2023-09-13'], ['Worst Contact', '2023-09-20'],
    ['Holograms All the Way Down', '2023-09-27'], ['Walk, Don’t Run', '2023-10-04'],
  ]);

  const scouts = episodes.filter(({ key }) => key.startsWith('star-trek-scouts-holodeck-rescues-'));
  assert.deepEqual(scouts.map(({ firstAired, number, sourceIds }) => [firstAired, number, sourceIds.youtube]), [
    ['2026-11-07', 7, 'T3ppZlgA0u4'], ['2026-11-14', 8, 'hbfo7SzVde4'],
  ]);

  const fable = episodes.find(({ seriesKey }) => seriesKey === 'star-trek-fables-and-folklore');
  assert.equal(fable.title, 'The Young Hunter: A Klingon Folktale');
  assert.equal(fable.firstAired, '2003-12-03');
});
