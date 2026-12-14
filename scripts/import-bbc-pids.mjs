import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const bbc = 'https://www.bbc.co.uk/programmes/';
const brandPids = {
  'doctor-who-1963': 'p0ggwr8l',
  'doctor-who-2005': 'b006q2x0',
  'doctor-who-2024': 'p0gglvqn',
};

const specialCollections = {
  p0318pqy: { episode: 'doctor-who-1963-tvmaze-324313', title: 'The Five Doctors' },
  p0gnh5g4: { episode: 'doctor-who-1963-tvmaze-325704', title: '1996 TV Movie' },
  p0056cjg: { episodePrefix: 'doctor-who-2005-dreamland-part-', title: 'Dreamland' },
};

// Standalone programme metadata supplies the exact edition where a guide can use the
// original serial's date, or the programme sits outside the three Doctor Who brands.
const additionalEpisodes = {
  // The BBC Studios Season 17 Blu-ray announcement identifies the six-part
  // animated edit as the 2021 edition. The programme records are undated.
  'doctor-who-1963-shada-2021-part-1': ['p0gkm4wh', 'Shada: Part 1 (Animated)', null, 'p00rm61q'],
  'doctor-who-1963-shada-2021-part-2': ['p0gkm77n', 'Shada: Part 2 (Animated)', null, 'p00rm61q'],
  'doctor-who-1963-shada-2021-part-3': ['p0gkm857', 'Shada: Part 3 (Animated)', null, 'p00rm61q'],
  'doctor-who-1963-shada-2021-part-4': ['p0gkmrn3', 'Shada: Part 4 (Animated)', null, 'p00rm61q'],
  'doctor-who-1963-shada-2021-part-5': ['p0gkmsns', 'Shada: Part 5 (Animated)', null, 'p00rm61q'],
  'doctor-who-1963-shada-2021-part-6': ['p0gkmtwv', 'Shada: Part 6 (Animated)', null, 'p00rm61q'],
  'doctor-who-1963-tvmaze-2682433': ['m001s1n0', 'Talking Doctor Who', '2023-11-01'],
  'doctor-who-1963-tvmaze-2682434': ['m001s697', 'Doctor Who at 60: A Musical Celebration', '2023-11-01'],
  'doctor-who-1963-tvmaze-2682678': ['m001snnz', 'The Daleks in Colour', '2023-11-23'],
  'doctor-who-1963-tvmaze-3092053': ['m0026ch7', 'The War Games in Colour', '2024-12-23'],
  'doctor-who-1963-sea-devils-2025': ['m002nct3', 'The Sea Devils', '2025-12-07'],
  'doctor-who-2005-tvmaze-13964': ['b007zv0y', 'Doctor Who: The Infinite Quest', '2007-06-30'],
  'doctor-who-2005-dreamland-omnibus': ['b00p3pvl', 'Doctor Who: Dreamland', '2009-12-05'],
  'doctor-who-2005-tvmaze-365235': ['p01kqt9x', 'An Adventure in Space and Time', '2013-11-21'],
  'doctor-who-2005-tvmaze-250578': ['p0326pdj', 'New Series Prologue'],
  'doctor-who-2024-tvmaze-2688663': ['p0gsddbs', 'Doctor Who Children in Need Special 2023'],
  'doctor-who-2024-the-way-back-home': ['m001sqvq', 'The Doctor – The Way Back Home', '2023-11-24'],
};

