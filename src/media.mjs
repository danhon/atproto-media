import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { bbcEpisodeKeys, bbcProgrammeLinks } from './bbc-programmes.mjs';
import { validateCatalogGraph } from './catalog-contract.mjs';
import { buildEpisodeEventRecords } from './episode-events.mjs';
import { neuromancerCatalog } from './neuromancer-catalog.mjs';
import { mappingTargets, matchMappingClaims, normalizeEpisodeLink, normalizeMappingClaim } from './mappings.mjs';
import { isActorDid, mediaCollections } from './record-contract.mjs';

export { isActorDid } from './record-contract.mjs';

const doctorWho = {
  id: 'doctor-who',
  key: 'doctor-who-2024',
  title: 'Doctor Who',
  description: 'The Doctor and Ruby Sunday travel through time and space.',
  seasonKey: 'doctor-who-2024-season-1',
};

const widowsBay = {
  id: 'widows-bay',
  key: 'widows-bay',
  title: 'Widow’s Bay',
  description: 'A New England mayor hopes to draw visitors to an island whose residents insist it is cursed.',
  seasonKey: 'widows-bay-season-1',
  sources: [{
    source: 'apple-tv',
    label: 'Apple TV',
    url: 'https://tv.apple.com/us/show/widows-bay/umc.cmc.1zzly0vah46bnvnwf0qkrjhh2',
  }],
};

// Season 1 dates follow Apple TV Press. Episode identifiers and slugs come from Apple TV's own episode pages.
const widowsBayEpisodes = [
  ['widows-bay-s01e01', 1, 'Welcome to Widow’s Bay!', 'welcome-to-widows-bay', '66qky4nskhbw2mdz0dt3oc0gu', '2026-04-29', 'The mayor of a fogbound island town tries to put it on the tourist map.'],
  ['widows-bay-s01e02', 2, 'Lodging', 'lodging', '4r38lqta57d7elcn17jadr9q2', '2026-04-29', 'Mayor Loftis checks in at the town’s historic inn.'],
  ['widows-bay-s01e03', 3, 'The Inaugural Swim', 'the-inaugural-swim', '3hc8pqdxv425z28dimn20okjt', '2026-05-06', 'The annual beach opening puts the mayor to the test.'],
  ['widows-bay-s01e04', 4, 'Beach Reads', 'beach-reads', '33zziday39uosnuudyanogle9', '2026-05-13', 'A trip to the beach calls for care in choosing what to read.'],
  ['widows-bay-s01e05', 5, 'What to Expect on Your Trip', 'what-to-expect-on-your-trip', '50a7x3k38hqzxi6h5ucx227z8', '2026-05-20', 'An unexpected curfew changes the plans of residents and visitors.'],
  ['widows-bay-s01e06', 6, 'Our History', 'our-history', '2po66zn56kkldifsqlibssv6h', '2026-05-27', 'The story looks back at the island’s past.'],
  ['widows-bay-s01e07', 7, 'Seasickness', 'seasickness', '78ny2d98bpcyoos8rwte9yits', '2026-05-27', 'A journey away from the island proves uneasy.'],
  ['widows-bay-s01e08', 8, 'Your Baggage', 'your-baggage', '1hqqihwv5pry1xpvkvpr89twr', '2026-06-03', 'The past catches up with Widow’s Bay.'],
  ['widows-bay-s01e09', 9, 'Emergency Shelter', 'emergency-shelter', '1obp09hh8ujq92x8nen6u0pj7', '2026-06-10', 'The island turns its attention to finding shelter.'],
  ['widows-bay-s01e10', 10, 'We Hope You Enjoyed Your Time!', 'we-hope-you-enjoyed-your-time', '590b26bcb5cnm7wh2lhtd65hl', '2026-06-17', 'The first season of Widow’s Bay comes to a close.'],
].map(([id, episodeNumber, title, slug, appleId, airDate, description]) => {
  const watchUrl = `https://tv.apple.com/us/episode/${slug}/umc.cmc.${appleId}?showId=umc.cmc.1zzly0vah46bnvnwf0qkrjhh2`;
  return {
    id,
    key: id,
    show: widowsBay,
    title,
    description,
    seasonNumber: 1,
    episodeNumber,
    airDate,
    watchUrl,
    sources: [{ source: 'apple-tv', label: 'Apple TV', url: watchUrl }],
    discussions: [],
  };
});

