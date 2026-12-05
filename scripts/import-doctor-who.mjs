import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isCalendarDate } from '../src/record-contract.mjs';

const officialSite = 'https://www.doctorwho.tv';
const officialApi = 'https://cms.doctorwho.tv/api/stories';
const tvmazeApi = 'https://api.tvmaze.com/shows';
const eras = [
  { key: 'doctor-who-1963', title: 'Doctor Who (1963–1989)', year: 1963, tvmaze: 766 },
  { key: 'doctor-who-2005', title: 'Doctor Who (2005–2022)', year: 2005, tvmaze: 210 },
  { key: 'doctor-who-2024', title: 'Doctor Who', year: 2023, tvmaze: 72724 },
];

const { exclude, overrides, extras } = await readFile(new URL('../data/doctor-who/supplement.json', import.meta.url), 'utf8').then(JSON.parse);
const exclusions = new Set(exclude);

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Cannot read ${url}: ${response.status}`);
  return response.json();
}

function extractStory(row) {
  const path = row.path?.alias;
  if (!path?.startsWith('/stories/')) return null;
  const richText = (row.components ?? [])
    .filter(({ type }) => type === 'paragraph--rich_text')
    .map(component => component.rich_text_copy?.value ?? '');
  const premiereRow = /<tr\b[^>]*>\s*<td\b[^>]*>(.*?)<\/td>\s*<td\b[^>]*>\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*<\/td>\s*<\/tr>/gis;
  const parts = richText.flatMap(text => Array.from(text.matchAll(premiereRow), ([, title, date]) => [
    title.replace(/<[^>]*>/g, '').trim(),
    date,
  ]));
  return { id: row.id, title: row.title, path, date: row.premier_date, series: (row.series ?? []).map(({ name }) => name), parts };
}

async function fetchStories() {
  const parameters = new URLSearchParams({
    include: 'components,series',
    'fields[stories]': 'title,path,premier_date,episode_number,series,components',
    'fields[paragraph--rich_text]': 'rich_text_copy',
    'fields[taxonomy_term--series]': 'name',
    'page[limit]': '50',
  });
  const stories = [];
  let url = `${officialApi}?${parameters}`;
  while (url) {
    if (!url.startsWith(`${officialApi}?`)) throw new Error('Unexpected Doctor Who story API page URL.');
    const page = await fetchJson(url);
    stories.push(...page.data.map(extractStory).filter(Boolean));
    url = page.links.next?.href;
  }
  return stories;
}

function normalizeTitle(title) {
  return title.toLowerCase().replace(/&amp;|&/g, 'and').replace(/[^a-z0-9]/g, '');
}

function classicTitle(title) {
  return title.match(/\((.+), Part [\w -]+\)$/)?.[1] ?? title.replace(/, Part [\w -]+(?: \(.+\))?$/, '');
}

function isoDate(rawDate) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(rawDate);
  if (!match) return null;
  const [, day, month, year] = match;
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isCalendarDate(date) ? date : null;
}

function storyIndexes(stories) {
  const byClassicDate = new Map();
  const byTitle = new Map();
  for (const story of stories) {
    const title = normalizeTitle(story.title).replace('galaxyfour', 'galaxy4');
    const sameTitle = byTitle.get(title) ?? [];
    sameTitle.push(story);
    byTitle.set(title, sameTitle);
    const classic = /^Season (0\d|1\d|2[0-6])\b/.test(story.series?.[0]);
    if (classic) {
      for (const [, rawDate] of story.parts) {
        const date = isoDate(rawDate);
        if (date) byClassicDate.set(date, story);
      }
    }
  }
  return { byClassicDate, byTitle };
}

function officialStoryFor(episode, show, { byClassicDate, byTitle }) {
  if (episode.id === 325704) return byTitle.get('themovie')?.[0];
  const classic = show.tvmaze === 766 && episode.type === 'regular';
  const title = classic ? classicTitle(episode.name) : episode.name.replace(/^Chapter \w+: /, '');
  const stories = byTitle.get(normalizeTitle(title)) ?? [];
  const year = episode.airdate.slice(0, 4);
  if (classic) {
    return byClassicDate.get(episode.airdate) ?? stories.find(({ series }) =>
      Number(/^Season (\d+)/.exec(series?.[0])?.[1]) === episode.season);
  }
  const matching = stories.filter(({ date, parts }) =>
    date?.startsWith(year) || parts.some(([, partDate]) => isoDate(partDate)?.startsWith(year)));
  return matching.length === 1 ? matching[0] : undefined;
}

function firstAiredFor(episode, show, story) {
  // TVmaze records the global simultaneous release of Season 1 using the US calendar date.
  if (show.tvmaze !== 72724 || episode.type !== 'regular' || episode.season !== 1 || !story) return episode.airdate;
  const ukReleaseDate = new Date(`${episode.airdate}T00:00:00Z`);
  ukReleaseDate.setUTCDate(ukReleaseDate.getUTCDate() + 1);
  const followingDate = ukReleaseDate.toISOString().slice(0, 10);
  const officialDates = [story.date, ...story.parts.map(([, date]) => isoDate(date))];
  return officialDates.includes(followingDate) ? followingDate : episode.airdate;
}

function normalizeEpisode(episode, show, indexes) {
  const override = overrides[episode.id];
  const story = officialStoryFor(episode, show, indexes);
  const regular = episode.type === 'regular';
  const key = override?.key ?? `${show.key}-tvmaze-${episode.id}`;
  const storyTitle = override?.storyTitle ?? (regular && show.tvmaze === 766 ? story?.title ?? classicTitle(episode.name) : undefined);
  const storyUrl = override?.storyUrl ?? (story && `${officialSite}${story.path}`);
  return {
    key,
    seriesKey: show.key,
    ...(regular && { seasonKey: `${show.key}-season-${episode.season}`, number: episode.number }),
    title: override?.title ?? episode.name,
    firstAired: override?.firstAired ?? firstAiredFor(episode, show, story),
    kind: override?.kind ?? (regular ? 'episode' : episode.runtime < 20 ? 'short' : 'special'),
    sourceIds: { tvmaze: episode.id, ...(story && { doctorWhoStory: story.id }), ...override?.sourceIds },
    sourceUrl: episode.url,
    ...(storyTitle && { storyTitle }),
    ...(storyUrl && { storyUrl }),
  };
}

function withRecords(shows, stories) {
  const indexes = storyIndexes(stories);
  const series = shows.map(({ key, title, year, tvmaze }) => ({
    key, title, year, sourceIds: { tvmaze }, sourceUrl: `https://www.tvmaze.com/shows/${tvmaze}/doctor-who`,
  }));
  const seasons = shows.flatMap(({ key, tvmaze, seasons }) => seasons.map(({ number, id, url }) => ({
    key: `${key}-season-${number}`,
    seriesKey: key,
    title: `${tvmaze === 210 ? 'Series' : 'Season'} ${number}`,
    number,
    sourceIds: { tvmaze: id },
    sourceUrl: url,
  })));
  const episodes = shows.flatMap(show => show.episodes
    .filter(({ id, airdate }) => !exclusions.has(id) && airdate)
    .map(episode => normalizeEpisode(episode, show, indexes)));
  episodes.push(...extras);
  episodes.sort((left, right) => left.seriesKey.localeCompare(right.seriesKey, 'en')
    || left.firstAired.localeCompare(right.firstAired, 'en')
    || (left.number ?? 0) - (right.number ?? 0));
  return { series, seasons, episodes };
}

