import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isCalendarDate } from '../src/record-contract.mjs';

const api = 'https://api.tvmaze.com/shows';
const supplement = await readFile(new URL('../data/star-trek/television-supplement.json', import.meta.url), 'utf8').then(JSON.parse);
const [flag, directory] = process.argv.slice(2);
if (flag && (flag !== '--source-dir' || !directory || process.argv.length !== 4)) {
  throw new Error('Usage: node scripts/import-star-trek.mjs [--source-dir DIRECTORY]');
}

async function readSource(showId, kind) {
  if (directory) return JSON.parse(await readFile(join(directory, `${showId}-${kind}.json`), 'utf8'));
  const suffix = { show: '', seasons: '/seasons', episodes: '/episodes?specials=1' }[kind];
  const url = `${api}/${showId}${suffix}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Cannot read ${url}: ${response.status}`);
  return response.json();
}

function seasonKey(seriesKey, number) {
  return `${seriesKey}-season-${number}`;
}

function importEpisode(episode, show) {
  const { id, name: title, airdate: firstAired, season, number, type, url: sourceUrl } = episode;
  const { sourceIds, ...override } = supplement.episodeOverrides[id] ?? {};
  return {
    key: `${show.key}-tvmaze-${id}`,
    seriesKey: show.key,
    ...(type === 'regular' && { seasonKey: seasonKey(show.key, season), number }),
    title,
    firstAired,
    kind: type === 'regular' ? show.kind ?? 'episode' : 'special',
    sourceIds: { tvmaze: id, ...sourceIds },
    sourceUrl,
    ...override,
  };
}

async function importSeries(show) {
  const { key, title, tvmaze, year, officialUrl, memoryAlphaUrl } = show;
  if (!tvmaze) {
    return { series: { key, title, year, officialUrl, memoryAlphaUrl, sourceIds: show.sourceIds, sourceUrl: show.sourceUrl }, seasons: [], episodes: [] };
  }

  const [details, sourceSeasons, sourceEpisodes] = await Promise.all([
    readSource(tvmaze, 'show'), readSource(tvmaze, 'seasons'), readSource(tvmaze, 'episodes'),
  ]);
  const manualEpisodes = supplement.extraEpisodes.filter(episode => episode.seriesKey === key);
  const manualSlots = new Set(manualEpisodes.map(({ seasonKey, number }) => `${seasonKey}:${number}`));
  const episodes = sourceEpisodes
    .filter(({ id, type, season, number }) => (type === 'regular' || supplement.includeSpecials.includes(id))
      && !manualSlots.has(`${seasonKey(key, season)}:${number}`))
    .map(episode => importEpisode(episode, show))
    .filter(({ firstAired }) => firstAired && firstAired <= supplement.through);
  const releasedSeasons = new Set([...episodes, ...manualEpisodes].map(({ seasonKey }) => seasonKey));
  const seasons = sourceSeasons
    .filter(({ number }) => releasedSeasons.has(seasonKey(key, number)))
    .map(({ id, number, url }) => ({
      key: seasonKey(key, number),
      seriesKey: key,
      title: `Season ${number}`,
      number,
      sourceIds: { tvmaze: id },
      sourceUrl: url,
    }));
  return { series: { key, title, year, sourceIds: { tvmaze }, sourceUrl: details.url, officialUrl, memoryAlphaUrl }, seasons, episodes };
}

function verifyCatalog({ series, seasons, episodes }) {
  const seriesKeys = new Set(series.map(({ key }) => key));
  const seasonParents = new Map(seasons.map(({ key, seriesKey }) => [key, seriesKey]));
  const allKeys = new Set();
  const slots = new Set();
  for (const { key, title, sourceIds, sourceUrl } of [...series, ...seasons, ...episodes]) {
    if (!/^[a-z0-9-]+$/.test(key) || allKeys.has(key) || !title.trim()
      || !Object.keys(sourceIds).length || new URL(sourceUrl).protocol !== 'https:') {
      throw new Error(`Invalid Star Trek catalog record: ${key}`);
    }
    allKeys.add(key);
  }
  for (const { key, seriesKey } of seasons) {
    if (!seriesKeys.has(seriesKey)) throw new Error(`Unknown series for ${key}`);
  }
  for (const { key, seriesKey, seasonKey, number, firstAired } of episodes) {
    const slot = `${seasonKey}:${number}`;
    if (!seriesKeys.has(seriesKey) || !isCalendarDate(firstAired) || firstAired > supplement.through
      || (seasonKey && (seasonParents.get(seasonKey) !== seriesKey || !Number.isSafeInteger(number) || slots.has(slot)))
      || (!seasonKey && number !== undefined)) {
      throw new Error(`Invalid Star Trek catalog episode: ${key}`);
    }
    if (seasonKey) slots.add(slot);
  }
}

const shows = [];
// Fetch one show's three resources at a time so a live import stays under TVmaze's rate limit.
for (const show of supplement.series) shows.push(await importSeries(show));
const episodes = shows.flatMap(show => show.episodes).concat(supplement.extraEpisodes)
  .sort((left, right) => left.seriesKey.localeCompare(right.seriesKey, 'en')
    || left.firstAired.localeCompare(right.firstAired, 'en')
    || (left.number ?? 0) - (right.number ?? 0)
    || left.key.localeCompare(right.key, 'en'));
const catalog = {
  series: shows.map(show => show.series),
  seasons: shows.flatMap(show => show.seasons),
  episodes,
};
verifyCatalog(catalog);
const rows = records => records.map(record => `    ${JSON.stringify(record)}`).join(',\n');
process.stdout.write(`{\n  "series": [\n${rows(catalog.series)}\n  ],\n  "seasons": [\n${rows(catalog.seasons)}\n  ],\n  "episodes": [\n${rows(catalog.episodes)}\n  ]\n}\n`);