const pilotEpisodes = [{
  id: '73-yards',
  key: 'doctor-who-2024-73-yards',
  show: doctorWho,
  title: '73 Yards',
  description: 'The Doctor and Ruby’s visit to the Welsh coast takes an unsettling turn.',
  seasonNumber: 1,
  episodeNumber: 4,
  airDate: '2024-05-25',
  sources: [
    { source: 'bbc', label: 'BBC iPlayer', url: 'https://www.bbc.co.uk/iplayer/episode/m001zpzs/doctor-who-season-1-4-73-yards' },
    { source: 'imdb', label: 'IMDb', url: 'https://www.imdb.com/title/tt28704625/' },
  ],
  discussions: [
    {
      title: 'Trailer and speculation', source: 'Reddit', phase: 'pre-episode', spoilers: 'Speculation before the episode',
      url: 'https://www.reddit.com/r/doctorwho/comments/1cujpms/doctor_who_1x04_73_yards_trailer_and_speculation/',
    },
    {
      title: 'Live and immediate reactions', source: 'Reddit', phase: 'release-night', spoilers: 'Episode spoilers',
      url: 'https://www.reddit.com/r/doctorwho/comments/1czwvbx/',
    },
    {
      title: 'BBC One live reactions', source: 'Reddit', phase: 'release-night', spoilers: 'Episode spoilers',
      url: 'https://www.reddit.com/r/doctorwho/comments/1d0h3x6/',
    },
    {
      title: 'Post-episode discussion', source: 'Reddit', phase: 'post-episode', spoilers: 'Episode spoilers',
      url: 'https://www.reddit.com/r/doctorwho/comments/1czz9u3/doctor_who_1x04_73_yards_postepisode_discussion/',
    },
    {
      title: 'FanFare episode discussion', source: 'FanFare', phase: 'post-episode', spoilers: 'Episode spoilers',
      url: 'https://fanfare.metafilter.com/24173/Doctor-Who-73-Yards',
    },
  ],
}, ...widowsBayEpisodes];

// Only reviewed installment links can become exact claims. Other URLs remain evidence.
const episodeLinkFields = new Map([
  ['saturday-night-live', ['sourceUrl', 'officialUrl']],
  ['bbc-election-2024', ['sourceUrl']],
  ['independent-lens', ['sourceUrl']],
]);

function episodeSources(row, scope) {
  const urls = (episodeLinkFields.get(row.seriesKey) ?? []).map(field => row[field]);
  if (scope === 'the-simpsons') {
    if (row.sourceIds.tvmaze) urls.push(row.tvmazeUrl ?? row.sourceUrl);
    if (row.sourceIds.tvdb) urls.push('https://thetvdb.com/series/the-simpsons/episodes/' + row.sourceIds.tvdb);
  }
  return urls.map(url => {
    const identity = normalizeEpisodeLink(url);
    if (!identity || identity.externalId !== String(row.sourceIds[identity.source])) {
      throw new TypeError(`Invalid episode source at ${row.key}`);
    }
    return { source: identity.source, externalId: identity.externalId, url, label: referenceLabels.get(new URL(url).hostname) };
  });
}

function episodeNote(row) {
  if (row.bbcVersions) {
    const versions = row.bbcVersions.map(({ pid, label, seconds }) => `${pid} (${label}, ${seconds} s)`);
    return `BBC versions include ${versions.join(', ')}. The broadcast link identifies the programme.`;
  }
  if (row.peacockNumber == null || row.peacockNumber === row.number) return '';
  const listing = row.number == null ? 'an unnumbered special' : `episode ${row.number}`;
  return `TVmaze lists this as ${listing}. Peacock lists it as episode ${row.peacockNumber}.`;
}