function verifyCatalog({ series, seasons, episodes }) {
  const seriesKeys = new Set(series.map(({ key }) => key));
  const seasonParents = new Map(seasons.map(({ key, seriesKey }) => [key, seriesKey]));
  const episodeKeys = new Set();
  const tvmazeIds = new Set();
  for (const { key, seriesKey, seasonKey, title, number, firstAired, sourceUrl, sourceIds } of episodes) {
    const tvmazeId = sourceIds.tvmaze;
    if (!/^[a-z0-9-]+$/.test(key) || episodeKeys.has(key) || !seriesKeys.has(seriesKey)
      || (seasonKey && (seasonParents.get(seasonKey) !== seriesKey || !Number.isSafeInteger(number)))
      || (tvmazeId && tvmazeIds.has(tvmazeId)) || !title.trim() || !isCalendarDate(firstAired)
      || new URL(sourceUrl).protocol !== 'https:') {
      throw new Error(`Invalid Doctor Who catalog episode: ${key}`);
    }
    episodeKeys.add(key);
    if (tvmazeId) tvmazeIds.add(tvmazeId);
  }
}

function serialize({ series, seasons, episodes }) {
  const rows = records => records.map(record => `    ${JSON.stringify(record)}`).join(',\n');
  return `{\n  "series": [\n${rows(series)}\n  ],\n  "seasons": [\n${rows(seasons)}\n  ],\n  "episodes": [\n${rows(episodes)}\n  ]\n}\n`;
}

const [flag, directory] = process.argv.slice(2);
if (flag && (flag !== '--source-dir' || !directory || process.argv.length !== 4)) {
  throw new Error('Usage: node scripts/import-doctor-who.mjs [--source-dir DIRECTORY]');
}
const readSource = filename => readFile(join(directory, filename), 'utf8').then(JSON.parse);
const [shows, stories] = await Promise.all([
  Promise.all(eras.map(async show => {
    const [seasons, episodes] = await Promise.all(directory
      ? [readSource(`${show.tvmaze}-seasons.json`), readSource(`${show.tvmaze}-episodes.json`)]
      : [fetchJson(`${tvmazeApi}/${show.tvmaze}/seasons`), fetchJson(`${tvmazeApi}/${show.tvmaze}/episodes?specials=1`)]);
    return { ...show, seasons, episodes };
  })),
  directory ? readSource('bbc-stories.json') : fetchStories(),
]);
const catalog = withRecords(shows, stories);
verifyCatalog(catalog);
process.stdout.write(serialize(catalog));