// The BBC catalogues these independently released complete shorts as clips of
// the associated programme. Their PIDs remain clip identifiers.
const completeClips = {
  'doctor-who-2005-tvmaze-274559': ['p00fxf06', 'The Prequel to Episode 1', null, 'b010tb7q'],
  'doctor-who-2005-tvmaze-332900': ['p00gmybn', 'Prequel to The Curse of the Black Spot', null, 'b0110g4b'],
  'doctor-who-2005-tvmaze-332901': ['p00h74x2', 'Prequel to Episode 7', null, 'b011rf7y'],
  'doctor-who-2005-tvmaze-332902': ['p00jthfd', "Prequel to Let's Kill Hitler", null, 'b0146h0q'],
  'doctor-who-2005-tvmaze-274558': ['p00kn2y6', 'The Prequel to The Wedding of River Song', null, 'b015p5kc'],
  'doctor-who-2005-tvmaze-332913': ['p00m7qjb', 'The Prequel to The Doctor, The Widow and The Wardrobe.', null, 'b018nrhp'],
  'doctor-who-2005-tvmaze-13997': ['p00xwctd', 'Pond Life: Part 1', null, 'b01mmqtt'],
  'doctor-who-2005-tvmaze-13998': ['p00xwj49', 'Pond Life: Part 2', null, 'b01mmqtt'],
  'doctor-who-2005-tvmaze-13999': ['p00xxj7y', 'Pond Life: Part 3', null, 'b01mmqtt'],
  'doctor-who-2005-tvmaze-14000': ['p00xymhr', 'Pond Life: Part 4', null, 'b01mmqtt'],
  'doctor-who-2005-tvmaze-14001': ['p00xymkb', 'Pond Life: Part 5', null, 'b01mmqtt'],
  'doctor-who-2005-tvmaze-14004': ['p012q4yl', 'Vastra Investigates – A Christmas Prequel'],
  'doctor-who-2005-tvmaze-333322': ['p016r6pw', 'The Bells of Saint John: A Prequel', null, 'b01rryzz'],
  'doctor-who-2005-tvmaze-14007': ['p018wbj2', 'Doctor Who Prequel: She Said, He Said', null, 'b01skh8t'],
  'doctor-who-2005-tvmaze-333748': ['p0192lz9', 'Strax Field Report: The Name of the Doctor'],
  'doctor-who-2005-tvmaze-333749': ['p0195m8j', 'Strax Field Report: A Glorious Day is Almost Upon Us…', null, 'b01skh8t'],
  'doctor-who-2005-tvmaze-333752': ['p019hr50', "Strax Field Report: The Doctor's Greatest Secret"],
  'doctor-who-2005-tvmaze-333754': ['p01l45lp', 'Strax Field Report: The Zygons'],
  'doctor-who-2005-tvmaze-333757': ['p01lmt26', 'Strax Field Report: Queen Elizabeth'],
  'doctor-who-2005-tvmaze-333759': ['p01nnyxj', 'Strax Field Report: The Doctors'],
  'doctor-who-2005-tvmaze-333801': ['p01ns4r8', "Strax Field Report: A Sontaran's View of Christmas"],
  'doctor-who-2005-tvmaze-333802': ['p01nxp8w', 'Strax Field Report: The Doctor has Regenerated!'],
  'doctor-who-2005-tvmaze-742016': ['p03rzc48', 'Friend from the Future'],
  'doctor-who-2005-tvmaze-377232': ['p01m3kfy', 'The Five(ish) Doctors Reboot'],
  'doctor-who-2005-farewell-sarah-jane': ['p089y8mq', 'Farewell Sarah Jane'],
};

const numberedDateOverrides = {
  // The BBC's schedule and programme use the UK broadcast date of 3 January.
  'doctor-who-1963-tvmaze-324291': '1983-01-03',
};

const aliases = {
  'thedeathofdoctorwho': 'thedeathofdrwho',
  'destructionoftime': 'thedestructionoftime',
};

// These programme PIDs include a canonical Original version in BBC metadata
// alongside the editorial reconstruction exposed by the public title.
const originalWithReconstruction = new Set([
  'p00v2z72', 'p00v2z95', 'p00v2zpk', 'p00v2zs0', 'p00v302v', 'p00v3073',
]);
const partNumbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen'.split(' ');

export function extractGuide(html, pid) {
  const guide = Array.from(html.matchAll(/<script[^>]*application\/ld\+json[^>]*>(.*?)<\/script>/gs),
    ([, json]) => JSON.parse(json)).find(row => row.identifier === pid);
  if (!guide) throw new Error(`Unrecognized BBC guide for ${pid}.`);

  const next = /<a href="\?page=(\d+)" rel="next">/.exec(html);
  return { guide, nextPage: next ? Number(next[1]) : undefined };
}