const backfillFiles = {
  'the-simpsons': ['../data/television-fixtures/the-simpsons-full.json'],
  'saturday-night-live': ['../data/television-fixtures/saturday-night-live.json'],
  'bbc-election-2024': ['../data/television-fixtures/bbc-election-2024.json'],
  'independent-lens': ['../data/television-fixtures/independent-lens.json'],
  'doctor-who': ['../data/doctor-who/catalog.json'],
  'star-trek': ['../data/star-trek/television.json'],
  'blade-runner-2099': ['../data/blade-runner-2099/catalog.json'],
  'television-fixtures': [
    '../data/television-fixtures/battlestar-galactica.json',
    '../data/television-fixtures/detective-conan.json',
    '../data/television-fixtures/power-rangers.json',
    '../data/television-fixtures/the-simpsons.json',
  ],
};
const backfills = new Map(Object.entries(backfillFiles).map(([scope, files]) => {
  const catalogs = files.map(file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')));
  return [scope, Object.fromEntries(['series', 'seasons', 'episodes'].map(kind =>
    [kind, catalogs.flatMap(catalog => catalog[kind])]))];
}));
backfills.set('neuromancer', neuromancerCatalog);
export const catalogBackfillScopes = Object.freeze([...backfills.keys(), 'bbc', 'episode-events']);
const existingEpisodeKeys = new Set(pilotEpisodes.map(({ key }) => key));
const referenceLabels = new Map([
  ['www.tvmaze.com', 'TVmaze'],
  ['thetvdb.com', 'TheTVDB'],
  ['www.peacocktv.com', 'Peacock'],
  ['www.pbs.org', 'PBS'],
  ['www.bbc.co.uk', 'BBC'],
  ['www.doctorwho.tv', 'Doctor Who official site'],
  ['www.startrek.com', 'Star Trek official site'],
  ['memory-alpha.fandom.com', 'Memory Alpha'],
  ['www.primevideo.com', 'Prime Video'],
]);

function references(...urls) {
  return Array.from(new Set(urls.filter(Boolean)), url => {
    const hostname = new URL(url).hostname;
    return { label: referenceLabels.get(hostname) ?? hostname.replace(/^www\./, ''), url };
  });
}

function catalogEpisodes([scope, { series, seasons, episodes }]) {
  // Keep the original three-subject export stable. Route the expanded listings once.
  if (scope === 'television-fixtures') episodes = episodes.filter(row => row.seriesKey !== 'the-simpsons');
  const parentSeries = new Map(series.map(({ key, title, officialUrl, memoryAlphaUrl, franchise }) =>
    [key, { id: key, key, title, referenceSources: references(officialUrl, memoryAlphaUrl), ...(franchise ? { franchise } : {}) }]));
  if (parentSeries.has(doctorWho.key)) parentSeries.set(doctorWho.key, doctorWho);
  const parentSeasons = new Map(seasons.map(season => [season.key, season]));
  return episodes.filter(({ key }) => !existingEpisodeKeys.has(key)).map(row => {
    const description = episodeNote(row);
    const { key, title, firstAired, kind, seriesKey, seasonKey, number, sourceUrl, storyUrl, officialUrl, memoryAlphaUrl, watchUrl } = row;
    return {
      id: key, key, title, show: parentSeries.get(seriesKey), seasonKey,
      seasonNumber: parentSeasons.get(seasonKey)?.number, episodeNumber: number, airDate: firstAired,
      ...(watchUrl ? { watchUrl } : {}),
      ...(description && { description }),
      kind, sources: episodeSources(row, scope),
      referenceSources: [
        ...references(sourceUrl, storyUrl, officialUrl, memoryAlphaUrl),
        ...(row.filmUrl ? [{ label: 'Standalone film distribution', url: row.filmUrl }] : []),
      ],
      bbcStories: bbcProgrammeLinks('story', storyUrl), discussions: [],
    };
  });
}

const episodesById = new Map();
for (const episode of [...pilotEpisodes, ...Array.from(backfills).flatMap(catalogEpisodes)]) {
  if (episodesById.has(episode.id)) throw new Error(`Duplicate catalog episode route ${episode.id}`);
  episodesById.set(episode.id, episode);
}

function atUri(did, kind, key) {
  return did ? `at://${did}/${mediaCollections[kind]}/${key}` : null;
}

function parseHttpUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  try {
    const url = new URL(input);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export function createPilotMedia({ catalogDid = null, publicOrigin, episodeId = '73-yards' } = {}) {
  if (catalogDid !== null && !isActorDid(catalogDid)) throw new TypeError('The catalog must use an AT Protocol DID.');
  const fixture = episodesById.get(episodeId);
  if (!fixture) return null;
  const origin = parseHttpUrl(publicOrigin)?.origin ?? null;
  const { show, discussions, sources, bbcStories = [], seasonKey: importedSeasonKey, ...episodeFields } = fixture;
  const { seasonKey, ...seriesFields } = show;
  const series = { sources: [], ...seriesFields, uri: atUri(catalogDid, 'series', show.key) };
  const parentSeasonKey = fixture.kind ? importedSeasonKey : seasonKey;
  const season = parentSeasonKey ? {
    key: parentSeasonKey,
    number: fixture.seasonNumber,
    title: `Season ${fixture.seasonNumber}`,
    seriesUri: series.uri,
    uri: atUri(catalogDid, 'season', parentSeasonKey),
  } : null;
  const path = `/episodes/${fixture.id}`;
  const episode = {
    ...episodeFields,
    sources,
    path,
    url: origin ? new URL(path, origin).href : null,
    seriesUri: series.uri,
    ...(season ? { seasonUri: season.uri } : {}),
    uri: atUri(catalogDid, 'episode', fixture.key),
  };
  for (const [item, links] of [
    [series, bbcProgrammeLinks('series', series.key)],
    [season, bbcProgrammeLinks('season', season?.key)],
    [episode, [...bbcProgrammeLinks('episode', episode.key), ...bbcStories]],
  ]) {
    if (item && links.length) item.bbcProgrammes = links;
  }
  const urls = sources.map(({ url }) => url);
  if (episode.url) urls.push(episode.url);
  const mappings = urls.map(url => {
    const identity = normalizeEpisodeLink(url, origin);
    if (!identity) throw new TypeError(`Invalid pilot episode URL ${url}`);
    const { source, externalId } = identity;
    return { source, externalId, url, episodeId, episodeUri: episode.uri, publisherDid: catalogDid };
  });

  return { series, season, episode, mappings, discussions, publicOrigin: origin, trustedPublishers: [catalogDid] };
}

export function listPilotEpisodes(options = {}) {
  return pilotEpisodes.map(({ id }) => createPilotMedia({ ...options, episodeId: id }));
}

export function listEpisodes(options = {}) {
  return Array.from(episodesById.keys(), episodeId => createPilotMedia({ ...options, episodeId }));
}

export function buildCatalogRecords({ catalogDid, publicOrigin } = {}) {
  if (!isActorDid(catalogDid)) throw new TypeError('A catalog DID is required to build public records.');

  const output = new Map();
  function add(kind, rkey, fields) {
    const collection = mediaCollections[kind];
    const key = `${collection}/${rkey}`;
    const record = { $type: collection, ...fields };
    const existing = output.get(key);
    if (existing && JSON.stringify(existing.record) !== JSON.stringify(record)) {
      throw new TypeError(`Conflicting catalog record ${key}`);
    }
    output.set(key, { collection, rkey, record });
  }

  for (const { series, season, episode, mappings } of listPilotEpisodes({ catalogDid, publicOrigin })) {
    add('series', series.key, { title: series.title, description: series.description });
    add('season', season.key, { title: season.title, number: season.number, seriesUri: season.seriesUri });
    add('episode', episode.key, {
      title: episode.title,
      description: episode.description,
      seriesUri: episode.seriesUri,
      seasonUri: episode.seasonUri,
      seasonNumber: episode.seasonNumber,
      episodeNumber: episode.episodeNumber,
      airDate: episode.airDate,
    });

    for (const claim of mappings) {
      if (!normalizeMappingClaim(claim, publicOrigin)) throw new TypeError('Invalid catalog mapping');
      const { source, externalId, url, episodeUri } = claim;
      const identity = source === 'episode-page' ? url : externalId;
      const hash = createHash('sha256').update(identity).digest('hex').slice(0, 24);
      add('mapping', `${source}-${hash}`, { source, externalId, url, episodeUri });
    }
  }

  const records = [...output.values()];
  validateCatalogGraph(new Map(records.map(({ collection, rkey, record }) => [`at://${catalogDid}/${collection}/${rkey}`, record])));
  return records;
}

export function buildDoctorWhoRecords(options) {
  return buildBackfillRecords('doctor-who', options);
}

export function buildBackfillRecords(scope, { catalogDid, publicOrigin, eventCatalogOrigin } = {}) {
  if (scope === 'bbc') return buildBbcMappings({ catalogDid, publicOrigin });
  if (scope === 'episode-events') return buildEpisodeEventRecords({ origin: publicOrigin, catalogDid, eventCatalogOrigin,
    mediaByEpisodeId: episodeId => createPilotMedia({ catalogDid, publicOrigin, episodeId }),
  });
  const catalog = backfills.get(scope);
  if (!catalog) throw new TypeError('Unknown catalog backfill scope');
  const pilot = buildCatalogRecords({ catalogDid, publicOrigin });
  const existing = new Set(pilot.map(({ collection, rkey }) => `${collection}/${rkey}`));
  function entry(kind, rkey, fields) {
    const collection = mediaCollections[kind];
    return { collection, rkey, record: { $type: collection, ...fields } };
  }
  function describeSource(url) {
    const attribution = new URL(url).hostname === 'www.tvmaze.com'
      ? 'Catalog data adapted from TVmaze (CC BY-SA 4.0).' : 'Catalog source.';
    return `${attribution} ${url}`;
  }

  const seasons = new Map(catalog.seasons.map(season => [season.key, season]));
  const records = [
    ...catalog.series.map(row => entry('series', row.key, {
      title: row.title, description: describeSource(row.sourceUrl),
    })),
    ...catalog.seasons.map(row => entry('season', row.key, {
      title: row.title, number: row.number, seriesUri: atUri(catalogDid, 'series', row.seriesKey),
    })),
    ...catalog.episodes.map(row => {
      const season = seasons.get(row.seasonKey);
      return entry('episode', row.key, {
        title: row.title, description: [episodeNote(row), describeSource(row.sourceUrl)].filter(Boolean).join(' '),
        seriesUri: atUri(catalogDid, 'series', row.seriesKey),
        ...(season ? { seasonUri: atUri(catalogDid, 'season', season.key), seasonNumber: season.number } : {}),
        ...(row.number === undefined ? {} : { episodeNumber: row.number }),
        airDate: row.firstAired,
      });
    }),
    ...catalog.episodes.flatMap(row => episodeSources(row, scope).map(({ source, externalId, url }) => {
      const hash = createHash('sha256').update(externalId).digest('hex').slice(0, 24);
      return entry('mapping', `${source}-${hash}`, {
        source, externalId, url, episodeUri: atUri(catalogDid, 'episode', row.key),
      });
    })),
  ].filter(({ collection, rkey }) => !existing.has(`${collection}/${rkey}`));
  validateCatalogGraph(new Map([...pilot, ...records].map(({ collection, rkey, record }) =>
    [`at://${catalogDid}/${collection}/${rkey}`, record])));
  return records;
}

function buildBbcMappings({ catalogDid, publicOrigin }) {
  const options = { catalogDid, publicOrigin };
  const previous = buildCatalogRecords(options);
  const collection = mediaCollections.mapping;
  const published = new Map(previous.filter(row => row.collection === collection).map(row => [row.rkey, row.record]));
  const records = [];
  for (const key of bbcEpisodeKeys) {
    const episodeUri = atUri(catalogDid, 'episode', key);
    for (const { pid, url } of bbcProgrammeLinks('episode', key).filter(({ kind }) => kind === 'episode')) {
      if (!normalizeMappingClaim({ source: 'bbc', externalId: pid, url }, publicOrigin)) {
        throw new TypeError(`Invalid BBC episode PID ${pid}`);
      }
      const rkey = `bbc-${createHash('sha256').update(pid).digest('hex').slice(0, 24)}`;
      const existing = published.get(rkey);
      if (existing) {
        if (existing.episodeUri !== episodeUri) throw new TypeError(`BBC episode PID ${pid} identifies competing targets`);
        continue;
      }
      const record = { $type: collection, source: 'bbc', externalId: pid, url, episodeUri };
      records.push({ collection, rkey, record });
      published.set(rkey, record);
    }
  }
  validateCatalogGraph(new Map([...previous, ...buildDoctorWhoRecords(options), ...records].map(({ collection, rkey, record }) =>
    [`at://${catalogDid}/${collection}/${rkey}`, record])));
  return records;
}

export function resolveEpisodeLink(input, media) {
  if (media.resolveLink) return media.resolveLink(input);
  const subject = media.episode.uri ?? media.episode.id;
  const claims = matchMappingClaims(input, {
    claims: media.mappings, trustedPublishers: media.trustedPublishers, loopbackOrigin: media.publicOrigin,
  });
  const targets = mappingTargets(claims);
  if (targets.size !== 1 || !targets.has(subject)) return null;
  return { mapping: claims[0], episode: media.episode };
}