async function readSource(directory, filename, url) {
  if (directory) return readFile(join(directory, filename), 'utf8');
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Cannot read ${url}: ${response.status}`);
  return response.text();
}

async function readGuide(directory, pid) {
  const pages = [];
  let page = 1;
  while (page) {
    const url = `${bbc}${pid}/episodes/guide${page === 1 ? '' : `?page=${page}`}`;
    const html = await readSource(directory, `${pid}-${page}.html`, url);
    const { guide, nextPage } = extractGuide(html, pid);
    if (nextPage && nextPage <= page) throw new Error(`Invalid BBC guide pagination for ${pid}.`);
    pages.push(guide);
    page = nextPage;
  }
  const [first] = pages;
  return {
    ...first,
    containsSeason: pages.flatMap(page => page.containsSeason ?? []),
    episode: pages.flatMap(page => page.episode ?? []),
  };
}

function normalizeTitle(title) {
  return title.toLowerCase()
    .replaceAll('æ', 'ae')
    .replaceAll('&', ' and ')
    .replace('galaxy four', 'galaxy 4')
    .replace(/\b(?:episode|part) (\w+)\b/g, (_, number) => {
      const index = partNumbers.indexOf(number);
      return `part ${index === -1 ? number : index}`;
    })
    .replace(/[^a-z0-9]/g, '');
}

function normalizePartTitle(title) {
  const normalized = normalizeTitle(title);
  return aliases[normalized] ?? normalized;
}

function numberedTitles({ title, storyTitle }) {
  const titles = [title, title.replace(/^Chapter \w+: /, '')];
  const part = /^(.*?) \(.*?, Part [^()]+\)$/.exec(title);
  if (part && storyTitle) titles.push(`${storyTitle}: ${normalizePartTitle(part[1])}`);
  if (title.startsWith('The Trial of a Time Lord,')) titles.push(title.replace(/ \([^)]+\)$/, ''));
  return new Set(titles.map(normalizeTitle));
}

function bbcTitle({ identifier, name }) {
  const title = originalWithReconstruction.has(identifier) ? name.replace(/ \(Reconstruction\)$/, '') : name;
  return title
    .replace(/^Doctor Who and the Silurians:/, 'The Silurians:')
    .replace(/^([^:]+): (.*)$/, (_, story, part) => `${story}: ${normalizePartTitle(part)}`);
}

export function matchNumberedEpisode(episode, seasonEntries, brandEntries) {
  const date = numberedDateOverrides[episode.key] ?? episode.firstAired;
  const titles = numberedTitles(episode);
  const matches = row => row.datePublished === date && titles.has(normalizeTitle(bbcTitle(row)));
  const candidates = seasonEntries.filter(matches);
  const inNumberedSlot = candidates.filter(row => row.episodeNumber === episode.number);
  const match = inNumberedSlot.length ? inNumberedSlot : candidates;
  const exact = match.length ? match : brandEntries.filter(matches);
  if (exact.length > 1) throw new Error(`Ambiguous BBC episode: ${episode.key}`);
  return exact[0];
}

function matchSpecialEpisode(episode, entries) {
  const title = normalizeTitle(episode.title);
  const exact = entries.filter(row => row.datePublished === episode.firstAired && title === normalizeTitle(
    row.name.replace(/^(Christmas Special: |Mini Episode - )/, ''),
  ));
  if (exact.length > 1) throw new Error(`Ambiguous BBC special: ${episode.key}`);
  return exact[0];
}

function addEvidence(section, key, pid, kind) {
  if (!/^[a-z0-9]{8}$/.test(pid)) throw new Error(`Invalid BBC programme identifier: ${pid}`);
  if (section[key]) throw new Error(`Duplicate BBC programme match for ${key}.`);
  section[key] = [{ pid, kind, sourceUrl: bbc + pid }];
}

async function fetchProgramme(directory, pid) {
  const text = await readSource(directory, `programme-${pid}.json`, `${bbc}${pid}.json`);
  const { programme } = JSON.parse(text);
  if (programme?.pid !== pid) throw new Error(`Unrecognized BBC programme metadata for ${pid}.`);
  return programme;
}

async function importBbcPids(catalog, directory) {
  const result = { series: {}, seasons: {}, episodes: {}, stories: {} };
  const eraEpisodes = Object.entries(brandPids).map(async ([seriesKey, brandPid]) => {
    const brand = await readGuide(directory, brandPid);
    if (brand['@type'] !== 'TVSeries') throw new Error(`Unexpected BBC brand guide: ${brandPid}.`);
    addEvidence(result.series, seriesKey, brandPid, 'brand');
    const seasonEntries = new Map();
    const otherEpisodes = [...brand.episode];
    const episodes = catalog.episodes.filter(episode => episode.seriesKey === seriesKey);
    for (const season of brand.containsSeason) {
      const match = /^(?:Season|Series) (\d+)$/.exec(season.name);
      const collection = specialCollections[season.identifier];
      if (!match && !collection && season.name !== 'Specials') continue;
      const guide = await readGuide(directory, season.identifier);
      if (match) {
        const seasonKey = `${seriesKey}-season-${match[1]}`;
        if (!catalog.seasons.some(({ key }) => key === seasonKey)) continue;
        addEvidence(result.seasons, seasonKey, season.identifier, 'season');
        seasonEntries.set(seasonKey, guide.episode);
      }
      if (collection) {
        if (guide.name !== collection.title) throw new Error(`Unexpected BBC collection: ${season.identifier}.`);
        const installment = episodes.find(({ key }) => key === collection.episode);
        if (installment) {
          if (guide.episode.length !== 1) throw new Error(`Expected one episode in ${season.identifier}.`);
          addEvidence(result.episodes, installment.key, guide.episode[0].identifier, 'episode');
          addEvidence(result.stories, installment.storyUrl, season.identifier, 'story');
        } else {
          for (const row of guide.episode) {
            const key = collection.episodePrefix + row.episodeNumber;
            if (!episodes.some(episode => episode.key === key)) throw new Error(`Unknown BBC collection part: ${key}.`);
            addEvidence(result.episodes, key, row.identifier, 'episode');
          }
        }
      }
      otherEpisodes.push(...guide.episode);
    }
    const uniqueSpecials = [...new Map(otherEpisodes.map(row => [row.identifier, row])).values()];
    for (const episode of episodes) {
      if (result.episodes[episode.key] || additionalEpisodes[episode.key] || completeClips[episode.key]) continue;
      const match = episode.seasonKey
        ? matchNumberedEpisode(episode, seasonEntries.get(episode.seasonKey) ?? [], brand.episode)
        : matchSpecialEpisode(episode, uniqueSpecials);
      if (match) addEvidence(result.episodes, episode.key, match.identifier, 'episode');
    }
  });
  await Promise.all(eraEpisodes);

  const missingNumbered = catalog.episodes.filter(episode => episode.seasonKey && !result.episodes[episode.key]);
  if (missingNumbered.length) {
    throw new Error(`BBC programme match missing for numbered episodes: ${missingNumbered.map(({ key }) => key).join(', ')}`);
  }
  for (const [kind, records] of [['episode', additionalEpisodes], ['clip', completeClips]]) {
    await Promise.all(Object.entries(records).map(async ([key, [pid, title, date, parent]]) => {
      const episode = catalog.episodes.find(episode => episode.key === key);
      const programme = await fetchProgramme(directory, pid);
      if (!episode || programme.type !== kind || programme.title !== title
        || (date && programme.first_broadcast_date?.slice(0, 10) !== date)
        || (parent && programme.parent?.programme?.pid !== parent)) {
        throw new Error(`Unexpected BBC evidence for ${key}: ${pid}.`);
      }
      addEvidence(result.episodes, key, pid, kind);
    }));
  }
  const usedPids = new Set();
  for (const section of Object.values(result)) {
    for (const [{ pid }] of Object.values(section)) {
      if (usedPids.has(pid)) throw new Error(`BBC programme ${pid} matched more than once.`);
      usedPids.add(pid);
    }
  }
  return result;
}

function serialize(inventory) {
  const sections = Object.entries(inventory).map(([section, evidence]) => {
    const lines = Object.keys(evidence).sort().map(key =>
      `    ${JSON.stringify(key)}: ${JSON.stringify(evidence[key])}`);
    return lines.length ? `  "${section}": {\n${lines.join(',\n')}\n  }` : `  "${section}": {}`;
  });
  return `{\n${sections.join(',\n')}\n}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [flag, directory] = process.argv.slice(2);
  if (flag && (flag !== '--source-dir' || !directory || process.argv.length !== 4)) {
    throw new Error('Usage: node scripts/import-bbc-pids.mjs [--source-dir DIRECTORY]');
  }
  const catalog = await readFile(new URL('../data/doctor-who/catalog.json', import.meta.url), 'utf8').then(JSON.parse);
  process.stdout.write(serialize(await importBbcPids(catalog, directory)));
}
